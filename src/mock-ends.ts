import type * as runtime from '@bytecodealliance/jco-cm-runtime/runtime';
import type { HostCopies } from './host-copies';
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
  run(native: Reader | Writer): void;
  resolve(result?: Completion): void;
  reject(reason: unknown): void;
}

// Serialize only the operations on this end. In particular a writer may be
// queued before jco has lowered the corresponding reader into the guest.
export class MockEnd {
  private readonly jobs: Job[] = [];
  private running = false;
  private closed = false;
  private finished = false;
  private native?: Reader | Writer;
  // Keep the latest displayed value visible alongside the open controls,
  // even if later guest events push it out of the compact history.
  lastValue?: string;

  constructor(readonly label: string, readonly type: Type, readonly end: EndKind, private readonly changed: () => void,
    private readonly copies: HostCopies) {}

  get bound() { return this.native !== undefined; }
  get pending() { return this.jobs.length; }
  get done() { return this.finished; }
  get closing() { return this.closed || !!this.jobs[this.jobs.length - 1]?.drop; }

  get cancellable() {
    const end = this.native;
    return this.running && !this.jobs[0].drop && !!end && end.isCopying() && !end.hasPendingEvent() &&
      end.getPendingBufferMeta().componentIdx === -1;
  }

  collect() {
    return !!this.native && this.copies.collect(this.native);
  }

  // Only interrupt a blocked copy. A ready result takes precedence.
  cancel() {
    const end = this.native;
    if (!end || !this.cancellable) return false;
    const { CopyState } = end.constructor as runtime.StreamEndConstructor | runtime.FutureEndConstructor;
    end.setCopyState(CopyState.CANCELLING_COPY);
    end.cancel();
    this.copies.collect(end);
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
    this.finished = completion.result === 'dropped' ||
      (this.type.kind === 'future' && completion.result === 'completed');
    this.finish()?.resolve(completion);
  }

  failed(reason: unknown) {
    this.finish()?.reject(reason);
  }

  stop() {
    this.closed = true;
    this.native = undefined;
    // A drop initiated here releases the end synchronously inside its job.
    if (this.running && this.jobs[0].drop) return;
    this.running = false;
    for (const job of this.jobs.splice(0)) job.reject(new Error(`${this.label} is closed`));
  }

  // Release the active slot at HostDone. Replay may start the next action
  // before the guest continues. Already queued UI jobs run after unwinding.
  private finish() {
    if (!this.running) return;
    const job = this.jobs.shift();
    this.running = false;
    if (this.jobs.length) queueMicrotask(() => this.start());
    this.changed();
    return job;
  }

  private start() {
    const job = this.jobs[0];
    if (this.running || !this.native || !job) return;
    this.running = true;
    try {
      if (!job.drop && this.finished) throw new Error(`${this.label} already finished`);
      job.run(this.native);
      if (job.drop) this.finish()?.resolve();
    } catch (err) {
      if (this.jobs[0] === job) this.failed(err);
      else throw err;
    }
  }

  private enqueue(run: Job['run'], drop: true): Promise<void>;
  private enqueue(run: Job['run']): Promise<Completion>;
  private enqueue(run: Job['run'], drop = false): Promise<void | Completion> {
    if (this.closing) return Promise.reject(new Error(`${this.label} is closed`));
    return new Promise((resolve, reject) => {
      this.jobs.push({ drop, run, resolve, reject });
      this.changed();
      this.start();
    });
  }

  write(value: unknown): Promise<Completion> {
    if (this.end !== 'writable') return Promise.reject(new Error(`${this.label} is not writable`));
    if (this.type.kind === 'stream' && !Array.isArray(value) && !(value instanceof Uint8Array)) {
      return Promise.reject(new Error('Expected a list of stream items'));
    }
    const items = this.type.kind === 'future' ? [value] : Array.from(value as ArrayLike<unknown>);
    return this.enqueue(native => this.copies.mockCopy(this.label, native, items));
  }

  read(capacity = 1): Promise<Completion> {
    if (this.end !== 'readable') return Promise.reject(new Error(`${this.label} is not readable`));
    if (!Number.isInteger(capacity) || capacity < 0 || capacity > maxStreamLength ||
        (this.type.kind === 'future' && capacity !== 1)) {
      return Promise.reject(new Error(`Invalid read capacity for ${this.label}`));
    }
    return this.enqueue(native => this.copies.mockCopy(this.label, native, capacity));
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
    return this.enqueue(native => {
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
  // During replay a ready copy can wait for the host to collect it.
  deferCompletion?: (end: MockEnd, collect: () => void) => boolean;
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
    this.writable.set(label, new MockEnd(label, type, 'writable', this.changed, this.abi.copies));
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
    const end = new MockEnd(label, type, 'readable', this.changed, this.abi.copies);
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
