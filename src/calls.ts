import * as WIT from './wit';
import type { AbiStore } from './abi-instrument';
import { CallRecord, Callee, describeCall, describeDrop } from './call-record';
import { TRAP } from './answering';
import { LogEntry } from './log';
import { ImportObserver, isThenable, MOCK } from './import-observer';
import { MockFactory } from './draft';
import { argHandles, type OwnedHandle, ownedHandles, ResourceRegistry, returnedType, thrownPayload, thrownType } from './resources';
import { formatHandle, formatResult, formatThrown, formatValue, labelsOf, sameShape } from './wave';

export interface ExportsContext {
  // Exports of the instantiated component, as returned by jco's `instantiate`.
  exports: any;
  abi: AbiStore;
  log(call: CallRecord): LogEntry;
  registry: ResourceRegistry;
  host: ImportObserver;
  activity: CallActivity;
  // Mock instances of host resources, whose methods are mocked in the console.
  mocks: MockFactory;
  // Reports an error a call failed with, e.g. a trap's stack; the browser's console by default.
  report?: (err: unknown) => void;
}

// Counts calls that haven't returned. While one waits, e.g. on an import prompt, the component
// instance can't be entered again, so the UI doesn't start others. Emits `change` events.
export class CallActivity extends EventTarget {
  public pending = 0;

  public async track<T>(call: () => Promise<T>): Promise<T> {
    this.set(this.pending + 1);
    try {
      return await call();
    } finally {
      this.set(this.pending - 1);
    }
  }

  private set(pending: number) {
    this.pending = pending;
    this.dispatchEvent(new Event('change'));
  }
}

// (Un)subscribes `listener` to changes of the context's instances and running calls.
export function watchContext(ctx: ExportsContext | undefined, listener: () => void, on: boolean) {
  for (const target of [ctx?.registry, ctx?.activity, ctx?.abi.mocks]) {
    if (on) {
      target?.addEventListener('change', listener);
    } else {
      target?.removeEventListener('change', listener);
    }
  }
}

export type CallTarget =
  | { type: 'func'; iface: WIT.InterfaceClass }
  | { type: 'constructor' | 'static'; iface: WIT.InterfaceClass; resource: WIT.ResourceClass }
  // Methods take the instance (`self`) as their first argument.
  | { type: 'method'; resource: WIT.ResourceClass };

function exportsOf(ctx: ExportsContext, iface: WIT.InterfaceClass): any {
  return iface.isRoot ? ctx.exports : ctx.exports[iface._name];
}

// The class of a resource: the component's export, or the host's class for an imported one.
function resourceClass(ctx: ExportsContext, iface: WIT.InterfaceClass, resource: WIT.ResourceClass): any {
  if (!ctx.registry.isImported(resource)) {
    return exportsOf(ctx, iface)[resource._name];
  }
  const cls = ctx.host.hostClass(resource);
  if (!cls) {
    throw new Error(`The host doesn't implement ${resource.witName}`);
  }
  return cls;
}

// Whether the call goes to the host rather than the guest: it is on an imported resource.
function callsHost(ctx: ExportsContext, target: CallTarget): boolean {
  switch (target.type) {
    case 'func':
      return false;
    case 'constructor':
    case 'static':
    case 'method':
      return ctx.registry.isImported(target.resource);
  }
}

function callee(target: CallTarget, args: any[]): Callee {
  switch (target.type) {
    case 'func':
      return { callKind: 'func', iface: target.iface._name };
    case 'constructor':
    case 'static':
      return { callKind: target.type, resource: target.resource };
    case 'method':
      return { callKind: 'method', resource: target.resource, self: args[0] };
  }
}

// The call of `name`, jco's name for `func`, with `args`, as a function to invoke.
function resolveCall(ctx: ExportsContext, target: CallTarget, name: string, func: WIT.FuncClass, args: any[]): () => any {
  switch (target.type) {
    case 'func': {
      const mod = exportsOf(ctx, target.iface);
      return () => mod[name](...args);
    }
    case 'constructor': {
      const cls = resourceClass(ctx, target.iface, target.resource);
      return () => new cls(...args);
    }
    case 'static': {
      const cls = resourceClass(ctx, target.iface, target.resource);
      if (typeof cls[name] !== 'function') {
        throw new Error(`${target.resource.witName}.${func.displayName(name)} is not implemented`);
      }
      return () => cls[name](...args);
    }
    case 'method': {
      const [self, ...rest] = args;
      return () => self[name](...rest);
    }
  }
}

// Calls `name`, jco's name for `func`, with `args`. With `expected`, the result a recording
// has for the call, checks the call's against it, in full: its value, and its labels, which Γ
// checks as it relates them. Returns why it differs, if it does.
export function call(
  ctx: ExportsContext, target: CallTarget, name: string, func: WIT.FuncClass, args: any[], expected?: string,
): Promise<string | undefined> {
  return ctx.activity.track(() => run(ctx, target, name, func, args, expected));
}

async function run(
  ctx: ExportsContext, target: CallTarget, name: string, func: WIT.FuncClass, args: any[], expected?: string,
): Promise<string | undefined> {
  const { registry } = ctx;
  const funcArgs = target.type === 'method' ? args.slice(1) : args;
  // Mocks the user picked for arguments are theirs until the call takes them; registered
  // first, so that the call shows them by label: the one a recording gave, or a fresh one.
  const handles = argHandles(func, funcArgs);
  if (target.type === 'method') {
    handles.unshift([target.resource, args[0], true]);
  }
  for (const [resource, obj] of handles) {
    if (resource instanceof WIT.ResourceClass && MOCK in obj && !registry.instanceOf(obj)) {
      registry.hold(resource, obj, 'new mock');
    }
  }
  const toHost = callsHost(ctx, target);
  const describe = () => describeCall(registry, toHost ? 'host' : 'export', callee(target, args), func, name, funcArgs);
  const record = toHost ? describe() : ctx.abi.work(describe);
  const check = new ResultCheck(registry, resultType(target, func), expected);
  let invoke: () => any;
  try {
    invoke = resolveCall(ctx, target, name, func, args);
  } catch (err) {
    ctx.log(record).error(err);
    return check.trapped();
  }
  const fate = `moved into ${record.label}`;
  const entry = ctx.log(record);
  if (toHost) {
    // The host takes the owned host objects; the guest isn't involved. What it returns is the
    // UI's, and the new host objects take the file's labels, if any.
    registry.gaveHost(handles.filter(([type, , borrow]) => type instanceof WIT.ResourceClass && !borrow).map(([_, obj]) => obj), fate);
    return settle(ctx, target, func, () => ctx.host.callDirect(invoke), entry, check, (owned) => (labels) => {
      owned.forEach(([resource, obj], i) => {
        if (!(resource instanceof WIT.ResourceClass)) return;
        if (labels?.[i] !== undefined && !registry.instanceOf(obj)) {
          registry.name(obj, labels[i]);
        }
        const instance = registry.hold(resource, obj, record.label);
        if (labels?.[i] !== undefined && instance.id !== labels[i]) {
          throw new Error(`the file has #${labels[i]}, the host returned #${instance.id}`);
        }
      });
    });
  }
  // Open the task before relating arguments so Γ can scope the host's lends.
  const id = ctx.abi.session.openExport();
  try {
    try {
      ctx.abi.work(() => registry.sent(handles, record.label, id));
    } catch (err) {
      entry.error(err);
      return check.trapped();
    }
    const task = ctx.abi.startExport(id, record.callee, record.args);
    record.traceId = '#' + id;
    return await settle(ctx, target, func, invoke, entry, check,
      owned => labels => ctx.abi.work(() => registry.returned(owned, record.label, labels)), task);
  } finally {
    registry.endScope(id);
  }
}

// Runs a call and checks what it returned, or threw in an `err`, against the file's: the handles
// among it cross to the UI, as `relate` relates them, with the file's labels if any.
async function settle(
  ctx: ExportsContext, target: CallTarget, func: WIT.FuncClass, invoke: () => any, entry: LogEntry, check: ResultCheck,
  relate: (owned: OwnedHandle[]) => (labels?: string[]) => void,
  task?: ReturnType<AbiStore['startExport']>,
): Promise<string | undefined> {
  const { registry } = ctx;
  const format = (fn: () => string) => task ? ctx.abi.work(fn) : fn();
  let result: any;
  try {
    result = invoke();
    // An import answered right away returns its value, which is registered before the
    // import's log line shows it.
    if (isThenable(result)) {
      result = await result;
    }
  } catch (err) {
    (ctx.report ?? console.error)(err);
    const payload = thrownType(func) === undefined ? undefined : thrownPayload(err);
    if (!payload) {
      entry.error(err);
      return check.trapped();
    }
    const ready = task?.ready();
    if (ready) await ready;
    const owned = ownedHandles(thrownType(func)!, payload.value);
    return check.returned({ tag: 'err', val: payload.value }, owned, relate(owned), () => {
      const text = format(() => formatThrown(task?.labels ?? registry, func, payload.value));
      task?.returned(text);
      entry.error(text);
    });
  }
  const ready = task?.ready();
  if (ready) await ready;
  const owned = returnedHandles(target, func, result);
  return check.returned(wholeValue(target, func, result), owned, relate(owned), () => {
    const text = format(() => target.type === 'constructor'
      ? formatHandle(registry, result, target.resource)
      : formatResult(task?.labels ?? registry, func, result));
    task?.returned(text || undefined);
    entry.result(text);
  });
}

// The whole result type of a call, if it has one: a constructor's is its resource.
function resultType(target: CallTarget, func: WIT.FuncClass): WIT.Type | undefined {
  return target.type === 'constructor' ? WIT.ownedOf(target.resource) : func.ret;
}

// The handles a call returned, which the UI gets.
function returnedHandles(target: CallTarget, func: WIT.FuncClass, result: any): OwnedHandle[] {
  if (target.type === 'constructor') {
    return [[target.resource, result]];
  }
  const type = returnedType(func);
  return type ? ownedHandles(type, result) : [];
}

// A call's result, as jco returns it, as a value of its whole result type: a `result` with jco's
// `ok` payload.
function wholeValue(target: CallTarget, func: WIT.FuncClass, result: any): any {
  return target.type !== 'constructor' && thrownType(func) !== undefined ? { tag: 'ok', val: result } : result;
}

// Checks a call's result against `expected`, the one a recording has, if it has one.
class ResultCheck {
  constructor(private readonly registry: ResourceRegistry, private readonly type: WIT.Type | undefined, private readonly expected?: string) {}

  // The call failed, e.g. trapped: why that isn't the file's result.
  public trapped(): string | undefined {
    const { expected } = this;
    return expected === undefined || expected === TRAP ? undefined : `it failed, rather than return ${expected}`;
  }

  // The call returned `value`, of the whole result type, with the handles `owned`, which
  // `relate` relates with the file's labels, if the rest of the value is the file's (Γ checks
  // them), and `log` logs. Why it isn't the file's result.
  public returned(
    value: any, owned: OwnedHandle[], relate: (labels?: string[]) => void, log: () => void,
  ): string | undefined {
    const { registry, type, expected } = this;
    let why: string | undefined;
    if (expected !== undefined) {
      const actual = type ? formatValue(registry, type, value) : '()';
      const same = expected !== TRAP && (type ? sameShape(type, value, expected) : expected === '()');
      why = same ? undefined : expected === TRAP ? `it returned ${actual}, rather than fail` : `it returned ${actual}, not ${expected}`;
    }
    try {
      // The labels only if the rest is the file's, so that they pair with the right handles.
      relate(why === undefined && expected !== undefined && owned.length > 0 ? labelsOf(expected) : undefined);
    } catch (err) {
      // Γ found the handles aren't the file's, e.g. the guest returned `#x-2` where the file has
      // `#x-3`; Γ is unchanged.
      why = `its handles aren't the file's: ${err instanceof Error ? err.message : String(err)}`;
    } finally {
      log();
    }
    return why;
  }
}

// Drops an instance the UI holds. Whether the drop failed, e.g. as the destructor trapped.
export function drop(ctx: ExportsContext, instance: string): boolean {
  const record = describeDrop(ctx.registry.instance(instance)!);
  const entry = ctx.log(record);
  try {
    const session = record.kind === 'export' ? ctx.abi.session : undefined;
    session?.startResourceDrop(record.self!);
    try {
      ctx.registry.drop(instance);
    } finally {
      session?.endResourceDrop();
    }
    entry.result('dropped');
    return false;
  } catch (err) {
    entry.error(err);
    return true;
  }
}
