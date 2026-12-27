import { bindgenForGuest } from './bindgen';
import type { HookSite, Session } from './obj/interfaces/local-bindgen-abi';
import { qualified } from './call-record';
import { isThenable } from './import-observer';
import { PairIds, provider } from './abi-provider';
import { ResourceRegistry, thrownPayload, thrownType } from './resources';
import { formatArgList, formatResult, formatThrown } from './wave';
import type { FuncClass, InterfaceClass, AsyncHandle } from './wit';

export const hooksName = 'proxy:abi/hooks';

// Check live execution against a trace. Supplying the host answers remains
// the caller's responsibility. A proxy trace may use raw @instance:handle.
export interface TraceCheck {
  trace: string;
  pairs: boolean;
  guide: boolean;
}

export class AbiStore {
  static async create(sites: HookSite[], imports: InterfaceClass[], check?: TraceCheck) {
    const ids = check?.pairs === false ? undefined : new PairIds();
    const { abi: { Session } } = await bindgenForGuest(ids?.lookup);
    const session = check ? Session.replay(sites, !!ids, check.trace) : Session.recordRun(sites, true);
    return new AbiStore(session, new ResourceRegistry(imports, session), ids, check?.guide ?? false);
  }

  readonly hooks;
  readonly modules;
  private instantiating = true;
  private stopped = false;
  private stopGuest?: () => void;
  private readonly errors = new Map<number, string>();

  private constructor(
    readonly session: Session, readonly registry: ResourceRegistry, private readonly ids: PairIds | undefined, guide: boolean,
  ) {
    this.modules = provider(session, ids, guide);
    this.hooks = {
      before: session.before.bind(session),
      after: session.after.bind(session),
      event: session.event.bind(session),
    };
    registry.asyncHandleId = (type, value) => this.asyncHandleId(type, value);
  }

  private asyncHandleId(type: AsyncHandle, value: object | number): string {
    if (type.kind === 'error-context' && typeof value === 'number') {
      // jco passes a store-local rep for an error context.
      const name = this.errors.get(value) ?? `error-context-${this.errors.size + 1}`;
      this.errors.set(value, name);
      return name;
    }
    if (!this.ids || typeof value !== 'object') throw new Error(`Cannot label ${type.name}`);
    let label = this.ids.labels.get(value);
    if (!label) {
      label = this.session.hostLabel(type.kind === 'stream', undefined);
      this.ids.labels.set(value, label);
    }
    return label.slice(1);
  }

  dispose() {
    if (this.stopped) return;
    this.stopped = true;
    this.registry.asyncHandleId = undefined;
    try {
      this.stopGuest?.();
    } finally {
      this.session[Symbol.dispose]();
    }
  }

  startExport(id: string, method: string, args: string[]) {
    this.session.startExport(id, method, args);
    const handed: string[] = [];
    const labels = {
      idOf: (obj: unknown) => this.registry.idOf(obj),
      asyncHandleId: (type: AsyncHandle, value: object | number) => {
        const label = this.asyncHandleId(type, value);
        if (type.kind !== 'error-context') handed.push('#' + label);
        return label;
      },
    };
    const returned = (value?: string) => {
      if (!this.stopped) this.session.exportRet(id, value, handed);
    };
    return { labels, returned };
  }

  private startImport(method: string, args: string[]) {
    const [id] = this.session.call(method, args);
    const returned = (value?: string) => {
      if (!this.stopped) this.session.ret(id, value, undefined);
    };
    return { labels: this.registry, returned };
  }

  // Register the call synchronously, before jco can lower a pending promise.
  // A synchronous result must stay synchronous for the guest's first poll.
  private forward(method: string, func: FuncClass, invoke: Function, args: unknown[]) {
    const wave = formatArgList(this.registry, func, args);
    const { labels, returned } = this.startImport(method, wave);
    const success = (value: unknown) => {
      if (!this.stopped) returned(func.ret ? formatResult(labels, func, value) : undefined);
      return value;
    };
    const failure = (err: unknown): never => {
      const payload = thrownPayload(err);
      if (!this.stopped && payload && thrownType(func)) returned(formatThrown(labels, func, payload.value));
      throw err;
    };
    let result;
    try {
      result = invoke(...args);
    } catch (err) {
      return failure(err);
    }
    return isThenable(result) ? result.then(success, failure) : success(result);
  }

  wrapImports(mod: object, iface: InterfaceClass) {
    const wrapped = Object.create(mod);
    for (const [key, func] of Object.entries(iface._fields)) {
      const name = qualified(iface._name, func._witName);
      const invoke = Reflect.get(mod, key);
      Object.defineProperty(wrapped, key, {
        // Core start functions run before any export task exists. The host
        // still logs and answers their imports during instantiation.
        value: (...args: unknown[]) => this.instantiating ? invoke(...args) : this.forward(name, func, invoke, args),
      });
    }
    return wrapped;
  }

  ready(exports: any) {
    this.instantiating = false;
    this.stopGuest = exports._util?.stop;
  }
}
