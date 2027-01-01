// jco 1.44's external runtime API v1. The factories below close over a
// single store. No ambient "current guest" survives a suspension.
import * as runtime from '@bytecodealliance/jco-cm-runtime/runtime';
import * as task from '@bytecodealliance/jco-cm-runtime/intrinsics/async-task';
import * as component from '@bytecodealliance/jco-cm-runtime/intrinsics/component';
import * as conversion from '@bytecodealliance/jco-cm-runtime/intrinsics/conversion';
import * as core from '@bytecodealliance/jco-cm-runtime/intrinsics/core';
import * as errorContext from '@bytecodealliance/jco-cm-runtime/intrinsics/error-context';
import * as future from '@bytecodealliance/jco-cm-runtime/intrinsics/future';
import * as host from '@bytecodealliance/jco-cm-runtime/intrinsics/host';
import * as helpers from '@bytecodealliance/jco-cm-runtime/intrinsics/js-helper';
import * as lift from '@bytecodealliance/jco-cm-runtime/intrinsics/lift';
import * as lower from '@bytecodealliance/jco-cm-runtime/intrinsics/lower';
import * as resource from '@bytecodealliance/jco-cm-runtime/intrinsics/resource';
import * as stream from '@bytecodealliance/jco-cm-runtime/intrinsics/stream';
import * as string from '@bytecodealliance/jco-cm-runtime/intrinsics/string';
import * as waitable from '@bytecodealliance/jco-cm-runtime/intrinsics/waitable';
import type { WaitableSets } from './waitable-sets';
import { forwardedReader, MockFuture } from './mock-ends';
import { FutureResult, type HostCopies } from './host-copies';
import type { Session } from './obj/interfaces/local-bindgen-abi';

export const runtimePackage = 'component-ui-runtime';

// Blob modules and temporary Node modules cannot resolve bare specifiers.
// Link only jco's named runtime imports to the bundled modules. The generated
// instantiate function and its core Wasm stay unchanged inside the factory.
export function linkRuntime(bytes: Uint8Array): string {
  const source = new TextDecoder().decode(bytes);
  const bindings = source.replace(/^import \{ ([\w$, ]+) \} from "component-ui-runtime\/([\w/-]+)";$/gm,
    (_, names: string, path: string) => `const { ${names.replace(/ as /g, ': ')} } = modules["${path}"];`);
  if (bindings === source || /^import /m.test(bindings) || !bindings.includes('export function instantiate(')) {
    throw new Error('Unsupported jco runtime module format');
  }
  // jco can indent the module-level _util export after resource wrappers.
  const body = bindings.replace(/^[ \t]*export (?=function instantiate\(|const _util =)/gm, '');
  return `export function link(modules) {\n${body}\nreturn instantiate;\n}`;
}

export class PairIds {
  private next = 1n;
  private ids = new WeakMap<object, bigint>();
  readonly tables = new Map<number, runtime.RepTable>();
  readonly labels = new WeakMap<object, string>();

  register(pair: runtime.InternalStream | runtime.InternalFuture): bigint {
    const id = this.next++;
    this.ids.set(pair.readEnd(), id);
    this.ids.set(pair.writeEnd(), id);
    return id;
  }

  // A transfer moves the same end to another table. Handle reuse replaces it.
  readonly lookup = (instance: number, handle: number) => {
    const end = this.tables.get(instance)?.get(handle);
    return end instanceof Object ? this.ids.get(end) : undefined;
  };
}

export function provider(
  session: Session, ids: PairIds | undefined, sets: WaitableSets, copies: HostCopies, onLowered: () => void,
) {
  const initializeComponentAsyncStateClass: typeof component.initializeComponentAsyncStateClass =
    context => class extends component.initializeComponentAsyncStateClass(context) {
      constructor(options: { componentIdx: number }) {
        super(options);
        sets.tables.set(this.componentIdx(), this.handles);
      }
    };
  const modules = {
    runtime, 'intrinsics/async-task': task,
    'intrinsics/component': { ...component, initializeComponentAsyncStateClass },
    'intrinsics/conversion': conversion, 'intrinsics/core': core, 'intrinsics/error-context': errorContext,
    'intrinsics/future': future, 'intrinsics/host': host, 'intrinsics/js-helper': helpers,
    'intrinsics/lift': lift, 'intrinsics/lower': lower, 'intrinsics/resource': resource,
    'intrinsics/stream': stream, 'intrinsics/string': string,
    'intrinsics/waitable': waitable,
  };
  if (!ids) return modules;
  const pairs = ids;

  // Capture the readable end's label while its guest slot is still live.
  // Read the flat handle with jco on a copy of the argument cursor. The
  // real lift alone performs the transfer and produces the JS value.
  function lifting(instance: number, fn: runtime.TaskLiftFn): runtime.TaskLiftFn {
    return args => {
      const [handle] = lift.liftFlatU32({ ...args, params: args.params?.slice() });
      const label = session.pairLabel(instance, Number(handle));
      const result = fn(args);
      copies.lifted(label);
      pairs.labels.set(result[0] as object, label);
      return result;
    };
  }
  const liftFlatStream: typeof lift.liftFlatStream = (context, meta) =>
    lifting(meta.componentIdx, lift.liftFlatStream(context, meta));
  const liftFlatFuture: typeof lift.liftFlatFuture = (context, meta) =>
    lifting(meta.componentIdx, lift.liftFlatFuture(context, meta));

  // Direct host-call trampolines supply the handle instead of a flat cursor.
  const streamNewFromLift: typeof stream.streamNewFromLift = (context, options) => {
    const name = session.pairLabel(options.componentIdx, options.streamEndWaitableIdx);
    const value = stream.streamNewFromLift(context, options);
    copies.lifted(name);
    pairs.labels.set(value, name);
    return value;
  };
  const futureNewFromLift: typeof future.futureNewFromLift = (context, options) => {
    const name = session.pairLabel(options.componentIdx, options.futureEndWaitableIdx);
    const value = future.futureNewFromLift(context, options);
    copies.lifted(name);
    pairs.labels.set(value, name);
    return value;
  };

  // Host values are lowered synchronously, possibly long after the import
  // returned. Bind the new pair to the value's label in that dynamic extent.
  let label: string | undefined;
  function withLabel<T>(source: unknown, fn: () => T) {
    const previous = label;
    label = pairs.labels.get(source as object);
    const current = label;
    let result: T;
    try { result = fn(); } finally { label = previous; }
    // The native pair and its copy observers are now installed. A scheduled
    // host write can run before the guest's first instruction on this pair.
    if (current) onLowered();
    return result;
  }

  function lowering(fn: runtime.TaskLowerFn, numeric: runtime.StrictNumericContext, instance: number): runtime.TaskLowerFn {
    return args => {
      const value = args.vals[0];
      const from = forwardedReader(value);
      if (from) {
        const index = from.returnToGuest(pairs.tables.get(instance));
        if (args.storagePtr != null) {
          args.vals[0] = index;
          lower.lowerFlatU32(numeric, args);
        }
        return index;
      }
      if (value instanceof FutureResult) args.vals[0] = Promise.resolve(value.value);
      return withLabel(value, () => fn(args));
    };
  }

  // jco 1.44 direct trampolines ask for a pair before supplying the JS
  // source to gen*HostInjectFn. Defer allocation until we know whether
  // this is a fresh source or a reader going back to its original guest.
  // The trampoline installs the callbacks, then asks for the reader index.
  function directPair<T extends runtime.StreamCreated | runtime.FutureCreated>(
    state: runtime.ComponentAsyncState, create: () => T,
  ) {
    let pair: T | undefined;
    let returned: number | undefined;
    return {
      writeEnd: (source: unknown) => {
        const from = forwardedReader(source);
        if (from) {
          returned = from.returnToGuest(state.handles);
          return;
        }
        pair = withLabel(source, create);
        return pair;
      },
      readEnd: {
        waitableIdx: () => returned ?? pair!.readEnd.waitableIdx(),
        setHostInjectFn(fn: runtime.StreamHostInjectFn & runtime.FutureHostInjectFn) {
          pair?.readEnd.setHostInjectFn(fn);
        },
        setHostDropFn(fn: () => void) {
          if (pair && 'setHostDropFn' in pair.readEnd) pair.readEnd.setHostDropFn(fn);
        },
      },
    };
  }

  const createStream = (...args: Parameters<typeof stream.createStream>) =>
    directPair(args[1], () => stream.createStream(...args));
  const createFuture = (...args: Parameters<typeof future.createFuture>) =>
    directPair(args[1], () => future.createFuture(...args));
  const sources = new WeakMap<runtime.StreamReadFn, unknown>();
  const genReadFnFromLowerableStream: typeof stream.genReadFnFromLowerableStream = (context, source) => {
    const read = stream.genReadFnFromLowerableStream(context, source);
    sources.set(read, source);
    return read;
  };
  function genStreamHostInjectFn(context: runtime.StreamHostInjectContext, options: {
    readFn: runtime.StreamReadFn; hostWriteEnd: ReturnType<typeof createStream>['writeEnd'];
  }) {
    const { readFn } = options;
    const pair = options.hostWriteEnd(sources.get(readFn));
    if (pair) return stream.genStreamHostInjectFn(context, { readFn, hostWriteEnd: pair.writeEnd, readEnd: pair.readEnd });
  }
  const isFutureLowerableObject: typeof future.isFutureLowerableObject = value =>
    value instanceof MockFuture || future.isFutureLowerableObject(value);
  function genFutureHostInjectFn(context: runtime.FutureHostInjectContext, options:
    Omit<runtime.FutureHostInjectOptions, 'hostWriteEnd'> & { hostWriteEnd: ReturnType<typeof createFuture>['writeEnd'] },
  ) {
    const { promise } = options;
    const pair = options.hostWriteEnd(promise);
    if (pair) return future.genFutureHostInjectFn(context, {
      ...options, hostWriteEnd: pair.writeEnd, promise: promise instanceof FutureResult ? Promise.resolve(promise.value) : promise,
    });
  }

  const initializeBufferManager: typeof core.initializeBufferManager = Manager => {
    const buffers = core.initializeBufferManager(Manager);
    copies.buffers = buffers;
    return buffers;
  };
  const initializeInternalStreamClass: typeof stream.initializeInternalStreamClass =
    context => class extends stream.initializeInternalStreamClass(context) {
      constructor(options: runtime.InternalStreamOptions) {
        super(options);
        const name = session.openPair(pairs.register(this), true, label);
        copies.stream(name, this, label !== undefined);
      }
    };
  const initializeInternalFutureClass: typeof future.initializeInternalFutureClass =
    context => class extends future.initializeInternalFutureClass(context) {
      constructor(options: runtime.InternalFutureOptions) {
        super(options);
        const name = session.openPair(pairs.register(this), false, label);
        copies.future(name, this, label !== undefined);
      }
    };
  const lowerFlatStream: typeof lower.lowerFlatStream = (context, meta) =>
    lowering(lower.lowerFlatStream(context, meta), context.numeric, meta.componentIdx);
  const lowerFlatFuture: typeof lower.lowerFlatFuture = (context, meta) =>
    lowering(lower.lowerFlatFuture(context, meta), context.numeric, meta.componentIdx);
  return {
    ...modules,
    'intrinsics/core': { ...core, initializeBufferManager },
    'intrinsics/stream': { ...stream, initializeInternalStreamClass, streamNewFromLift, createStream,
      genReadFnFromLowerableStream, genStreamHostInjectFn },
    'intrinsics/future': { ...future, initializeInternalFutureClass, futureNewFromLift, createFuture, genFutureHostInjectFn, isFutureLowerableObject },
    'intrinsics/lift': { ...lift, liftFlatStream, liftFlatFuture },
    'intrinsics/lower': { ...lower, lowerFlatStream, lowerFlatFuture },
  };
}
