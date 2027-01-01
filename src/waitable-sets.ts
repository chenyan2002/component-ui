import type * as runtime from '@bytecodealliance/jco-cm-runtime/runtime';
import type { Session, SetChange } from './obj/interfaces/local-bindgen-abi';

type Members = Map<runtime.ComponentWaitable, Omit<WaitableMember, 'ready'>>;

export interface WaitableMember {
  label: string;
  operation?: 'read' | 'write' | 'subtask';
  ready: boolean;
}

// Bind the recorder's labels to live jco objects at creation and join.
export class WaitableSets extends EventTarget {
  deferCallback?: (set: string, resume: () => void) => boolean;
  private readonly entries = new Map<string, { set: runtime.WaitableSet; members: Members }>();
  private readonly watched = new WeakSet<runtime.ComponentWaitable>();
  // Zero-based guest observation index, independent of intervening host actions.
  // Kept only for this run. Replay validates the delivered event alone.
  readonly snapshots = new Map<number, string[]>();
  private scheduled = false;
  private disposed = false;

  constructor(
    private readonly session: Session, private readonly guide: boolean | 'prefer',
    readonly tables = new Map<number, runtime.RepTable>(),
  ) {
    super();
  }

  get size() { return this.entries.size; }

  // The UI only observes readiness. Only jco (or guided replay on its behalf)
  // may get the event, which consumes it and can also run a lazy callback.
  rows() {
    return Array.from(this.entries, ([label, { set, members }]) => {
      const items = Array.from(members, ([member, info]) => ({ ...info, ready: member.hasPendingEvent() }));
      return { label, members: items, waiting: set.numWaiting(), ready: items.filter(item => item.ready).length };
    });
  }

  apply(change: SetChange, instance: number, handle: number, result: bigint) {
    const table = this.tables.get(instance)!;
    if (change.tag === 'created') {
      this.observe(change.val, table.get(Number(result)) as runtime.WaitableSet);
    } else if (change.tag === 'dropped') {
      this.entries.delete(change.val);
    } else {
      const [set, label] = change.val;
      const slot = table.get(handle) as runtime.AsyncSubtask | runtime.StreamPayloadEnd |
        runtime.FuturePayloadEnd | runtime.ComponentWaitable;
      const member = 'getWaitable' in slot ? slot.getWaitable() : slot;
      const operation = 'isReadable' in slot ? slot.isReadable() ? 'read' : 'write'
        : 'getWaitable' in slot ? 'subtask' : undefined;
      this.entries.get(set)!.members.set(member, { label, operation });
      this.watch(member);
    }
    this.changed();
  }

  private observe(label: string, set: runtime.WaitableSet) {
    const members: Members = new Map();
    this.entries.set(label, { set, members });
    const take = set.getPendingEvent.bind(set);
    const remove = set.removeWaitable.bind(set);
    const increment = set.incrementNumWaiting.bind(set);
    const decrement = set.decrementNumWaiting.bind(set);
    Object.assign(set, {
      getPendingEvent: () => this.take(label, members, take),
      // jco removes the exact member on detach, rejoin or implicit drop.
      // Both ends of a pair can share the same recorded label.
      removeWaitable: (member: runtime.ComponentWaitable) => {
        const removed = remove(member);
        if (members.delete(member)) this.changed();
        return removed;
      },
      incrementNumWaiting: (n?: number) => { increment(n); this.changed(); },
      decrementNumWaiting: (n?: number) => { decrement(n); this.changed(); },
    });
    if (this.guide) {
      const wait = set.waitUntilCallback.bind(set);
      Object.assign(set, {
        waitUntilCallback: (...args: Parameters<runtime.WaitableSet['waitUntilCallback']>) => {
          // jco takes an already-ready event synchronously. Leave it in the
          // set until the scheduler has run the preceding host operations.
          if (this.deferCallback && set.hasPendingEvent() && this.deferCallback(label, () => wait(...args))) return;
          wait(...args);
        },
      });
    }
  }

  private watch(member: runtime.ComponentWaitable) {
    if (this.watched.has(member)) return;
    this.watched.add(member);
    const publish = member.setPendingEvent.bind(member);
    const take = member.getPendingEvent.bind(member);
    Object.assign(member, {
      setPendingEvent: (event: () => runtime.WaitableEvent) => {
        publish(event);
        if (member.isInSet()) this.changed();
      },
      getPendingEvent: () => {
        const event = take();
        if (event && member.isInSet()) this.changed();
        return event;
      },
    });
  }

  private take(set: string, members: Members, take: runtime.WaitableSet['getPendingEvent']) {
    const ready = Array.from(members).filter(([member]) => member.hasPendingEvent());
    const sources = ready.map(([, info]) => info.label);
    this.snapshots.set(this.session.guestProgress(), sources);
    if (!this.guide || this.session.replayState() !== 'checking') return take();
    const expected = this.session.nextDelivery();
    if (expected?.set !== set) {
      if (this.guide === 'prefer') return take();
      throw new Error(`Expected ${expected?.set ?? 'no delivery'}, got a delivery from ${set}`);
    }
    const matches = ready.filter(([, info]) => info.label === expected.source);
    if (matches.length !== 1) {
      if (this.guide === 'prefer') return take();
      throw new Error(`Expected ${expected.source}, ready ${sources.join(', ')}`);
    }
    const [member] = matches[0];
    return member.getPendingEvent();
  }

  private changed() {
    if (this.scheduled || this.disposed) return;
    this.scheduled = true;
    queueMicrotask(() => {
      this.scheduled = false;
      if (!this.disposed) this.dispatchEvent(new Event('change'));
    });
  }

  dispose() {
    this.disposed = true;
    this.entries.clear();
    this.snapshots.clear();
  }
}
