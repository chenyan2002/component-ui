import type * as runtime from '@bytecodealliance/jco-cm-runtime/runtime';
import type { AbiStore } from './abi-instrument';
import type { CopyResult, EndKind } from './obj/interfaces/local-bindgen-abi';
import { ResultClass, TupleClass, type StreamClass, type FutureClass, type Type as WitType } from './wit';

type Type = StreamClass | FutureClass;
type Reader = runtime.StreamReadableEnd | runtime.FutureReadableEnd;
type Writer = runtime.StreamWritableEnd | runtime.FutureWritableEnd;
const maxStreamLength = 2 ** 28 - 1;

// Bindgen shares primitive and named types, but builds anonymous containers
// at each use site. Keep resource identity even when two handles look alike.
function sameType(a: WitType, b: WitType): boolean {
  if (a === b) return true;
  if (a.constructor !== b.constructor) return false;
  if ('_ty' in a && '_ty' in b) return sameType(a._ty as WitType, b._ty as WitType);
  if (a instanceof TupleClass && b instanceof TupleClass) {
    return a._components.length === b._components.length && a._components.every((t, i) => sameType(t, b._components[i]));
  }
  if (a instanceof ResultClass && b instanceof ResultClass) {
    return sameType(a._fields.ok, b._fields.ok) && sameType(a._fields.err, b._fields.err);
  }
  return false;
}

export interface Completion {
  result: CopyResult;
  count: number;
  items?: unknown[];
}

// Non-thenable so a promise answering an import can carry a future without
// awaiting its payload. Only jco's lowering code sees these placeholders.
export class MockFuture {
  constructor(readonly from?: MockEnd) {}
}
class MockStream {
  constructor(readonly from?: MockEnd) {}
  [Symbol.asyncIterator]() { return this; }
  next(): never { throw new Error('Mock streams are driven by their writer'); }
}

export function forwardedReader(value: unknown) {
  return value instanceof MockStream || value instanceof MockFuture ? value.from : undefined;
}

interface Job {
  drop: boolean;
  run(native: Reader | Writer): Promise<void>;
  reject(reason: Error): void;
}

// Serialize only the operations on this end. In particular a writer may be
// queued before jco has lowered the corresponding reader into the guest.
export class MockEnd {
  private readonly jobs: Job[] = [];
  private running = false;
  private closed = false;
  private finished = false;
  private complete?: (completion: Completion) => void;
  private native?: Reader | Writer;
  // Keep the latest displayed value visible alongside the open controls,
  // even if later guest events push it out of the compact history.
  lastValue?: string;

  constructor(readonly label: string, readonly type: Type, readonly end: EndKind, private readonly changed: () => void) {}

  get bound() { return this.native !== undefined; }
  get pending() { return this.jobs.length; }
  get done() { return this.finished; }
  get closing() { return this.closed || !!this.jobs[this.jobs.length - 1]?.drop; }

  get cancellable() {
    const end = this.native;
    return !!this.complete && !!end && end.isCopying() && !end.hasPendingEvent() &&
      end.getPendingBufferMeta().componentIdx === -1;
  }

  // Interrupt only the active host copy. A queued cancel would wait behind
  // the very operation it needs to unblock. Never take a ready result here.
  cancel() {
    const end = this.native;
    if (!end || !this.cancellable) return false;
    const { CopyState } = end.constructor as runtime.StreamEndConstructor | runtime.FutureEndConstructor;
    end.setCopyState(CopyState.CANCELLING_COPY);
    end.cancel();
    return true;
  }

  // Forward an idle reader without resolving a future or creating a relay.
  returnToGuest(handles: runtime.RepTable | undefined) {
    if (this.end !== 'readable' || !this.native || this.pending || this.finished) {
      throw new Error(`${this.label} reader is no longer available`);
    }
    const reader = this.native;
    const index = reader.waitableIdx();
    if (index == null || handles?.get(index) !== reader) throw new Error(`${this.label} belongs to another component instance`);
    reader.clearHostHeld();
    return index;
  }

  bind(native: Reader | Writer) {
    if (this.native || this.closed) throw new Error(`${this.label} already bound`);
    native.markHostHeld();
    this.native = native;
    // Finish installing the jco hooks before executing an early write.
    queueMicrotask(() => this.start());
  }

  completed(completion: Completion, preview?: string) {
    if (preview !== undefined) this.lastValue = preview;
    this.complete?.(completion);
  }

  stop() {
    this.closed = true;
    this.native = undefined;
    this.complete = undefined;
    // A drop initiated here releases the end synchronously inside its job.
    if (this.running && this.jobs[0]?.drop) return;
    for (const job of this.jobs.splice(0)) {
      job.reject(new Error(`${this.label} is closed`));
    }
  }

  private async start() {
    if (this.running) return;
    this.running = true;
    while (this.native && this.jobs.length) {
      await this.jobs[0].run(this.native);
    }
    this.running = false;
  }

  private enqueue<T>(run: (native: Reader | Writer) => Promise<T>, drop = false): Promise<T> {
    if (this.closing) {
      return Promise.reject(new Error(`${this.label} is closed`));
    }
    return new Promise<T>((resolve, reject) => {
      this.jobs.push({
        drop, reject,
        run: async native => {
          try {
            resolve(await run(native));
          } catch (error) {
            reject(error);
          } finally {
            this.jobs.shift();
            this.changed();
          }
        },
      });
      this.changed();
      void this.start();
    });
  }

  // A jco write promise can resolve as soon as it has installed a buffer.
  // Wait for the same completion the recorder sees, including partial copies.
  private async copy(start: () => Promise<unknown>): Promise<Completion> {
    if (this.finished) throw new Error(`${this.label} already finished`);
    const done = new Promise<Completion>(resolve => { this.complete = resolve; });
    try {
      const [completion] = await Promise.all([done, start()]);
      this.finished = completion.result === 'dropped' ||
        (this.type.kind === 'future' && completion.result === 'completed');
      return completion;
    } finally {
      this.complete = undefined;
    }
  }

  write(value: unknown): Promise<Completion> {
    if (this.end !== 'writable') return Promise.reject(new Error(`${this.label} is not writable`));
    if (this.type.kind === 'stream' && !Array.isArray(value) && !(value instanceof Uint8Array)) {
      return Promise.reject(new Error('Expected a list of stream items'));
    }
    const items = this.type.kind === 'future' ? [value] : Array.from(value as ArrayLike<unknown>);
    return this.enqueue(native => {
      const writer = native as Writer;
      return this.copy(() => 'hostWrite' in writer
        ? writer.hostWrite({ value: items[0] }) : writer.writeMany(items));
    });
  }

  read(capacity = 1): Promise<Completion> {
    if (this.end !== 'readable') return Promise.reject(new Error(`${this.label} is not readable`));
    if (!Number.isInteger(capacity) || capacity < 0 || capacity > maxStreamLength ||
        (this.type.kind === 'future' && capacity !== 1)) {
      return Promise.reject(new Error(`Invalid read capacity for ${this.label}`));
    }
    return this.enqueue(native => {
      const reader = native as Reader;
      // jco accepts a zero-length read only with rejectLength. Use the ABI
      // maximum so the readiness check never rejects a valid pending write.
      return this.copy(() => 'hostRead' in reader ? reader.hostRead({})
        : reader.read(capacity === 0 ? { count: 0, rejectLength: maxStreamLength } : capacity));
    });
  }

  async *drain(capacity = 4096) {
    if (this.type.kind !== 'stream') throw new Error('Only streams can be drained');
    if (capacity === 0) throw new Error('Drain requires a positive capacity');
    while (!this.finished) {
      const chunk = await this.read(capacity);
      yield chunk;
      if (chunk.result !== 'completed') break;
    }
  }

  drop(): Promise<void> {
    return this.enqueue(async native => {
      if ('hostDrop' in native) native.hostDrop();
      else {
        // A peer drop can also finish a future whose value was never requested.
        if ('hostWrite' in native && native.isPeerDropped() && native.hasPendingEvent()) native.getPendingEvent();
        native.drop();
      }
    }, true);
  }
}

export class MockEnds extends EventTarget {
  // Replay names new host pairs from the recorded WAVE value. Parsing an
  // invalid argument must not reserve its label in Γ.
  recordedLabels?: WeakMap<object, string>;
  private readonly unbound = new Map<string, object>();
  private readonly readable = new Map<string, MockEnd>();
  private readonly writable = new Map<string, MockEnd>();

  constructor(private readonly abi: AbiStore) { super(); }

  private readonly changed = () => this.dispatchEvent(new Event('change'));

  // Parsing can still fail in another field. Allocate a label and writer
  // only when the validated value is named for a call, return or write.
  placeholder(type: Type, from?: MockEnd) {
    return type.kind === 'future' ? new MockFuture(from) : new MockStream(from);
  }

  register(label: string, type: Type, value: object) {
    if (!(value instanceof MockStream || value instanceof MockFuture)) return;
    this.writable.set(label, new MockEnd(label, type, 'writable', this.changed));
    this.unbound.set(label, value);
    this.changed();
  }

  create(type: Type) {
    const value = this.placeholder(type);
    const name = this.abi.registry.asyncHandleId?.(type, value);
    if (!name) throw new Error('Cannot create a mock outside a running instance');
    return { value, writer: this.writable.get('#' + name)! };
  }

  choices(type: Type) {
    // Unbound labels are reserved for values already offered to jco.
    return [...this.readable.values()].filter(end => this.available(type, end)).map(end => end.label);
  }

  private available(type: Type, end: MockEnd) {
    return !end.pending && !end.done && sameType(type, end.type);
  }

  reader(type: Type, label: string) {
    const end = this.readable.get(label);
    if (end && this.available(type, end)) return this.placeholder(type, end);
    const writer = this.writable.get(label);
    if (writer && sameType(type, writer.type)) return this.unbound.get(label);
    if (this.recordedLabels && !end && !writer) {
      this.abi.registry.checkFree(label.slice(1));
      const value = this.placeholder(type);
      this.recordedLabels.set(value, label);
      return value;
    }
  }

  bind(label: string, writer: Writer) {
    const end = this.writable.get(label);
    if (!end) return false;
    this.unbound.delete(label);
    end.bind(writer);
    this.changed();
    return true;
  }

  get(label: string, kind: EndKind) { return this[kind].get(label); }

  accept(label: string, type: Type) {
    const reader = this.abi.pairs.reader(label);
    if (!reader || this.readable.has(label)) return;
    const end = new MockEnd(label, type, 'readable', this.changed);
    end.bind(reader);
    this.readable.set(label, end);
    this.changed();
  }

  release(label: string, kind: EndKind) {
    this[kind].get(label)?.stop();
    if (this[kind].delete(label)) this.changed();
  }

  dispose() {
    for (const ends of [this.readable, this.writable]) {
      for (const end of ends.values()) end.stop();
      ends.clear();
    }
    this.unbound.clear();
  }
}
