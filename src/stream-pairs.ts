import type * as runtime from '@bytecodealliance/jco-cm-runtime/runtime';
import type { EndKind, EndPair, Place, Session } from './obj/interfaces/local-bindgen-abi';

type Pair = runtime.InternalStream | runtime.InternalFuture;
type End = ReturnType<Pair['readEnd'] | Pair['writeEnd']>;

export interface PairEnd {
  holder: 'guest' | 'host';
  status: 'idle' | 'blocked' | 'pending' | 'ready' | 'done' | 'cancelled' | 'dropped';
}

interface Entry {
  label: string;
  type: string;
  creator: 'guest' | 'host';
  pair?: Pair;
  // Γ removes each dropped end. Keep only its last holder for the history.
  dropped: EndPair;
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
      const { label, type, creator, pair, dropped } = entry;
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
      return { label, type, creator, readable: describe('readable'), writable: describe('writable'), ended: !ends };
    });
  }

  track(label: string, kind: 'stream' | 'future', pair: Pair) {
    const entry = this.entries.get(label);
    if (entry) {
      entry.pair = pair;
    } else {
      const payload = pair.readEnd().getElemMeta().payloadTypeName;
      const type = payload && /^(?:[usf]\d+|bool|char|string)$/i.test(payload) ? `${kind}<${payload.toLowerCase()}>` : kind;
      this.entries.set(label, { label, type, creator: 'guest', pair, dropped: {} });
    }
    for (const end of [pair.readEnd(), pair.writeEnd()]) {
      const setState = end.setCopyState.bind(end);
      const publish = end.setPendingEvent.bind(end);
      const take = end.getPendingEvent.bind(end);
      Object.assign(end, {
        getPendingEvent: () => {
          const event = take();
          if (event) this.changed();
          return event;
        },
        setCopyState: (state: number) => { setState(state); this.changed(); },
        setPendingEvent: (event: () => runtime.WaitableEvent) => { publish(event); this.changed(); },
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
    else this.entries.set(label, { label, type, creator: 'host', dropped: {} });
    this.changed();
  }

  moveReader(label: string, to: Place) {
    if (this.disposed) return;
    this.session.moveReader(label, to);
    this.changed();
  }

  drop(label: string, end: EndKind) {
    const entry = this.entries.get(label);
    if (!entry?.pair || entry.dropped[end]) return;
    const place = this.session.dropEnd(label, end);
    entry.dropped[end] = place;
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
