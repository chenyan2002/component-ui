import type { Answer } from './answering';
import { CallRecord } from './call-record';
import { wasmFrames } from './frames';
import { errorText, ImportLog, ImportPrompt, LogEntry } from './log';
import { Instance } from './resources';

// The log of what a component instance did: the calls made to it, the imports it called during
// them, and its output, in order. The UI's console shows it, and the CLI prints it and writes it
// as an answers file.

type Status = 'pending' | 'ok' | 'error';

interface Entry {
  // The order of entries, and of the instances created, in the log.
  seq: number;
}

// How a call or an import ended, other than by returning.
interface Ending {
  status: Status;
  // The result in WAVE, or the error's message, e.g. the `err` of a `result`.
  output?: string;
  // An error other than the `err` of a `result`, e.g. a trap, and the guest's frames of it.
  failed?: boolean;
  frames: string[];
}

// An import the guest called, under the call that made it, if any.
export interface ImportEntry extends Entry, Ending {
  kind: 'import';
  record: CallRecord;
  parent?: CallEntry;
  // A result shown apart from the call, e.g. the HTTP response of a WASI HTTP handler.
  detail?: string;
  // Something to know about the call, e.g. why the user's JavaScript wasn't called.
  note?: string;
  // Prompting for the result, until it is answered.
  prompt?: ImportPrompt;
  // How it was answered, if it was mocked: with a value, or by trapping the guest. `by` is the
  // answer if it wasn't the user's, e.g. `default`, or an answers file's line with its comments.
  answered?: { trapped: boolean; by?: Answer };
}

// A call the UI made, or something else it did, e.g. loading a file, which has no record.
export interface CallEntry extends Entry, Ending {
  kind: 'call';
  label: string;
  record?: CallRecord;
  // When it started, as the time of day, and how long it took, in milliseconds.
  time: string;
  elapsed?: number;
  imports: ImportEntry[];
}

// Text the component wrote to stdout or stderr, during the call `call` if it was running: each
// write by its place in the log, e.g. among the WASI calls that wrote it, and all of them.
export interface StreamEntry extends Entry {
  kind: 'stream';
  stream: 'stdout' | 'stderr';
  text: string;
  writes: Array<{ seq: number; text: string }>;
  call?: CallEntry;
}

export type LogItem = CallEntry | ImportEntry | StreamEntry;

// An instance created, e.g. a mock an answer returned, by its place in the log.
interface InstanceItem extends Entry {
  instance: Instance;
}

// The import that is a call of the UI's to the host itself, e.g. a mock's method, or a host
// resource's static: it shows only as the call, whose result it answers.
export function isOwnCall(call: CallEntry, entry: ImportEntry): boolean {
  return call.record?.kind === 'host' && entry.record.label === call.record.label;
}

// The value an answered import returned, as an answers file writes it; undefined unless it was
// answered and returned. Its new mocks show by the labels Γ bound them to, which a replay binds.
export function answeredValue(entry: ImportEntry): string | undefined {
  return entry.answered && !entry.answered.trapped && entry.status === 'ok' ? entry.output : undefined;
}

export class CallLog {
  public entries: LogItem[] = [];
  public instances: InstanceItem[] = [];
  // Where the current component instance's part of the log starts, e.g. after the UI
  // instantiated the component again; the earlier parts are of other instances.
  public since = 0;
  private seq = 0;

  // `changed` is called on each change: with `added` when an entry was added at the end.
  constructor(private readonly changed: (added: boolean) => void = () => {}) {}

  public clear() {
    this.entries = [];
    this.instances = [];
    this.since = this.seq;
    this.changed(false);
  }

  // Starts the part of a new component instance, e.g. after the UI instantiated the component again.
  public begin() {
    this.since = this.seq;
  }

  // The current component instance's part of the log.
  public current(): LogItem[] {
    return this.entries.filter((e) => e.seq >= this.since);
  }

  public recordedCalls(): Array<CallEntry & { record: CallRecord }> {
    return this.current().filter((entry): entry is CallEntry & { record: CallRecord } =>
      entry.kind === 'call' && entry.record !== undefined);
  }

  // The imports the current component instance called, in order, under calls or not.
  public imports(): ImportEntry[] {
    return this.current().flatMap((e) => (e.kind === 'call' ? e.imports : e.kind === 'import' ? [e] : []));
  }

  // The last call that hasn't returned, which the imports the guest calls belong to.
  public pending(): CallEntry | undefined {
    return [...this.entries].reverse().find((e): e is CallEntry => e.kind === 'call' && e.status === 'pending');
  }

  public logCall(record: CallRecord): LogEntry {
    return this.addCall(record.label, record);
  }

  // Logs something the UI did that isn't a call, e.g. failing to load a file.
  public logAction(text: string): LogEntry {
    return this.addCall(text);
  }

  private addCall(label: string, record?: CallRecord): LogEntry {
    const started = performance.now();
    const entry: CallEntry = {
      kind: 'call', seq: this.seq++, label, record, time: new Date().toLocaleTimeString(), status: 'pending', frames: [], imports: [],
    };
    this.entries = [...this.entries, entry];
    this.changed(true);
    return this.ending(entry, () => {
      entry.elapsed = Math.round(performance.now() - started);
    });
  }

  // Logs an import the guest called, under the pending call it happened in.
  public logImport(record: CallRecord): ImportLog {
    const parent = this.pending();
    const entry: ImportEntry = { kind: 'import', seq: this.seq++, record, parent, status: 'pending', frames: [] };
    if (parent) {
      parent.imports.push(entry);
    } else {
      this.entries = [...this.entries, entry];
    }
    this.changed(true);
    return {
      ...this.ending(entry, () => {
        entry.prompt = undefined;
      }),
      detail: (text) => {
        // It returned nothing; the detail shows what it did instead.
        Object.assign(entry, { status: 'ok', output: '', detail: text, prompt: undefined });
        this.changed(false);
      },
      note: (text) => {
        entry.note = text;
        this.changed(false);
      },
      prompt: (prompt) => {
        entry.prompt = prompt;
        this.changed(false);
      },
      answered: (trapped, by) => {
        entry.answered = { trapped, by };
      },
    };
  }

  private ending(entry: CallEntry | ImportEntry, finished: () => void): LogEntry {
    return {
      result: (text) => {
        Object.assign(entry, { status: 'ok', output: text });
        finished();
        this.changed(false);
      },
      // calls.ts formats the `err` a call returns, and passes other errors, e.g. traps, as they are.
      error: (err) => {
        Object.assign(entry, { status: 'error', output: errorText(err), failed: typeof err !== 'string', frames: wasmFrames(err) });
        finished();
        this.changed(false);
      },
    };
  }

  // Logs what the component wrote; consecutive writes to the same stream, in the same call, share
  // an entry. Whether they did.
  public print(stream: StreamEntry['stream'], text: string): boolean {
    const last = this.entries[this.entries.length - 1];
    const call = this.pending();
    if (last?.kind === 'stream' && last.stream === stream && last.call === call) {
      last.text += text;
      last.writes.push({ seq: this.seq++, text });
      this.changed(false);
      return true;
    }
    const seq = this.seq++;
    this.entries = [...this.entries, { kind: 'stream', seq, stream, text, call, writes: [{ seq, text }] }];
    this.changed(true);
    return false;
  }

  // Notes an instance the registry created, by its place in the log.
  public instance(instance: Instance) {
    this.instances.push({ seq: this.seq++, instance });
  }
}
