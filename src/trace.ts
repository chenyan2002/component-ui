import type { AnswerLine, CallLine, ScriptLine } from './answers';

// proxy-component's traces (`crates/trace`): JSON Lines of `FuncCall`, as serde writes an
// externally tagged enum, e.g. `{"ImportRet":{"method":"m","ret":"7"}}`. Values are WAVE, with
// handles as labels, as answers files write them. A trace is an answers file without comments,
// holes or defaults: `--answers` reads it into the same lines, which the same `Script` replays,
// and `--trace` writes the lines of a run as one.
//
// - `> f(args) = result` is `ExportArgs` and, once it returned, `ExportRet`; `ret` is null for
//   `()`. A call that trapped, or hadn't returned, has no `ExportRet`, so it isn't checked.
// - `> drop #x-1` is `ExportDrop`; the guest's `drop #y-3` is `ImportDrop`.
// - `import(args) = value` is `ImportArgs` and `ImportRet`; `ret` is null for a call that returns
//   nothing. An import that trapped the guest has no `ImportRet`, as `wasi:cli/exit` has none.
// - The UI's direct calls on the host don't cross into the guest and aren't written: a replay
//   makes a mock in place of what they made, under its label.
type FuncReturn = {
  method: string | null;
  ret: string | null;
  time?: number | null;
};

export type FuncCall =
  | { ExportArgs: { method: string; args: string[] } }
  | { ExportRet: FuncReturn }
  | { ImportArgs: { method: string | null; args: string[] } }
  | { ImportRet: FuncReturn }
  | { ExportDrop: { handle: string } }
  | { ImportDrop: { handle: string } };

// Whether a file is a trace: its first line that isn't blank is JSON.
export function isTrace(text: string): boolean {
  return /^\s*\{/.test(text.split(/\r?\n/).find((line) => line.trim() !== '') ?? '');
}

function isStrings(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

// Whether the body of each entry has the fields of its kind: a string, or null if optional.
const text = (body: Record<string, unknown>, key: string, optional = false) =>
  typeof body[key] === 'string' || (optional && body[key] == null);
const isReturn = (body: Record<string, unknown>) =>
  text(body, 'method', true) && text(body, 'ret', true)
  && (body.time == null || (typeof body.time === 'number' && Number.isInteger(body.time) && body.time >= 0));
const VALID: Record<string, (body: Record<string, unknown>) => boolean> = {
  ExportArgs: (body) => text(body, 'method') && isStrings(body.args),
  ExportRet: isReturn,
  ImportArgs: (body) => text(body, 'method', true) && isStrings(body.args),
  ImportRet: isReturn,
  ExportDrop: (body) => text(body, 'handle'),
  ImportDrop: (body) => text(body, 'handle'),
};

// The entry of a line, checked against the schema.
function parseEntry(line: string, fail: (message: string) => Error): FuncCall {
  let entry: any;
  try {
    entry = JSON.parse(line);
  } catch (err) {
    throw fail(`invalid JSON: ${(err as Error).message}`);
  }
  const tag = entry && typeof entry === 'object' ? Object.keys(entry) : [];
  if (tag.length !== 1 || !Object.prototype.hasOwnProperty.call(VALID, tag[0])) {
    throw fail(`expected one of ${Object.keys(VALID).join(', ')}`);
  }
  const body = entry[tag[0]];
  if (body === null || typeof body !== 'object' || Array.isArray(body) || !VALID[tag[0]](body)) {
    throw fail(`invalid ${tag[0]}`);
  }
  return entry as FuncCall;
}

// The label of a handle value, e.g. `y-3` of `#y-3`.
function labelOf(handle: string, fail: (message: string) => Error): string {
  const label = /^#([a-zA-Z0-9-]+)$/.exec(handle);
  if (!label) {
    throw fail(`expected a handle, e.g. #y-3, got ${handle}`);
  }
  return label[1];
}

// Reads a trace into the lines of an answers file, numbered by the trace's lines, e.g.
// `run.jsonl:3`. Lines that aren't JSON, e.g. output, are skipped, as proxy-component does.
export function parseTrace(text: string, file: string): ScriptLine[] {
  const lines: ScriptLine[] = [];
  // The call whose `ExportRet` is still to come, and the import whose `ImportRet` is.
  let call: CallLine | undefined;
  let method: string | undefined;
  let answer: AnswerLine | undefined;
  text.split(/\r?\n/).forEach((line, i) => {
    const source = `${file}:${i + 1}`;
    if (!line.trim().startsWith('{')) {
      return;
    }
    const fail = (message: string) => new Error(`${source}: ${message}, in ${line.trim()}`);
    const entry = parseEntry(line, fail);
    // An import the next entry doesn't return from trapped the guest.
    if (!('ImportRet' in entry)) {
      answer = undefined;
    }
    if ('ExportArgs' in entry) {
      const { method: m, args } = entry.ExportArgs;
      call = { kind: 'call', source, comments: [], call: `${m}(${args.join(', ')})` };
      method = m;
      lines.push(call);
    } else if ('ExportRet' in entry) {
      const { method: m, ret, time } = entry.ExportRet;
      if (!call || (m != null && m !== method)) {
        throw fail(call ? `the return of ${m}, but the call is to ${method}` : 'a return without a call');
      }
      call.result = ret ?? '()';
      if (time != null) {
        call.durationNs = time;
      }
      call = undefined;
    } else if ('ExportDrop' in entry) {
      call = undefined;
      lines.push({ kind: 'call', source, comments: [], call: `drop #${labelOf(entry.ExportDrop.handle, fail)}` });
    } else if ('ImportArgs' in entry) {
      const { method: m, args } = entry.ImportArgs;
      if (m == null) {
        throw fail('the trace doesn\'t name the import');
      }
      // A trap until its `ImportRet` says otherwise.
      answer = { kind: 'answer', source, comments: [], callee: m, args: args.join(', '), hole: false, none: false };
      lines.push(answer);
    } else if ('ImportRet' in entry) {
      const { method: m, ret, time } = entry.ImportRet;
      if (!answer || (m != null && m !== answer.callee)) {
        throw fail(answer ? `the return of ${m}, but the call is to ${answer.callee}` : 'a return without a call');
      }
      if (ret == null) {
        answer.none = true;
      } else {
        answer.value = ret;
      }
      if (time != null) {
        answer.durationNs = time;
      }
      answer = undefined;
    } else {
      lines.push({ kind: 'drop', source, comments: [], label: labelOf(entry.ImportDrop.handle, fail) });
    }
  });
  return lines;
}

export function traceText(entries: FuncCall[]): string {
  return entries.map((entry) => `${JSON.stringify(entry)}\n`).join('');
}
