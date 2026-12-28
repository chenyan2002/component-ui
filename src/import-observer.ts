import { FutureResult } from './host-copies';
import type { AbiStore } from './abi-instrument';
import * as WIT from './wit';
import type { Answer } from './answering';
import { CallRecord, Callee, describeCall, describeDrop, importKey } from './call-record';
import { ImportLog } from './log';
import { dispose, Instance, ownedHandles, ResourceRegistry, returnedType, thrownPayload, thrownType } from './resources';
import { formatHandle, formatResult, formatThrown } from './wave';

// Who answers an import call the host's own code runs: the user's JavaScript, or the WASI shim.
// The log records the call with their answer, so that a replay can answer it.
export type HostCode = 'javascript' | 'wasi';

// What a replay says of a call the host's own code answers: that the run differs there, or the
// answer recorded of it, `by`. With `returns`, the guest gets the recorded value in place of the
// shim's: it returns it, or throws, e.g. the `err` of a `result`. Without, the guest gets the
// code's, e.g. a stream, as a value with handles needs the code's own objects, or as the user's
// JavaScript runs again; the new objects among them take the recorded `labels`, in order.
export type Replayed = 'stop' | { by: Answer; returns?: () => any; labels?: string[] };

// Who answered a call of the host's own code: the code, or for the shim's in a replay, the
// recorded answer it gave the guest. The user's JavaScript answers even in a replay, which gives
// its objects their labels; the answer's comments stay.
function answeredBy(code: HostCode, replayed: Replayed | undefined): Answer {
  if (replayed === undefined || replayed === 'stop') {
    return { source: code, host: code };
  }
  return code === 'javascript'
    ? { source: code, comments: replayed.by.comments, durationNs: replayed.by.durationNs, host: code }
    : { ...replayed.by, host: code };
}

// Hooks are installed on a host object once; they report to the component instance that
// last received it, in case the host shares an object between instances.
const observers = new WeakMap<object, ImportObserver>();

export function isThenable(value: any): value is PromiseLike<any> {
  return typeof value?.then === 'function';
}

// Marks mock instances, which have no host implementation behind them.
export const MOCK = Symbol('mock');

// The mocked functions, which prompt for their results, e.g. those standing in for the ones the
// user didn't write, and log their calls themselves.
const mocked = new WeakSet<Function>();

export function markMocked(fn: Function) {
  mocked.add(fn);
}

export function isMocked(fn: Function): boolean {
  return mocked.has(fn);
}

export function define(obj: object, key: PropertyKey, value: unknown) {
  try {
    Object.defineProperty(obj, key, { value, writable: true, configurable: true });
  } catch {
    // A frozen object can't be observed.
  }
}

// A function of an interface or resource; field names like `constructor` aren't inherited.
export function ownFunc(fields: Record<string, WIT.FuncClass>, key: string): WIT.FuncClass | undefined {
  return Object.prototype.hasOwnProperty.call(fields, key) ? fields[key] : undefined;
}

// Group by jco import specifier. The loader preserves newer WASI versions
// explicitly, so they never share the Preview 2 shim's import object.
// World-level functions are each an import of their own, named as in WIT, e.g. `log-line`,
// whose default export is the function.
export function byImportName(interfaces: WIT.InterfaceClass[]): Map<string, WIT.InterfaceClass[]> {
  const grouped = new Map<string, WIT.InterfaceClass[]>();
  for (const iface of interfaces) {
    if (iface.isRoot) {
      Object.values(iface._fields).forEach((func) => grouped.set(func._witName, [WIT.Interface(iface._name, { default: func })]));
      continue;
    }
    const name = importKey(iface._name);
    grouped.set(name, [...(grouped.get(name) ?? []), iface]);
  }
  return grouped;
}

// Observes the guest's use of the imports of a component instance: the resources that cross in
// import calls, and the guest's drops of host objects, which it reports to the registry to
// apply Γ's rules; and the calls the host's own code answers, which it logs. The UI can also
// call the host's imported resources directly, e.g. to create arguments for exports.
export class ImportObserver {
  // The imported interfaces by name, as jco keys them.
  public readonly interfaces: Map<string, WIT.InterfaceClass[]>;
  // The host's class for each imported resource, from the import jco takes it from.
  private readonly classes = new Map<WIT.ResourceClass, Function>();
  // Set while the UI calls the host directly, which isn't the guest using its imports.
  private direct = 0;
  // The log entry is created synchronously inside the observed import,
  // whether it prompts, runs JS or returns a promise.
  currentSubtask?: string;
  // Set while the host's own code runs for component-ui, e.g. reading the HTTP response a
  // handler set to show it, which isn't a call at all.
  private internal = 0;
  // Whose code implements each imported resource whose class the host has.
  private readonly code = new Map<WIT.ResourceClass, HostCode>();
  // Logs what the guest does with host instances that no import call shows: dropping its
  // handles on them, which the component model does without calling an import.
  public log?: (record: CallRecord) => ImportLog;
  // Replays the calls of the host's own code from what a run recorded of them. `type` is what the
  // call returns, if not the function's result, e.g. a constructor's.
  public replay?: (record: CallRecord, func: WIT.FuncClass, code: HostCode, type?: WIT.Type) => Replayed | undefined;
  // Checks the guest's drop of a host object against what a run recorded of it: the line
  // recorded of it, if any. Throws where the run differs, which traps the guest: it can't wait in
  // a drop.
  public dropped?: (record: CallRecord) => Answer | undefined;

  private readonly registry: ResourceRegistry;

  constructor(private readonly abi: AbiStore, interfaces: WIT.InterfaceClass[]) {
    this.registry = abi.registry;
    // jco may key imports without their version.
    this.interfaces = byImportName(interfaces);
  }

  get mockLabels() { return this.abi.mockLabels(); }

  public hostClass(resource: WIT.ResourceClass): Function | undefined {
    return this.classes.get(resource);
  }

  // Runs a call the UI makes on the host, e.g. a host resource's constructor.
  public callDirect<T>(call: () => T): T {
    this.direct++;
    try {
      return call();
    } finally {
      this.direct--;
    }
  }

  // Runs the host's own code for component-ui, e.g. to show what a call did; what it calls of
  // the host is neither logged nor the guest's.
  public internally<T>(call: () => T): T {
    this.internal++;
    try {
      return this.callDirect(call);
    } finally {
      this.internal--;
    }
  }

  // Wraps the import object for `pkg`, e.g. `wasi:cli/stdout`, which for `wasi` is the shim's.
  public wrap(pkg: string, mod: any, wasi: boolean): any {
    const name = importKey(pkg);
    const ifaces = this.interfaces.get(name);
    if (!ifaces) {
      return mod;
    }
    ifaces.flatMap((iface) => iface.get_resources()).forEach((resource) => this.code.set(resource, wasi ? 'wasi' : 'javascript'));
    const wrapped = new Map<string, unknown>();
    // An empty target, so wrapped values don't break the invariants of a frozen import object.
    return new Proxy(Object.create(null), {
      get: (_target, key) => {
        const value = Reflect.get(mod, key);
        if (typeof key !== 'string' || typeof value !== 'function') {
          return value;
        }
        if (!wrapped.has(key)) {
          const iface = ifaces.find((iface) => ownFunc(iface._fields, key) !== undefined);
          const func = iface && ownFunc(iface._fields, key);
          // One resource per version of the interface.
          const resources = ifaces.flatMap((iface) => iface.get_resources()).filter((r) => r._name === key);
          if (!func) {
            // jco takes a resource class from the import that defines it.
            resources.forEach((resource) => this.classes.set(resource, value));
          }
          wrapped.set(key, func
            ? this.wrapFunc(func, value, { callKind: 'func', iface: iface!._name }, key)
            : resources.length > 0 ? this.wrapClass(resources[0], value) : value);
        }
        return wrapped.get(key);
      },
      has: (_target, key) => Reflect.has(mod, key),
    });
  }

  private wrapFunc(func: WIT.FuncClass, fn: Function, callee: Callee, key: string): Function {
    const host = this;
    return function (this: any, ...args: any[]) {
      return host.observe(callee, func, key, args, () => fn.apply(this, args));
    };
  }

  private wrapClass(resource: WIT.ResourceClass, cls: Function): Function {
    const fields = resource._fields;
    const statics = new Map<string, Function>();
    return new Proxy(cls, {
      construct: (target, args, newTarget) => {
        const ctor = ownFunc(fields, 'constructor');
        const construct = () => Reflect.construct(target, args, newTarget);
        if (!ctor) {
          return construct();
        }
        const callee: Callee = { callKind: 'constructor', resource };
        // A mock class logs its constructions itself.
        const run = isMocked(cls) ? construct : () => this.construct(callee, ctor, args, resource, construct);
        return this.observe(callee, ctor, 'constructor', args, run);
      },
      get: (target, key, receiver) => {
        const value = Reflect.get(target, key, receiver);
        const func = typeof key === 'string' ? ownFunc(fields, key) : undefined;
        if (typeof key !== 'string' || func?.callKind !== 'static' || typeof value !== 'function') {
          return value;
        }
        if (!statics.has(key)) {
          statics.set(key, this.wrapFunc(func, value.bind(target), { callKind: 'static', resource }, key));
        }
        return statics.get(key);
      },
    });
  }

  // Watches what the guest does with a host object: dropping it, and calling its methods.
  public hook(instance: Instance) {
    const obj = instance.obj as any;
    const hooked = observers.has(obj);
    observers.set(obj, this);
    if (hooked) {
      return;
    }
    const destructor = obj[dispose];
    define(obj, dispose, function (this: any) {
      const host = observers.get(obj);
      const dropped = host?.registry.guestDropped(obj);
      if (host && dropped) {
        host.logDrop(dropped);
      }
      return typeof destructor === 'function' ? destructor.call(this) : undefined;
    });
    const { resource } = instance;
    for (const [name, func] of resource.get_method_funcs()) {
      const method = obj[name];
      // Mocked methods, e.g. a mock's, log their calls themselves.
      const prompts = typeof method === 'function' && isMocked(method);
      if (typeof method !== 'function') {
        continue;
      }
      define(obj, name, function (this: any, ...args: any[]) {
        const host = observers.get(obj);
        if (!host) {
          return method.apply(this, args);
        }
        const callee: Callee = { callKind: 'method', resource, self: obj };
        const invoke = () => method.apply(this, args);
        const call = prompts ? invoke : () => host.record(callee, func, name, args, host.code.get(resource) ?? 'javascript', invoke);
        return host.observe(callee, func, name, args, call);
      });
    }
  }

  // Logs the guest's drop of a host object, checked against the replay, if any.
  private logDrop(instance: Instance) {
    const record = describeDrop(instance, 'import');
    if (this.abi.active && !this.direct) this.abi.session.guestDrop(record.self!);
    const line = this.log?.(record);
    let by: Answer | undefined;
    try {
      by = this.dropped?.(record);
    } catch (err) {
      line?.error(err);
      throw err;
    }
    line?.answered(false, by);
    line?.result('');
  }

  // Calls an import for the guest. Owned arguments move from the guest to the host; owned
  // results, including in a thrown `err` payload, are handed to the guest.
  private observe(callee: Callee, func: WIT.FuncClass, key: string, args: any[], invoke: () => any) {
    if (this.direct > 0) return invoke();
    const { abi, registry } = this;
    const { session } = abi;
    // Describe arguments before moving them. Open the subtask before jco
    // can return from the lowering, including calls with a pending reply.
    let record: CallRecord;
    let id: string | undefined;
    let calledAt: bigint;
    session.beginWork();
    try {
      record = describeCall(registry, 'import', callee, func, key, args);
      const owned = func._args.flatMap(([_, type], i) => ownedHandles(type, args[i]));
      if (owned.length) registry.moved(owned, `moved into ${record.label}`);
      if (abi.active) [id] = session.call(record.callee, record.args);
    } finally {
      calledAt = session.endWork();
    }
    const returned = (value: any, failed: boolean) => {
      if (id && !abi.active) return;
      abi.work(returnedAt => {
        const type = failed ? thrownType(func) : returnedType(func);
        if (failed && !type) return;
        const ctor = !failed && callee.callKind === 'constructor' ? callee.resource : undefined;
        if (ctor) registry.acquired([[ctor, value]], record.label);
        else if (type) registry.acquired(ownedHandles(type, value), record.label);
        if (id) {
          const ret = ctor ? formatHandle(registry, value, ctor)
            : failed ? formatThrown(registry, func, value)
            : func.ret ? formatResult(registry, func, value) : undefined;
          session.ret(id, ret, { calledAt, returnedAt });
        }
      });
    };
    const success = (value: any) => {
      returned(value, false);
      return value;
    };
    const failure = (err: unknown): never => {
      const payload = thrownPayload(err);
      if (payload) returned(payload.value, true);
      throw err;
    };
    let result;
    const previous = this.currentSubtask;
    this.currentSubtask = id && '#' + id;
    try {
      result = invoke();
    } catch (err) {
      return failure(err);
    } finally {
      this.currentSubtask = previous;
    }
    // A synchronous result must stay synchronous for the first guest poll.
    return isThenable(result) ? result.then(success, failure) : success(result);
  }

  // Runs an import call that the host's own code answers, the user's JavaScript or the shim's,
  // logging it with its result as answered by that code, so that answers files record it. A
  // function without a result answers nothing; its call is logged, as one that needed no answer.
  public record(callee: Callee, func: WIT.FuncClass, key: string, args: any[], code: HostCode, invoke: () => any): any {
    if (this.internal > 0 || !this.log) {
      return invoke();
    }
    const record = describeCall(this.registry, 'import', callee, func, key, args);
    const line = this.log(record);
    const replayed = this.replay?.(record, func, code);
    if (replayed === 'stop') {
      // Where the run differs from the replay, the guest waits, as for an answer.
      return new Promise(() => {});
    }
    const by = answeredBy(code, replayed);
    // Before the host wrapper relates the handles it returns: the labels they are to get.
    const name = (type: WIT.Type | undefined, value: any) => {
      if (replayed?.labels && type) {
        ownedHandles(type, value).forEach(([_, obj], i) => {
          if (replayed.labels![i] !== undefined) {
            this.registry.name(obj, replayed.labels![i]);
          }
        });
      }
    };
    // The result after the host wrapper relates the handles it returns, so that they show by label.
    const returned = (value: any) => {
      if (!func.ret) {
        line.answered(false, by);
        line.result('');
        return;
      }
      name(returnedType(func), value);
      line.answered(false, by);
      queueMicrotask(() => line.result(formatResult(this.registry, func, value)));
    };
    const threw = (err: unknown) => {
      const payload = thrownType(func) === undefined ? undefined : thrownPayload(err);
      if (payload) {
        name(thrownType(func), payload.value);
        line.answered(false, by);
        queueMicrotask(() => line.result(formatThrown(this.registry, func, payload.value)));
      } else {
        line.answered(true, by);
        line.error(err);
      }
    };
    const returns = replayed?.returns;
    let result: any;
    try {
      result = invoke();
      const ret = func.ret instanceof WIT.RecClass ? func.ret.get_type() : func.ret;
      if (ret instanceof WIT.FutureClass && !this.direct) {
        result = func.isAsync && isThenable(result)
          ? result.then(value => new FutureResult(value))
          : new FutureResult(result);
      }
    } catch (err) {
      if (!returns) {
        threw(err);
        throw err;
      }
    }
    if (returns) {
      // The shim ran, for its state; the guest gets the recorded answer.
      const give = () => {
        let value: any;
        try {
          value = returns();
        } catch (err) {
          threw(err);
          throw err;
        }
        returned(value);
        return value;
      };
      return isThenable(result) ? result.then(give, give) : give();
    }
    if (isThenable(result)) {
      result.then(returned, threw);
    } else {
      returned(result);
    }
    return result;
  }

  // Runs a constructor of the host's own code, logging the call with its result as answered by
  // that code, so that a replay without it constructs a mock under the same label. A replay with
  // it gives the new object the recorded label.
  private construct(callee: Callee, func: WIT.FuncClass, args: any[], resource: WIT.ResourceClass, invoke: () => object): object {
    if (this.internal > 0 || !this.log) {
      return invoke();
    }
    const record = describeCall(this.registry, 'import', callee, func, 'constructor', args);
    const line = this.log(record);
    const code = this.code.get(resource) ?? 'javascript';
    const replayed = this.replay?.(record, func, code, WIT.ownedOf(resource));
    if (replayed === 'stop') {
      // The guest can't wait in a constructor.
      const err = new WebAssembly.RuntimeError(`The run differs from the replay at ${record.label}`);
      line.error(err);
      throw err;
    }
    const by = answeredBy(code, replayed);
    let obj: object;
    try {
      obj = invoke();
    } catch (err) {
      line.answered(true, by);
      line.error(err);
      throw err;
    }
    const label = replayed?.labels?.[0];
    if (label !== undefined) {
      this.registry.name(obj, label);
    }
    line.answered(false, by);
    // Once the host wrapper has registered the instance, so that it shows by label.
    queueMicrotask(() => line.result(formatHandle(this.registry, obj, resource)));
    return obj;
  }
}
