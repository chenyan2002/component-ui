import type * as runtime from '@bytecodealliance/jco-cm-runtime/runtime';
import * as waitable from '@bytecodealliance/jco-cm-runtime/intrinsics/waitable';
import type { Session } from './obj/interfaces/local-bindgen-abi';

interface Entry {
  label: string;
  handles: runtime.RepTable;
  members: Set<runtime.ComponentWaitable>;
}

export interface WaitableMember {
  label: string;
  operation?: 'read' | 'write' | 'subtask';
  ready: boolean;
}

// One instance per store. A set's display number survives membership changes,
// but a new set reusing its handle gets a new number.
export class WaitableSets extends EventTarget {
  deferCallback?: (resume: () => void) => boolean;
  private readonly entries = new Map<runtime.WaitableSet, Entry>();
  private readonly watched = new WeakSet<runtime.ComponentWaitable>();
  private next = 1;
  private scheduled = false;
  private disposed = false;

  constructor(private readonly session: Session, private readonly guide: boolean | 'prefer') {
    super();
  }

  get size() { return this.entries.size; }

  // The UI only observes readiness. Only jco (or guided replay on its behalf)
  // may get the event, which consumes it and can also run a lazy callback.
  rows() {
    return Array.from(this.entries, ([set, { label, members, handles }]) => {
      const items = Array.from(members, (member): WaitableMember => {
        const handle = member.idx();
        const index = set.componentIdx();
        const ready = member.hasPendingEvent();
        const slot = handle && handles.get(handle) as runtime.AsyncSubtask | runtime.StreamPayloadEnd | runtime.FuturePayloadEnd;
        const raw = handle === null ? 'Unbound' : '@' + index + ':' + handle;
        if (!slot || slot.getWaitable?.() !== member) return { label: raw, ready };
        const operation = 'isReadable' in slot ? slot.isReadable() ? 'read' : 'write' : 'subtask';
        try {
          return { label: this.session.sourceOf(index, handle), operation, ready };
        } catch {
          // A delivered subtask can remain in the set after Γ retires it.
          return { label: raw, operation, ready };
        }
      });
      return { label, members: items, waiting: set.numWaiting(), ready: items.filter(item => item.ready).length };
    });
  }

  readonly module = {
    ...waitable,
    waitableSetNew: (context, index) => {
      const handle = waitable.waitableSetNew(context, index);
      const handles = context.lookup.asyncState.get(index)!.handles;
      this.observe(handles.get(handle) as runtime.WaitableSet, handles);
      return handle;
    },
    waitableSetDrop: (context, index, handle) => {
      const set = context.lookup.asyncState.get(index)?.handles.get(handle);
      waitable.waitableSetDrop(context, index, handle);
      if (this.entries.delete(set as runtime.WaitableSet)) this.changed();
    },
  } satisfies runtime.WaitableModule;

  private observe(set: runtime.WaitableSet, handles: runtime.RepTable) {
    const members = new Set<runtime.ComponentWaitable>();
    this.entries.set(set, { label: '#set-' + this.next++, handles, members });
    const add = set.addWaitable.bind(set);
    const remove = set.removeWaitable.bind(set);
    const increment = set.incrementNumWaiting.bind(set);
    const decrement = set.decrementNumWaiting.bind(set);
    Object.assign(set, {
      addWaitable: (member: runtime.ComponentWaitable) => {
        add(member);
        members.add(member);
        this.watch(member);
        this.changed();
      },
      removeWaitable: (member: runtime.ComponentWaitable) => {
        const removed = remove(member);
        if (members.delete(member)) this.changed();
        return removed;
      },
      incrementNumWaiting: (n?: number) => { increment(n); this.changed(); },
      decrementNumWaiting: (n?: number) => { decrement(n); this.changed(); },
    });
    if (this.guide) {
      const take = set.getPendingEvent.bind(set);
      const wait = set.waitUntilCallback.bind(set);
      Object.assign(set, {
        getPendingEvent: () => this.session.replaying()
          ? this.takeRecorded(set.componentIdx(), members, take) : take(),
        waitUntilCallback: (...args: Parameters<runtime.WaitableSet['waitUntilCallback']>) => {
          // jco takes an already-ready event synchronously. Leave it in the
          // set until the scheduler has run the preceding host operations.
          if (this.deferCallback && set.hasPendingEvent() && this.deferCallback(() => wait(...args))) return;
          wait(...args);
        },
      });
    }
    this.changed();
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

  private takeRecorded(index: number, members: Set<runtime.ComponentWaitable>, take: runtime.WaitableSet['getPendingEvent']) {
    const expected = this.session.nextSource();
    const ready = [];
    for (const member of members) {
      if (!member.hasPendingEvent()) continue;
      const handle = member.idx();
      if (handle === null) throw new Error('Ready waitable has no handle');
      ready.push({ member, source: this.session.sourceOf(index, handle) });
    }
    const matches = ready.filter(candidate => candidate.source === expected);
    if (matches.length !== 1) {
      if (this.guide === 'prefer') return take();
      throw new Error(`Expected ${expected}, ready ${ready.map(c => c.source).join(', ')}`);
    }
    return matches[0].member.getPendingEvent();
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
  }
}
