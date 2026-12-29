import type * as runtime from '@bytecodealliance/jco-cm-runtime/runtime';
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

// Observe jco's actual host operations. A yielded array may be split across
// several guest buffers, and a Promise may settle long before the first read.
// Never advance an iterator, await an unused future or consume a ready event.
export class HostCopies {
  private readonly lists = new Map<string, WIT.Type>();
  private readonly pending = new Map<string, unknown[]>();
  private readonly readCompletions = new WeakMap<object, () => void>();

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
      if (owned.length) {
        for (const [resource, obj] of owned) {
          if (!registry.idOf(obj)) registry.hold(resource, obj, label);
        }
      }
      if (owned.length || this.abi.mocks.get(label, 'writable')) this.pending.set(label, values.slice());
      session.hostWrite(label, formatValue(registry, list, values));
    });
  }

  private done(label: string, count: number, result: CopyResult, values?: ArrayLike<unknown>) {
    if (!this.abi.active) return;
    this.abi.work(() => {
      const { registry, session } = this.abi;
      const list = this.list(label);
      const mock = this.abi.mocks.get(label, values ? 'readable' : 'writable');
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
    const close = (end: 'readable' | 'writable') => {
      if (pairs.drop(label, end) === 'out') {
        mocks.release(label, end);
        if (this.abi.active) session.hostEndDrop(label, end);
      }
    };
    const clear = reader.clearHostHeld.bind(reader);
    const dropReader = reader.drop.bind(reader);
    const dropWriter = writer.drop.bind(writer);
    // jco can complete a blocked write inside reader.drop(). When both
    // ends are mocked, record the action before the result it triggers so
    // replay can issue the drop before it waits for the write.
    let droppingReader = false;
    let deferred: (() => void) | undefined;
    const writeDone = (count: number, result: CopyResult) => {
      if (droppingReader) deferred = () => this.done(label, count, result);
      else this.done(label, count, result);
    };
    Object.assign(reader, {
      clearHostHeld() {
        clear();
        mocks.release(label, 'readable');
        pairs.moveReader(label, 'guest');
      },
      drop(options?: { allowPendingEvent?: boolean }) {
        droppingReader = mock && !!mocks.get(label, 'readable');
        try {
          dropReader(options);
        } finally {
          droppingReader = false;
        }
        close('readable');
        deferred?.();
        deferred = undefined;
        if (injected && !mock) close('writable');
      },
    });
    Object.assign(writer, {
      drop(options?: { allowPendingEvent?: boolean }) {
        dropWriter(options);
        close('writable');
      },
    });
    return { close: () => close('writable'), writeDone };
  }

  stream(label: string, pair: runtime.InternalStream, injected: boolean) {
    const { close, writeDone } = this.track(label, 'stream', pair, injected);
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
    if (!injected) return;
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
          // A blocked host write owns its event. Taking it releases the
          // shared buffer before another guest read or drop can reuse it.
          if (writer.isCopying() && this.abi.mocks.get(label, 'writable')) writer.getPendingEvent();
          writeDone(args.buffer.processed, copyResults[code]);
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
    const { writeDone } = this.track(label, 'future', pair, injected);
    const reader = pair.readEnd();
    const read = reader.hostRead.bind(reader);
    const take = reader.getPendingEvent.bind(reader);
    const cancelled = Symbol('cancelled future read');
    Object.assign(reader, {
      getPendingEvent: () => {
        const event = take();
        // jco's hostRead unconditionally lifts one value after taking the
        // event. A cancelled mock read has no value in its buffer.
        if (event && copyResults[event.payload1] === 'cancelled' && this.abi.mocks.get(label, 'readable')) {
          throw cancelled;
        }
        return event;
      },
      hostRead: (options: runtime.FutureHostReadOptions) => {
        if (this.abi.active) this.abi.session.hostRead(label, 1);
        return read(options).then(box => {
          this.done(label, 1, 'completed', [box.value]);
          return box;
        }, error => {
          if (error !== cancelled) throw error;
          this.done(label, 0, 'cancelled', []);
        });
      },
    });
    if (!injected) return;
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
          else writeDone(args.buffer.processed, copyResults[code]);
        },
      }),
    });
  }
}
