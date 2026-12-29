import type * as runtime from '@bytecodealliance/jco-cm-runtime/runtime';
import type { CopyResult, EndKind, EndPair, Place, Session } from './obj/interfaces/local-bindgen-abi';

type Pair = runtime.InternalStream | runtime.InternalFuture;
type End = ReturnType<Pair['readEnd'] | Pair['writeEnd']>;

export interface PairEnd {
  holder: 'guest' | 'host';
  status: 'idle' | 'blocked' | 'pending' | 'ready' | 'done' | 'cancelled' | 'dropped';
}

export type PairEvent = string | { description: string; value: string };

interface Entry {
  label: string;
  type: string;
  creator: 'guest' | 'host';
  history: PairEvent[];
  // Ignore repeated lifts/lowers to the same side when recording handoffs.
  lastReader: Place;
  pair?: Pair;
  // Γ removes each dropped end. Keep only its last holder for the history.
  dropped: EndPair;
}

// jco's CopyResult discriminants for both streams and futures.
export const copyResults: readonly CopyResult[] = ['completed', 'dropped', 'cancelled'];

function copyDescription(actor: 'Guest' | 'Host', read: boolean, count: number, result: CopyResult) {
  const operation = read ? 'read' : 'write';
  const copied = `${actor} ${read ? 'read' : 'wrote'} ${count} ${count === 1 ? 'item' : 'items'}`;
  if (result === 'completed') return copied;
  const reason = result === 'cancelled' ? 'cancelled' : read ? 'writer closed' : 'reader closed';
  return `${count ? copied : `${actor} ${operation}`} (${reason})`;
}

function handoff(entry: Entry, to: Place) {
  if (entry.lastReader === to) return;
  entry.lastReader = to;
  entry.history.push(to === 'guest' ? 'Reader passed to guest' : 'Reader passed to host');
}

function status(end: End, peer: End): PairEnd['status'] {
  if (end.hasPendingEvent()) return 'ready';
  if (end.isDoneState()) return 'done';
  if ('isCancelledState' in end && end.isCancelledState()) return 'cancelled';
  if (!end.isCopying()) return 'idle';
  // The buffer belongs to the pair. Only attribute the wait to this end
  // when the peer has no operation of its own.
  if (end.getPendingBufferMeta().buffer && !peer.isDropped() && peer.isIdleState()) return 'blocked';
  return 'pending';
}

// Creation order and display history for one store. Γ owns live locations.
// Inspect jco's copy state without taking a ready event or starting a read.
export class StreamPairs extends EventTarget {
  private readonly entries = new Map<string, Entry>();
  // Guest reader drops aren't JSONL events. Keep their position even if
  // the user dismisses the pair before editing the live recording.
  readonly futureReaderDrops = new Map<string, number>();
  private scheduled = false;
  private disposed = false;

  constructor(private readonly session: Session) {
    super();
  }

  get size() { return this.entries.size; }

  reader(label: string) {
    return this.entries.get(label)?.pair?.readEnd();
  }

  rows() {
    if (this.disposed || !this.size) return [];
    const live = new Map(this.session.pairBindings());
    return Array.from(this.entries.values(), entry => {
      const { label, type, creator, pair, dropped, history } = entry;
      const ends = live.get(label);
      const describe = (kind: EndKind): PairEnd => {
        const place = ends?.[kind] ?? dropped[kind];
        const holder = place === 'guest' ? 'guest' : 'host';
        if (!ends?.[kind]) return { holder, status: 'dropped' };
        if (!pair) return { holder, status: 'idle' };
        const read = pair.readEnd();
        const write = pair.writeEnd();
        return { holder, status: kind === 'readable' ? status(read, write) : status(write, read) };
      };
      return {
        label, type, creator, history: history as readonly PairEvent[],
        readable: describe('readable'), writable: describe('writable'), ended: !ends,
      };
    });
  }

  track(label: string, kind: 'stream' | 'future', pair: Pair) {
    let entry = this.entries.get(label);
    if (entry) {
      entry.pair = pair;
      // openPair attached the host-created reader to the guest.
      handoff(entry, 'guest');
    } else {
      const payload = pair.readEnd().getElemMeta().payloadTypeName;
      const type = payload && /^(?:[usf]\d+|bool|char|string)$/i.test(payload) ? `${kind}<${payload.toLowerCase()}>` : kind;
      entry = { label, type, creator: 'guest', pair, dropped: {}, lastReader: 'guest', history: ['Pair created by guest'] };
      this.entries.set(label, entry);
    }
    const reader = pair.readEnd();
    const writer = pair.writeEnd();
    for (const end of [reader, writer]) {
      const read = end === reader;
      const peer = read ? writer : reader;
      const guestHeld = () => read ? entry.lastReader === 'guest' : entry.creator === 'guest';
      const setState = end.setCopyState.bind(end);
      const publish = end.setPendingEvent.bind(end);
      const take = end.getPendingEvent.bind(end);
      Object.assign(end, {
        getPendingEvent: () => {
          const event = take();
          if (event) this.changed();
          return event;
        },
        setCopyState: (state: number) => {
          const copying = end.isCopying();
          setState(state);
          if (!copying && end.isCopying() && status(end, peer) === 'blocked') {
            entry.history.push(`${guestHeld() ? 'Guest' : 'Host'} ${read ? 'read' : 'write'} blocked`);
          }
          this.changed();
        },
        setPendingEvent: (event: () => runtime.WaitableEvent) => {
          // A waitable set can take the event directly. Observe its lazy
          // result only when jco materializes it, including cancellations.
          // HostCopies observes host completions at the JS boundary.
          publish(guestHeld() ? () => {
            const result = event();
            const outcome = copyResults[result.payload1 & 15];
            const count = kind === 'stream' ? result.payload1 >>> 4 : Number(outcome === 'completed');
            entry.history.push(copyDescription('Guest', read, count, outcome));
            this.changed();
            return result;
          } : event);
          this.changed();
        },
      });
    }
    this.changed();
  }

  // WIT gives us the full type when a pair crosses the boundary.
  typed(label: string, type: string) {
    const entry = this.entries.get(label);
    if (entry?.type === type) return;
    // Host values get their label before jco lowers them. Until then both
    // ends are outside the guest and there is no pending jco copy.
    if (entry) entry.type = type;
    else this.entries.set(label, {
      label, type, creator: 'host', dropped: {}, lastReader: 'out', history: ['Pair created by host'],
    });
    this.changed();
  }

  hostDone(label: string, read: boolean, count: number, result: CopyResult, value?: string) {
    const description = read && count === 0 && result === 'completed'
      ? 'Host checked readiness (data available)' : copyDescription('Host', read, count, result);
    this.entries.get(label)?.history.push(value === undefined ? description : { description, value });
    this.changed();
  }

  moveReader(label: string, to: Place) {
    if (this.disposed) return;
    this.session.moveReader(label, to);
    const entry = this.entries.get(label);
    if (entry) handoff(entry, to);
    this.changed();
  }

  drop(label: string, end: EndKind) {
    const entry = this.entries.get(label);
    if (!entry?.pair || entry.dropped[end]) return;
    const place = this.session.dropEnd(label, end);
    if (place === 'guest' && end === 'readable' && entry.creator === 'host' && 'hostWrite' in entry.pair.writeEnd()) {
      this.futureReaderDrops.set(label, this.session.guestProgress());
    }
    entry.dropped[end] = place;
    entry.history.push(`${place === 'guest' ? 'Guest' : 'Host'} dropped ${end === 'readable' ? 'reader' : 'writer'}`);
    if (entry.dropped.readable && entry.dropped.writable) entry.pair = undefined;
    this.changed();
    return place;
  }

  dismissEnded() {
    for (const [label, entry] of this.entries) {
      if (entry.dropped.readable && entry.dropped.writable) this.entries.delete(label);
    }
    this.changed();
  }

  dispose() {
    this.disposed = true;
    this.entries.clear();
  }

  // Many state changes happen synchronously inside a single guest turn.
  private changed() {
    if (this.scheduled || this.disposed) return;
    this.scheduled = true;
    queueMicrotask(() => {
      this.scheduled = false;
      if (!this.disposed) this.dispatchEvent(new Event('change'));
    });
  }
}
