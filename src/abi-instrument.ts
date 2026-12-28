import { bindgenForGuest } from './bindgen';
import type { HookSite, Session } from './obj/interfaces/local-bindgen-abi';
import { PairIds, provider } from './abi-provider';
import { WaitableSets } from './waitable-sets';
import { StreamPairs } from './stream-pairs';
import { forwardedReader, MockEnds } from './mock-ends';
import { HostCopies } from './host-copies';
import { ResourceRegistry } from './resources';
import type { InterfaceClass, AsyncHandle } from './wit';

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

  readonly pairs: StreamPairs;
  readonly sets: WaitableSets;
  readonly mocks = new MockEnds(this);
  private readonly copies = new HostCopies(this);
  // A live viewer can schedule a snapshot after this turn. Unset in the
  // CLI and while inspecting a separate recording.
  onTrace?: () => void;
  readonly hooks;
  readonly modules;
  private instantiating = true;
  private stopped = false;
  private stopGuest?: () => void;
  private readonly errors = new Map<number, string>();

  private constructor(
    readonly session: Session, readonly registry: ResourceRegistry, private readonly ids: PairIds | undefined, guide: boolean,
  ) {
    this.pairs = new StreamPairs(session);
    this.sets = new WaitableSets(session, guide);
    this.modules = provider(session, ids, this.sets, this.copies);
    this.hooks = {
      before: (...args: Parameters<Session['before']>) => { session.before(...args); this.onTrace?.(); },
      after: (...args: Parameters<Session['after']>) => { session.after(...args); this.onTrace?.(); },
      event: (...args: Parameters<Session['event']>) => { session.event(...args); this.onTrace?.(); },
    };
    if (ids) registry.mockEnds = this.mocks;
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
    let label = this.ids.labels.get(value) ?? forwardedReader(value)?.label;
    if (!label) {
      label = this.session.hostLabel(type.kind === 'stream', undefined);
      if (type.kind !== 'error-context') this.mocks.register(label, type, value);
    }
    this.ids.labels.set(value, label);
    if (type.kind !== 'error-context') this.copies.payload(label, type);
    return label.slice(1);
  }

  dispose() {
    if (this.stopped) return;
    this.stopped = true;
    this.onTrace = undefined;
    this.mocks.dispose();
    this.pairs.dispose();
    this.sets.dispose();
    this.registry.mockEnds = undefined;
    this.registry.asyncHandleId = undefined;
    try {
      this.stopGuest?.();
    } finally {
      this.session[Symbol.dispose]();
    }
  }

  // Readers handed to an export caller or a mocked import are controlled
  // by the UI. A JavaScript implementation manages its own readers.
  mockLabels(handed?: string[]) {
    return {
      idOf: (obj: unknown) => this.registry.idOf(obj),
      asyncHandleId: (type: AsyncHandle, value: object | number) => {
        const label = this.asyncHandleId(type, value);
        if (type.kind !== 'error-context') {
          this.mocks.accept('#' + label, type);
          handed?.push('#' + label);
        }
        return label;
      },
    };
  }

  startExport(id: string, method: string, args: string[]) {
    this.session.startExport(id, method, args);
    const handed: string[] = [];
    const labels = this.mockLabels(handed);
    const returned = (value?: string) => {
      if (!this.stopped) this.session.exportRet(id, value, handed);
    };
    return { labels, returned };
  }

  // Start functions have no export task. Their imports belong only to the log.
  get active() {
    return !this.instantiating && !this.stopped;
  }

  // A synchronous span of recorder work. Never include guest or host execution.
  work<T>(fn: (now: bigint) => T): T {
    if (this.stopped) return fn(0n);
    const now = this.session.beginWork();
    try {
      return fn(now);
    } finally {
      this.session.endWork();
      this.onTrace?.();
    }
  }

  ready(exports: any) {
    this.instantiating = false;
    this.stopGuest = exports._util?.stop;
  }
}
