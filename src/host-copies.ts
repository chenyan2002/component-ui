import type * as runtime from '@bytecodealliance/jco-cm-runtime/runtime';
import type { AbiStore } from './abi-instrument';
import type { CopyResult } from './obj/interfaces/local-bindgen-abi';
import { ownedHandles } from './resources';
import { formatValue } from './wave';
import * as WIT from './wit';

// A top-level future needs an identity even when a native async host
// function has already assimilated its result. Unbox only at jco lowering.
export class FutureResult {
  constructor(readonly value: unknown) {}
}

// jco's CopyResult discriminants for both streams and futures.
const status: CopyResult[] = ['completed', 'dropped', 'cancelled'];

// Observe jco's actual host operations. A yielded array may be split across
// several guest buffers, and a Promise may settle long before the first read.
// Never advance an iterator, await an unused future or consume a ready event.
export class HostCopies {
  private readonly lists = new Map<string, WIT.Type>();
  private readonly pending = new Map<string, unknown[]>();

  // Flat lifts bypass jco's markHostHeld. Track both lift paths here.
  readonly held = new Set<string>();

  constructor(private readonly abi: AbiStore) {}

  payload(label: string, type: WIT.Type) {
    if (!this.lists.has(label)) this.lists.set(label, WIT.Vec(type));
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
        this.pending.set(label, values.slice());
      }
      session.hostWrite(label, formatValue(registry, list, values));
    });
  }

  private done(label: string, count: number, result: CopyResult, values?: ArrayLike<unknown>) {
    if (!this.abi.active) return;
    this.abi.work(() => {
      const { registry, session } = this.abi;
      const list = this.list(label);
      if (values) {
        registry.returned(ownedHandles(list, values), label);
      } else {
        const offered = this.pending.get(label);
        if (offered) {
          registry.acquired(ownedHandles(list, offered.slice(0, count)), label);
          this.pending.delete(label);
        }
      }
      session.hostDone(label, count, values && formatValue(registry, list, values), result);
    });
  }

  // A lifted reader can be returned to the guest. Only its current owner
  // may drop it. For injected values jco also closes the source when the
  // guest drops its reader without pulling another chunk.
  private drops(label: string, pair: runtime.InternalStream | runtime.InternalFuture, injected: boolean) {
    const reader = pair.readEnd();
    const writer = pair.writeEnd();
    const held = this.held;
    let closed = false;
    const close = () => {
      if (!closed && this.abi.active) this.abi.session.hostDrop(label);
      closed = true;
    };
    const clear = reader.clearHostHeld.bind(reader);
    const drop = reader.drop.bind(reader);
    Object.assign(reader, {
      clearHostHeld() { clear(); held.delete(label); },
      drop(options?: { allowPendingEvent?: boolean }) {
        drop(options);
        if (held.delete(label) || injected) close();
      },
    });
    if (injected) {
      const dropWriter = writer.drop.bind(writer);
      Object.assign(writer, { drop() { dropWriter(); close(); } });
    }
    return close;
  }

  stream(label: string, pair: runtime.InternalStream, injected: boolean) {
    const close = this.drops(label, pair, injected);
    const reader = pair.readEnd();
    const read = reader.read.bind(reader);
    const take = reader.getPendingEvent.bind(reader);
    // jco queues concurrent JS reads on one end. A second event can be
    // taken before the first read's promise callback runs.
    const results: CopyResult[] = [];
    Object.assign(reader, {
      getPendingEvent: () => {
        const event = take();
        if (event && this.held.has(label)) results.push(status[event.payload1 & 15]);
        return event;
      },
      read: (options?: number | runtime.StreamReadOptions) => {
        const capacity = typeof options === 'number' ? options : options?.count ?? 1;
        if (this.abi.active) this.abi.session.hostRead(label, capacity);
        return read(options).then(chunk => {
          const many = reader.getElemMeta().typedArray || capacity !== 1;
          const values = chunk.done ? [] : many ? chunk.value as ArrayLike<unknown> : [chunk.value];
          this.done(label, values.length, results.shift() ?? (chunk.done ? 'dropped' : 'completed'), values);
          return chunk;
        });
      },
    });
    if (!injected) return;
    const writer = pair.writeEnd();
    const write = writer.writeMany.bind(writer);
    const transfer = writer._transfer.bind(writer);
    Object.assign(writer, {
      writeMany: (values: unknown[], options?: { dropAfterCopy?: boolean }) => {
        this.write(label, values);
        return write(values, options);
      },
      // A write promise can resolve while the copy is still blocked. Record
      // when jco publishes the copy, before the guest can observe readiness.
      _transfer: (args: runtime.StreamInnerCopyOptions) => {
        const complete = (code: number) => {
          this.done(label, args.buffer.processed, status[code]);
          if (args.dropAfterCopy) close();
        };
        transfer({
          ...args,
          onCopyFn: (release, code = 0) => {
            args.onCopyFn(release, code);
            complete(code);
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
    this.drops(label, pair, injected);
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
    if (!injected) return;
    const writer = pair.writeEnd();
    const write = writer.hostWrite.bind(writer);
    const transfer = writer._write.bind(writer);
    Object.assign(writer, {
      hostWrite: (args: runtime.FutureHostWriteOptions) => {
        this.write(label, [args.value]);
        return write(args);
      },
      _write: (args: runtime.FutureCopyOptions) => transfer({
        ...args,
        onCopyDoneFn: code => {
          args.onCopyDoneFn(code);
          this.done(label, args.buffer.processed, status[code]);
        },
      }),
    });
  }
}
