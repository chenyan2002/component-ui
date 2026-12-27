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
import { MockFuture } from './mock-ends';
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

// Reading an event consumes it. Only read the recorded source, and only
// after checking readiness and membership in this particular waitable set.
function guidedSet(session: Session): typeof waitable.initializeWaitableSetClass {
  return events => class extends waitable.initializeWaitableSetClass(events) {
    constructor(index: number) {
      super(index);
      const members = new Set<runtime.ComponentWaitable>();
      const add = this.addWaitable.bind(this);
      const remove = this.removeWaitable.bind(this);
      Object.assign(this, {
        addWaitable(member: runtime.ComponentWaitable) {
          add(member);
          members.add(member);
        },
        removeWaitable(member: runtime.ComponentWaitable) {
          members.delete(member);
          return remove(member);
        },
        getPendingEvent() {
          const expected = session.nextSource();
          const ready = [];
          for (const member of members) {
            if (!member.hasPendingEvent()) continue;
            const handle = member.idx();
            if (handle === null) throw new Error('Ready waitable has no handle');
            ready.push({ member, source: session.sourceOf(index, handle) });
          }
          const matches = ready.filter(candidate => candidate.source === expected);
          if (matches.length !== 1) {
            throw new Error(`Expected ${expected}, ready ${ready.map(c => c.source).join(', ')}`);
          }
          return matches[0].member.getPendingEvent();
        },
      });
    }
  };
}

export function provider(session: Session, ids: PairIds | undefined, guide: boolean, copies: HostCopies) {
  const modules = {
    runtime, 'intrinsics/async-task': task, 'intrinsics/component': component,
    'intrinsics/conversion': conversion, 'intrinsics/core': core, 'intrinsics/error-context': errorContext,
    'intrinsics/future': future, 'intrinsics/host': host, 'intrinsics/js-helper': helpers,
    'intrinsics/lift': lift, 'intrinsics/lower': lower, 'intrinsics/resource': resource,
    'intrinsics/stream': stream, 'intrinsics/string': string,
    'intrinsics/waitable': guide ? { ...waitable, initializeWaitableSetClass: guidedSet(session) } : waitable,
  };
  if (!ids) return modules;
  const pairs = ids;

  // Capture the readable end's label while its guest slot is still live.
  // Read the flat handle with jco on a copy of the argument cursor. The
  // real lift alone performs the transfer and produces the JS value.
  function lifting(instance: number, fn: runtime.TaskLiftFn): runtime.TaskLiftFn {
    return args => {
      const [handle] = lift.liftFlatU32({ ...args, params: args.params?.slice() });
      const label = session.sourceOf(instance, Number(handle));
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
    const name = session.sourceOf(options.componentIdx, options.streamEndWaitableIdx);
    const value = stream.streamNewFromLift(context, options);
    copies.lifted(name);
    pairs.labels.set(value, name);
    return value;
  };
  const futureNewFromLift: typeof future.futureNewFromLift = (context, options) => {
    const name = session.sourceOf(options.componentIdx, options.futureEndWaitableIdx);
    const value = future.futureNewFromLift(context, options);
    copies.lifted(name);
    pairs.labels.set(value, name);
    return value;
  };

  // Host values are lowered synchronously, possibly long after the import
  // returned. Bind the new pair to the value's label in that dynamic extent.
  let label: string | undefined;
  function lowering(fn: runtime.TaskLowerFn): runtime.TaskLowerFn {
    return args => {
      const previous = label;
      const value = args.vals[0];
      label = pairs.labels.get(value as object);
      try {
        if (value instanceof FutureResult) args.vals[0] = Promise.resolve(value.value);
        return fn(args);
      } finally {
        label = previous;
      }
    };
  }

  // In direct trampolines jco creates a pair first, then supplies the
  // host value to the injection helper. Match those steps by writer,
  // so the host label is never mistaken for a new guest pair.
  const deferred = new WeakMap<object, (label: string | undefined) => void>();
  let direct = false;
  function createDirect<T>(create: () => T) {
    const previous = direct;
    direct = true;
    try { return create(); } finally { direct = previous; }
  }
  function register(writer: object, open: (label: string | undefined) => void) {
    if (direct) deferred.set(writer, open);
    else open(label);
  }
  function inject(writer: object, source: unknown) {
    const open = deferred.get(writer);
    if (!open) return;
    deferred.delete(writer);
    open(pairs.labels.get(source as object));
  }
  const createStream: typeof stream.createStream = (...args) => createDirect(() => stream.createStream(...args));
  const createFuture: typeof future.createFuture = (...args) => createDirect(() => future.createFuture(...args));
  const genReadFnFromLowerableStream: typeof stream.genReadFnFromLowerableStream = (context, source) => {
    const read = stream.genReadFnFromLowerableStream(context, source);
    const name = pairs.labels.get(source as object);
    if (name) pairs.labels.set(read, name);
    return read;
  };
  const genStreamHostInjectFn: typeof stream.genStreamHostInjectFn = (context, options) => {
    inject(options.hostWriteEnd, options.readFn);
    return stream.genStreamHostInjectFn(context, options);
  };
  const isFutureLowerableObject: typeof future.isFutureLowerableObject = value =>
    value instanceof MockFuture || future.isFutureLowerableObject(value);
  const genFutureHostInjectFn: typeof future.genFutureHostInjectFn = (context, options) => {
    const { promise } = options;
    inject(options.hostWriteEnd, promise);
    return future.genFutureHostInjectFn(context, promise instanceof FutureResult
      ? { ...options, promise: Promise.resolve(promise.value) } : options);
  };

  const initializeComponentAsyncStateClass: typeof component.initializeComponentAsyncStateClass =
    context => class extends component.initializeComponentAsyncStateClass(context) {
      constructor(options: { componentIdx: number }) {
        super(options);
        pairs.tables.set(this.componentIdx(), this.handles);
      }
    };
  const initializeInternalStreamClass: typeof stream.initializeInternalStreamClass =
    context => class extends stream.initializeInternalStreamClass(context) {
      constructor(options: runtime.InternalStreamOptions) {
        super(options);
        register(this.writeEnd(), label => {
          const name = session.openPair(pairs.register(this), true, label);
          copies.stream(name, this, label !== undefined);
        });
      }
    };
  const initializeInternalFutureClass: typeof future.initializeInternalFutureClass =
    context => class extends future.initializeInternalFutureClass(context) {
      constructor(options: runtime.InternalFutureOptions) {
        super(options);
        register(this.writeEnd(), label => {
          const name = session.openPair(pairs.register(this), false, label);
          copies.future(name, this, label !== undefined);
        });
      }
    };
  const lowerFlatStream: typeof lower.lowerFlatStream = (...args) => lowering(lower.lowerFlatStream(...args));
  const lowerFlatFuture: typeof lower.lowerFlatFuture = (...args) => lowering(lower.lowerFlatFuture(...args));
  return {
    ...modules,
    'intrinsics/component': { ...component, initializeComponentAsyncStateClass },
    'intrinsics/stream': { ...stream, initializeInternalStreamClass, streamNewFromLift, createStream,
      genReadFnFromLowerableStream, genStreamHostInjectFn },
    'intrinsics/future': { ...future, initializeInternalFutureClass, futureNewFromLift, createFuture, genFutureHostInjectFn, isFutureLowerableObject },
    'intrinsics/lift': { ...lift, liftFlatStream, liftFlatFuture },
    'intrinsics/lower': { ...lower, lowerFlatStream, lowerFlatFuture },
  };
}
