import type * as runtime from '@bytecodealliance/jco-cm-runtime/runtime';
import { asyncBlockedCode } from '@bytecodealliance/jco-cm-runtime/intrinsics/async-task';
import { initializeAsyncEventCodes } from '@bytecodealliance/jco-cm-runtime/intrinsics/core';
import type { AbiStore } from './abi-instrument';
import type { CopyResult } from './obj/interfaces/local-bindgen-abi';
import { ownedHandles } from './resources';
import { copyResults } from './stream-pairs';
import { formatValue } from './wave';
import * as WIT from './wit';

// A top-level future needs an identity even when a native async host
// function has already assimilated its result. Unbox only at jco lowering.
export class FutureResult {
  constructor(readonly value: unknown) {}
}

const events = initializeAsyncEventCodes();

type NativeEnd = runtime.StreamReadableEnd | runtime.StreamWritableEnd |
  runtime.FutureReadableEnd | runtime.FutureWritableEnd;

// Observe jco's actual host operations. A yielded array may be split across
// several guest buffers, and a Promise may settle long before the first read.
// Mock copies consume only their own host event. JavaScript hosts own theirs.
export class HostCopies {
  buffers?: runtime.BufferManager;
  private readonly lists = new Map<string, WIT.Type>();
  private readonly pending = new Map<string, unknown[]>();
  private readonly blocked = new WeakMap<NativeEnd, () => boolean>();
  private readonly readCompletions = new WeakMap<object, () => void>();

  collect(end: NativeEnd) {
    return this.blocked.get(end)?.() ?? false;
  }

  afterRead(reader: unknown) {
    if (!(reader instanceof Object)) return;
    const finish = this.readCompletions.get(reader);
    if (finish) {
      this.readCompletions.delete(reader);
      finish();
    }
  }

  // Flat lifts bypass jco's markHostHeld. Track both lift paths here.
  lifted(label: string) {
    this.abi.pairs.moveReader(label, 'out');
  }

  constructor(private readonly abi: AbiStore) {}

  payload(label: string, type: WIT.StreamClass | WIT.FutureClass) {
    if (!this.lists.has(label)) this.lists.set(label, WIT.Vec(type._ty));
    this.abi.pairs.typed(label, type.name);
  }

  private list(label: string) {
    const list = this.lists.get(label);
    if (!list) throw new Error(`Missing WIT payload type for ${label}`);
    return list;
  }

  private write(label: string, values: unknown[]) {
    if (!this.abi.active) return;
    this.abi.work(() => {
      const { registry, session } = this.abi;
      const list = this.list(label);
      // Name offered resources now. Only the prefix reported by HostDone
      // changes owner, since a reader may take fewer items than offered.
      const owned = ownedHandles(list, values);
      for (const [type, obj] of owned) {
        if (type instanceof WIT.ResourceClass && !registry.idOf(obj)) registry.hold(type, obj, label);
      }
      const items = formatValue(registry, list, values);
      if (owned.length || this.abi.mocks.get(label, 'writable')) this.pending.set(label, values.slice());
      session.hostWrite(label, items);
    });
  }

  private done(label: string, count: number, result: CopyResult, values?: ArrayLike<unknown>) {
    if (!this.abi.active) return;
    const { mocks } = this.abi;
    const mock = mocks.get(label, values ? 'readable' : 'writable');
    const collect = () => this.abi.work(() => {
      const { registry, session } = this.abi;
      const list = this.list(label);
      const offered = this.pending.get(label);
      const transferred = values ?? offered?.slice(0, count);
      if (values) {
        registry.returned(ownedHandles(list, values), label);
      } else if (transferred) {
        registry.acquired(ownedHandles(list, transferred), label);
        this.pending.delete(label);
      }
      const labels = mock && values ? this.abi.mockLabels() : registry;
      const items = values && formatValue(labels, list, values);
      session.hostDone(label, count, items, result);
      let preview: string | undefined;
      if (mock && transferred && count) {
        preview = mock.type.kind === 'future' ? formatValue(registry, mock.type._ty, transferred[0])
          : items ?? formatValue(registry, list, transferred);
      }
      this.abi.pairs.hostDone(label, values !== undefined, count, result, preview);
      mock?.completed(values ? { count, result, items: Array.from(values) } : { count, result }, preview);
    });
    if (!mock || !mocks.deferCompletion?.(mock, collect)) collect();
  }

  // Use jco's native copies for both the mock editor and replay. The
  // public JS helpers also consume the event, but only after an await.
  mockCopy(label: string, end: NativeEnd, request: number | unknown[]) {
    const reading = typeof request === 'number';
    if (reading) this.abi.session.hostRead(label, request);
    else this.write(label, request);
    const args = { componentIdx: -1, isAsync: true, data: reading ? [] : request };
    const stream = 'copy' in end;
    let buffer: runtime.ManagedBuffer;
    let cleanup: (() => void) | undefined;
    let eventCode: number;
    const complete = (packed: number) => {
      const result = copyResults[packed & 15];
      const count = stream ? packed >>> 4 : Number(result === 'completed');
      if (!result || count !== buffer.processed) throw new Error('Invalid host copy result');
      const values = reading ? (count ? buffer.readBytes?.(count) ?? buffer.read(count) : []) : undefined;
      this.done(label, count, result, values);
    };
    try {
      if (stream) {
        const { buffers } = this;
        if (!buffers) throw new Error('Missing jco buffer manager');
        eventCode = reading ? events.STREAM_READ : events.STREAM_WRITE;
        const count = reading ? request : request.length;
        const created = buffers.createBuffer({
          ...args, count, isReadable: !reading, isWritable: reading, elemMeta: end.getElemMeta(),
        });
        buffer = created.buffer;
        cleanup = () => buffers.deleteBuffer(-1, created.id);
        // A zero-length read waits for readiness without rejecting a valid write.
        const rejectLength = reading && !count ? 2 ** 28 - 1 : undefined;
        const result = end.copy({ ...args, count, buffer, eventCode, rejectLength });
        if (typeof result !== 'number') throw new Error('Unexpected asynchronous stream copy');
        if (result !== asyncBlockedCode) return complete(result);
      } else {
        eventCode = reading ? events.FUTURE_READ : events.FUTURE_WRITE;
        buffer = ('guestRead' in end ? end.guestRead(args) : end.guestWrite(args)).buffer;
        if (!end.hasPendingEvent()) {
          const { CopyState } = end.constructor as runtime.FutureEndConstructor;
          end.setCopyState(CopyState.ASYNC_COPYING);
        }
      }
      const finish = () => {
        if (this.blocked.get(end) !== finish || !end.hasPendingEvent()) return false;
        this.blocked.delete(end);
        try {
          const event = end.getPendingEvent();
          if (!event || event.code !== eventCode || event.payload0 !== end.waitableIdx()) {
            throw new Error('Invalid host copy event');
          }
          complete(event.payload1);
          return true;
        } catch (err) {
          this.abi.mocks.get(label, reading ? 'readable' : 'writable')?.failed(err);
          return false;
        } finally { cleanup?.(); }
      };
      this.blocked.set(end, finish);
      if (!stream) finish();
    } finally {
      if (!this.blocked.has(end)) cleanup?.();
    }
  }

  // A lifted reader can be returned to the guest. Only its current owner
  // may drop it. For injected values jco also closes the source when the
  // guest drops its reader without pulling another chunk.
  private track(label: string, kind: 'stream' | 'future', pair: runtime.InternalStream | runtime.InternalFuture, injected: boolean) {
    const { pairs, session, mocks } = this.abi;
    pairs.track(label, kind, pair);
    const reader = pair.readEnd();
    const writer = pair.writeEnd();
    const mock = mocks.bind(label, writer);
    if (mock) {
      // jco normally pulls a JS source on the guest's first read. A mock
      // uses the native pair directly so the writer can also go first.
      const ignore = () => {};
      Object.assign(reader, {
        setHostInjectFn: ignore, setHostDropFn: ignore, setHostSource: ignore, setHostCancelFn: ignore,
      });
      Object.assign(writer, { setSourceRebufferFn: ignore });
    }
    const close = (end: 'readable' | 'writable') => this.abi.work(() => {
      if (pairs.drop(label, end) === 'out') {
        mocks.release(label, end);
        if (this.abi.active) session.hostEndDrop(label, end);
      }
    });
    const clear = reader.clearHostHeld.bind(reader);
    const dropReader = reader.drop.bind(reader);
    const dropWriter = writer.drop.bind(writer);
    // The writer can close in the same guest turn as its last transfer.
    // At this boundary jco has published the final count and disposition.
    const finishRead = () => this.collect(reader);
    const finishWrite = () => this.collect(writer);
    for (const end of [reader, writer]) {
      const publish = end.setPendingEvent.bind(end);
      Object.assign(end, {
        setPendingEvent: (event: () => runtime.WaitableEvent) => {
          publish(event);
          const finish = this.blocked.get(end);
          if (finish) {
            if (end === writer) this.readCompletions.set(reader, finish);
            queueMicrotask(finish);
          }
        },
      });
    }
    Object.assign(reader, {
      clearHostHeld() {
        clear();
        mocks.release(label, 'readable');
        pairs.moveReader(label, 'guest');
      },
      drop(options?: { allowPendingEvent?: boolean }) {
        // When the host owns both ends, record the drop before the
        // completion it caused so replay can unblock the same writer.
        dropReader(options);
        close('readable');
        finishWrite();
        if (injected && !mock) close('writable');
      },
    });
    Object.assign(writer, {
      drop(options?: { allowPendingEvent?: boolean }) {
        dropWriter(options);
        close('writable');
        finishRead();
      },
    });
    return { close: () => close('writable'), mock };
  }

  stream(label: string, pair: runtime.InternalStream, injected: boolean) {
    const { close, mock } = this.track(label, 'stream', pair, injected);
    const reader = pair.readEnd();
    const read = reader.read.bind(reader);
    const take = reader.getPendingEvent.bind(reader);
    // jco queues concurrent JS reads on one end. A second event can be
    // taken before the first read's promise callback runs.
    const results: CopyResult[] = [];
    let reading = 0;
    Object.assign(reader, {
      getPendingEvent: () => {
        const event = take();
        if (event && reading) results.push(copyResults[event.payload1 & 15]);
        return event;
      },
      read: (options?: number | runtime.StreamReadOptions) => {
        const capacity = typeof options === 'number' ? options : options?.count ?? 1;
        if (this.abi.active) this.abi.session.hostRead(label, capacity);
        reading++;
        return read(options).then(chunk => {
          reading--;
          const many = reader.getElemMeta().typedArray || capacity !== 1;
          const values = chunk.done ? [] : many ? chunk.value as ArrayLike<unknown> : [chunk.value];
          this.done(label, values.length, results.shift() ?? (chunk.done ? 'dropped' : 'completed'), values);
          return chunk;
        }, err => { reading--; throw err; });
      },
    });
    if (!injected || mock) return;
    const writer = pair.writeEnd();
    const write = writer.writeMany.bind(writer);
    const transfer = writer._transfer.bind(writer);
    Object.assign(writer, {
      writeMany: (values: unknown[], options?: { dropAfterCopy?: boolean }) => {
        this.write(label, values);
        // With the reader already closed, jco consumes the drop notification
        // and enters DONE synchronously, bypassing _transfer entirely.
        const closed = writer.isPeerDropped();
        const written = write(values, options);
        if (closed && writer.isDoneState()) this.done(label, 0, 'dropped');
        return written;
      },
      // A write promise can resolve while the copy is still blocked. Record
      // when jco publishes the copy, before the guest can observe readiness.
      _transfer: (args: runtime.StreamInnerCopyOptions) => {
        const complete = (code: number) => {
          this.done(label, args.buffer.processed, copyResults[code]);
          if (args.dropAfterCopy) close();
        };
        transfer({
          ...args,
          onCopyFn: (release, code = 0) => {
            args.onCopyFn(release, code);
            // A blocked writer wakes inside the matching read. A host read
            // already has a HostRead line, but a guest Read is recorded by
            // its after hook. Publish HostDone just after that observation.
            if (reading) complete(code);
            else this.readCompletions.set(reader, () => complete(code));
          },
          onCopyDoneFn: (code, rejected) => {
            args.onCopyDoneFn(code, rejected);
            complete(code);
          },
        });
      },
    });
  }

  future(label: string, pair: runtime.InternalFuture, injected: boolean) {
    const { mock } = this.track(label, 'future', pair, injected);
    const reader = pair.readEnd();
    const read = reader.hostRead.bind(reader);
    Object.assign(reader, {
      hostRead: (options: runtime.FutureHostReadOptions) => {
        if (this.abi.active) this.abi.session.hostRead(label, 1);
        return read(options).then(box => {
          this.done(label, 1, 'completed', [box.value]);
          return box;
        });
      },
    });
    if (!injected || mock) return;
    const writer = pair.writeEnd();
    const write = writer.hostWrite.bind(writer);
    const transfer = writer._write.bind(writer);
    let writeCancelled = false;
    Object.assign(writer, {
      hostWrite: (args: runtime.FutureHostWriteOptions) => {
        this.write(label, [args.value]);
        return write(args).then(delivered => {
          // jco must take the cancellation before replay can close the
          // reader. Otherwise its drop notification loses the event slot.
          if (writeCancelled) {
            writeCancelled = false;
            this.done(label, 0, 'cancelled');
          }
          return delivered;
        });
      },
      _write: (args: runtime.FutureCopyOptions) => transfer({
        ...args,
        onCopyDoneFn: code => {
          args.onCopyDoneFn(code);
          if (copyResults[code] === 'cancelled') writeCancelled = true;
          else this.done(label, args.buffer.processed, copyResults[code]);
        },
      }),
    });
  }
}
