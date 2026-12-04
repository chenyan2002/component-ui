import * as WIT from './wit';
import { CallRecord } from './call-record';
import { Answer, AnswerContext, AnswerSource, defaultAnswer, DefaultsLevel, RESTART, TRAP } from './answering';
import { answeredValue, CallEntry, CallLog, ImportEntry } from './call-log';
import { errorText } from './log';
import type { FuncCall } from './trace';
import { canonicalWave, literalEnd } from './wave';

// The answers file: the calls of a run, and the answers to the mocked imports, in the order
// the guest calls them. `--save` writes it from a run, so that it reproduces the run:
//
//     //! component-ui call public/resource.wasm --defaults happy
//     //! imports implemented in JavaScript: none
//     > new exports/x(5) = #x-1
//     > exports.test-imports()
//     new imports/y(10) = #y-2
//     imports/y.get-a(#borrow-y-2) = 10
//     imports/y.set-a(#borrow-y-2, 20)
//     imports/y.get-a(#borrow-y-2) = 20
//     imports/y.add(#y-2, 10) = #y-3  // default
//     imports/y.get-a(#borrow-y-3) = ?  // expects s32
//
// - `> call = result` is a call the run makes, written as the console shows it, and its result:
//   WAVE of the type it returns, `()` if none, or `!trap` if it failed other than by returning an
//   `err`, with how in a comment. A replay checks the call's result against it, labels and all,
//   and stops where it differs. Without `= result`, e.g. for a call that hadn't returned, or
//   one written by hand, the result isn't checked. A drop, e.g. `> drop #x-1`, has none unless it
//   failed.
// - `import(args) = value` answers an import, with WAVE of the type it returns, or `!trap` to trap
//   the guest. It names the call with its arguments, as the console shows it, so that an answer
//   the guest doesn't need next stops the run rather than answer the wrong call, unless the
//   replay ignores the arguments (`--ignore-import-args`), and `--save` writes the guest's. A method's
//   first argument is the instance it is called on, e.g. `#borrow-y-1`. A constructor of a mocked
//   resource is answered with the label the new mock takes, e.g. `new imports/y(10) = #y-2`.
//   A call of an import that returns nothing has no `= …`, e.g. `imports/y.set-a(#borrow-y-2,
//   20)`: it needs no answer, but it is a line all the same, which the guest's call must match.
// - `drop #y-3` is the guest dropping its handle on a host object, e.g. once the answer above is
//   given and the guest is done with `#y-3`. A replay checks it too: the guest's drops are calls
//   of the host like any other, unless the replay ignores the arguments, which ignores drops.
// - `= ?` is an answer still to be given, which stops the run there.
// - A handle is a label, as proxy-component's Γ gives it. Where the host passes a new host
//   resource, a call's argument or an answer, a label no live instance has is a new mock under
//   that label, e.g. `= #y-2`. Where the guest returns a new resource of its
//   own, the call's result gives it its label, e.g. `= #x-1`. `--save` writes the labels the run
//   gave, which a replay reads, so that its labels are the run's.
// - A line means the same whoever answers the call in a replay: a mock, the user's JavaScript
//   (`--imports`) or the WASI shim. A mock gives the line's answer. The shim runs, but the guest
//   gets the line's answer in place of the shim's. The JavaScript answers itself. The new objects
//   the shim or the JavaScript return take the line's labels. Every call within the file is
//   checked, whoever answers it.
// - Lines starting with `//!` are written by `--save` for the reader, and written anew each time:
//   the header, and where instances came from that no other line shows. Other `//`
//   comments, and those after a call or answer, are kept, including `--save`'s note on the
//   happy path's answers, `// default`, until the user removes it.
//
// The file is followed strictly, and means what a trace of the run means: every call the run
// makes, every import the guest calls and every drop of its is a line, in order, and a run that
// differs from it stops at the first line that doesn't match. Past the last answer, the imports
// get the happy path (see `happyValue`).

interface LineBase {
  // Where it was written, e.g. `answers.txt:3`, for messages.
  source: string;
  // The comment lines and blank lines before it, and the comment after it, without the parts
  // `--save` writes anew.
  comments: string[];
  comment?: string;
}

interface TimedLine extends LineBase {
  // The duration from the original proxy-component recording, in nanoseconds.
  durationNs?: number;
}

export interface CallLine extends TimedLine {
  kind: 'call';
  call: string;
  // The result the call is to have, in WAVE or `!trap`, if the line gives it.
  result?: string;
}

export interface AnswerLine extends TimedLine {
  kind: 'answer';
  callee: string;
  // The arguments, as written.
  args: string;
  // The value in WAVE; undefined to trap, for a hole, or for a call that returns nothing.
  value?: string;
  hole: boolean;
  // A call of a function without a result, written without `= …`, which returned.
  none: boolean;
}

// The guest dropping its handle on a host object, e.g. `drop #y-3`; `> drop #x-1` is the UI's.
export interface DropLine extends LineBase {
  kind: 'drop';
  // The label, e.g. `y-3`.
  label: string;
}

export type ScriptLine = CallLine | AnswerLine | DropLine;

const HOLE = '?';
// The parts of comments that `--save` writes anew each time: the type a hole expects, why the
// user's JavaScript wasn't called, and how a call failed. Its `default` note stays until the
// user removes it.
const REWRITTEN = { answer: /^(expects |your JavaScript )/, call: /^! / };

// Splits off a `//` comment outside string and char literals, e.g. a URL in a string isn't one.
function splitComment(text: string): [string, string | undefined] {
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '"' || text[i] === "'") {
      i = literalEnd(text, i) - 1;
    } else if (text.startsWith('//', i)) {
      return [text.slice(0, i).trimEnd(), text.slice(i + 2).trim()];
    }
  }
  return [text.trimEnd(), undefined];
}

// A comment without the parts `--save` writes anew.
function ownComment(comment: string | undefined, kind: keyof typeof REWRITTEN): string | undefined {
  const own = comment?.split('; ').filter((part) => !REWRITTEN[kind].test(part)).join('; ');
  return own === '' ? undefined : own;
}

// Keep the recorded duration when JSON Lines are converted to editable answers.
function timedComment(durationNs: number | undefined): string | undefined {
  return durationNs === undefined ? undefined : `recorded duration: ${durationNs} ns`;
}

function readTimedComment(comment: string | undefined, kind: keyof typeof REWRITTEN) {
  const match = /^recorded duration: (\d+) ns(?:; |$)/.exec(comment ?? '');
  const durationNs = match ? Number(match[1]) : undefined;
  if (match && Number.isInteger(durationNs)) {
    return { durationNs, comment: ownComment(comment?.slice(match[0].length), kind) };
  }
  return { comment: ownComment(comment, kind) };
}

// The index just past the parenthesis that closes the one at `open`, skipping literals.
function closing(text: string, open: number): number {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    const c = text[i];
    if (c === '"' || c === "'") {
      i = literalEnd(text, i) - 1;
    } else if (c === '(') {
      depth++;
    } else if (c === ')' && --depth === 0) {
      return i + 1;
    }
  }
  throw new Error('Unclosed (');
}

// Parses one answer, e.g. `docs:adder/add@0.1.0.add(1, 2) = 3`, or a call that returns nothing,
// e.g. `imports/y.set-a(#borrow-y-1, 20)`, or the guest's drop, e.g. `drop #y-3`.
export function parseAnswer(line: string, source: string, comments: string[] = []): AnswerLine | DropLine {
  const fail = (message: string) => new Error(`${source}: ${message}, in ${line.trim()}`);
  const [code, comment] = splitComment(line);
  const drop = /^drop\s+#([a-zA-Z0-9-]+)$/.exec(code.trim());
  if (drop) {
    return { kind: 'drop', source, comments, comment: ownComment(comment, 'answer'), label: drop[1] };
  }
  const open = code.indexOf('(');
  const callee = code.slice(0, open < 0 ? code.search(/=|$/) : open).trim();
  if (callee.startsWith('#')) {
    throw fail('Write a method as resource.method(#borrow-x-1, …), with the instance as its first argument');
  }
  if (open < 0 || callee === '' || callee.includes('=')) {
    throw fail('Expected `import(args) = value`, with the call\'s arguments');
  }
  let close: number;
  try {
    close = closing(code, open);
  } catch (err) {
    throw fail((err as Error).message);
  }
  const args = code.slice(open + 1, close - 1);
  const rest = code.slice(close).trimStart();
  const notes = readTimedComment(comment, 'answer');
  if (rest === '') {
    return { kind: 'answer', source, comments, ...notes, callee, args, hole: false, none: true };
  }
  if (!rest.startsWith('=')) {
    throw fail('Expected `import(args) = value`, or `import(args)` for a call that returns nothing');
  }
  const value = rest.slice(1).trim();
  if (value === '') {
    throw fail('Expected a value after =');
  }
  return {
    kind: 'answer', source, comments, ...notes, callee, args,
    value: value === TRAP || value === HOLE ? undefined : value, hole: value === HOLE, none: false,
  };
}

// Parses a call line without its `>`, e.g. `new exports/x(5) = #x-1`: the call, as the console
// shows it, and the result it is to have, if given.
function parseCall(line: string, source: string, comments: string[]): CallLine {
  const fail = (message: string) => new Error(`${source}: ${message}, in > ${line.trim()}`);
  const [code, comment] = splitComment(line.trim());
  const open = code.indexOf('(');
  let end: number;
  if (open < 0) {
    // A drop, e.g. `drop #x-1`.
    const eq = code.indexOf('=');
    end = eq < 0 ? code.length : eq;
  } else {
    try {
      end = closing(code, open);
    } catch (err) {
      throw fail((err as Error).message);
    }
  }
  const call = code.slice(0, end).trim();
  const rest = code.slice(end).trim();
  if (rest !== '' && !rest.startsWith('=')) {
    throw fail('Expected `> call` or `> call = result`');
  }
  const result = rest === '' ? undefined : rest.slice(1).trim();
  if (result === '') {
    throw fail('Expected a result after =');
  }
  return { kind: 'call', source, comments, ...readTimedComment(comment, 'call'), call, result };
}

// Parses an answers file, numbering its lines, e.g. `answers.txt:3`.
export function parseScript(text: string, file: string): ScriptLine[] {
  const lines: ScriptLine[] = [];
  let comments: string[] = [];
  text.replace(/\n$/, '').split(/\r?\n/).forEach((line, i) => {
    const source = `${file}:${i + 1}`;
    const trimmed = line.trim();
    if (trimmed.startsWith('//!')) {
      return;
    }
    if (trimmed === '' || trimmed.startsWith('//')) {
      comments.push(trimmed);
      return;
    }
    if (trimmed.startsWith('>')) {
      lines.push(parseCall(trimmed.slice(1), source, comments));
    } else {
      lines.push(parseAnswer(line, source, comments));
    }
    comments = [];
  });
  return lines;
}

// A handle of any resource: the type of a method's `self` when comparing arguments, which
// doesn't check whose handle it is.
const anyHandle = WIT.borrowOf(WIT.Resource('self', {}));

// Whether the arguments written in an answer are those of the call, as values.
function sameArgs(func: WIT.FuncClass, written: string, record: CallRecord): boolean {
  const types = [...(record.self === undefined ? [] : [anyHandle]), ...func._args.map(([_, ty]) => ty)];
  if (types.length === 0) {
    return written.trim() === '';
  }
  const tuple = WIT.Tuple(types);
  const called = `(${record.args.join(', ')})`;
  try {
    return canonicalWave(tuple, `(${written})`) === canonicalWave(tuple, called);
  } catch {
    // E.g. an argument the table doesn't track, `#<x>`, which isn't WAVE.
    return `(${written})` === called;
  }
}

// Where the run differs from the answers file, at `line`.
export class Divergence extends Error {
  constructor(public readonly line: ScriptLine, what: string) {
    super(`${line.source}: ${what}. ${RESTART}.`);
  }
}

// Where a live run left its script: why, at which line if it was one, and the lines it dropped,
// which the run didn't get to.
export interface Left {
  reason: string;
  line?: ScriptLine;
  dropped: ScriptLine[];
}

// Answers the imports from an answers file, checking each line against the run, and then from
// the happy path. The frontend tells it about the calls it makes (see `replay`). Every line is
// checked, in order: each call the run makes, each import the guest calls, answered or not, and
// each drop of the guest's, so that the file means what the trace of the run would.
//
// Where the run differs from the file, the CLI's run stops: the script throws a `Divergence`.
// A `live` script, the UI's, goes on instead: it drops the lines the run didn't get to, says why
// in `left`, and answers from then on as past its last line, so that the file stays a record of
// the run.
export class Script implements AnswerSource {
  private next = 0;
  // Just past the file's last line other than a call: the happy path applies from there on.
  private recordedEnd: number;
  // The last answer used.
  public lastUsed?: AnswerLine;
  // Where a live run left the script, if it did, and who is told when it does.
  public left?: Left;
  public onLeave?: (left: Left) => void;
  private readonly level: () => DefaultsLevel;
  private readonly ignoreArgs: () => boolean;

  // The file's calls, in order.
  public readonly calls: CallLine[];

  // `level` is the happy path's past the file's last line, or a function giving it when an
  // import needs it, e.g. the console's current choice. With `ignoreArgs`, or where it gives
  // true, an import's line answers the guest's call of the same import whatever its arguments,
  // and the file's drops are ignored, e.g. after the guest changed what it passes; the run, and
  // so the file it saves, has the guest's arguments and drops.
  constructor(
    private lines: ScriptLine[], level: DefaultsLevel | (() => DefaultsLevel), public readonly live = false,
    ignoreArgs: boolean | (() => boolean) = false,
  ) {
    this.recordedEnd = lines.reduce((end, line, i) => (line.kind !== 'call' ? i + 1 : end), 0);
    this.calls = lines.filter((line): line is CallLine => line.kind === 'call');
    this.level = typeof level === 'function' ? level : () => level;
    this.ignoreArgs = typeof ignoreArgs === 'function' ? ignoreArgs : () => ignoreArgs;
  }

  // The lines the run hasn't got to yet, including the calls not made.
  public ahead(): ScriptLine[] {
    return this.lines.slice(this.next);
  }

  // A live run leaves the script, as it differs from it at `line`, if given: the lines from the
  // next on are dropped. Only the first difference is kept, as the script is done with then.
  public leave(reason: string, line?: ScriptLine) {
    if (this.left) {
      return;
    }
    this.left = { reason, line, dropped: this.lines.slice(this.next) };
    this.lines = this.lines.slice(0, this.next);
    this.recordedEnd = Math.min(this.recordedEnd, this.next);
    this.onLeave?.(this.left);
  }

  // The run differs from a line already used, e.g. the shim gave the guest other handles than
  // it says: a live script leaves, and says it goes on.
  public diverged(reason: string): boolean {
    if (this.live) {
      this.leave(reason);
    }
    return this.live;
  }

  // Checks the run against the next line. Where it differs, a live script leaves, and `past`
  // answers as past its last line.
  private checked<T>(check: () => T, past: () => T): T {
    if (!this.live) {
      return check();
    }
    try {
      return check();
    } catch (err) {
      this.leave(errorText(err), err instanceof Divergence ? err.line : this.lines[this.next]);
      return past();
    }
  }

  // The file's next line, while the run is within it.
  private peek(): ScriptLine | undefined {
    this.skipDrops();
    return this.next < this.recordedEnd ? this.lines[this.next] : undefined;
  }

  // Ignoring the arguments, the file's drops are ignored too: the guest may drop more or fewer
  // handles, or others, and the file it saves has its drops.
  private skipDrops() {
    if (this.ignoreArgs()) {
      while (this.lines[this.next]?.kind === 'drop') {
        this.next++;
      }
    }
  }

  // Before running a call: the file's line for it, if it has one. Lines before it that the
  // guest didn't get to mean its calls changed. Without call lines, the calls are the command
  // line's, and the other lines one sequence across them.
  public beginCall(call: string): CallLine | undefined {
    this.skipDrops();
    const line = this.lines[this.next];
    if (line?.kind === 'call') {
      this.next++;
      return line;
    }
    if (line && this.next < this.recordedEnd && this.calls.length > 0) {
      throw new Divergence(line, `${unmet(line)} before the next call, ${call}`);
    }
    return undefined;
  }

  // After the last call: lines left mean the guest's calls changed.
  public finish() {
    const line = this.unused();
    if (line) {
      throw new Divergence(line, unmet(line));
    }
  }

  // The next line other than a call, if the guest left it unmet, e.g. as the call failed
  // before it got there.
  public unused(): AnswerLine | DropLine | undefined {
    const line = this.peek();
    return line?.kind === 'call' ? undefined : line;
  }

  // The file's line for an import the guest calls, `record`, which must be next. Throws where the
  // run differs.
  private take(record: CallRecord, func: WIT.FuncClass): AnswerLine {
    const line = this.lines[this.next];
    if (line.kind === 'call') {
      // With calls, each call's lines come between its line and the next.
      throw new Divergence(line, `the guest called ${record.label}, but the file has the next call here`);
    }
    if (line.kind === 'drop') {
      throw new Divergence(line, `the guest called ${record.label}, but the file has it drop #${line.label} here`);
    }
    if (line.callee !== record.callee) {
      throw new Divergence(line, `the answer is for ${line.callee}, but the guest called ${record.label}`);
    }
    if (!this.ignoreArgs() && !sameArgs(func, line.args, record)) {
      throw new Divergence(line, `the answer is for ${line.callee}(${line.args}), but the guest called ${record.label}`);
    }
    if (line.none && func.ret && func.callKind !== 'constructor') {
      throw new Error(`${line.source}: ${record.callee} returns ${func.ret.name}; give its value, e.g. ${line.callee}(${line.args}) = ?`);
    }
    if (!line.none && line.value !== undefined && !func.ret && func.callKind !== 'constructor') {
      throw new Error(`${line.source}: ${record.callee} returns nothing; write the line without = ${line.value}`);
    }
    this.next++;
    this.lastUsed = line;
    return line;
  }

  // A mocked import, `type` being what it returns, if not the function's result, e.g. a
  // constructor's resource: the file's answer, or the happy path's past its last line. A function
  // without a result has nothing to answer, but its line is checked all the same.
  public answer(record: CallRecord, func: WIT.FuncClass, context: AnswerContext, type = func.ret): Answer | undefined {
    const past = () => defaultAnswer(type, context, this.level());
    return this.peek() ? this.checked(() => answerOf(this.take(record, func)), past) : past();
  }

  // A call the host's own code answers, the shim or the user's JavaScript: the file's line for
  // it, unless the run is past the file's last. A line means the same whoever answers the call:
  // the guest gets the shim's call's answer in place of the shim's, and the new objects the code
  // returns take the answer's labels.
  public recorded(record: CallRecord, func: WIT.FuncClass): Answer | undefined {
    return this.peek() ? this.checked(() => answerOf(this.take(record, func)), () => undefined) : undefined;
  }

  // The guest dropped its handle on a host object, `record`, e.g. `drop #y-3`: the file's line
  // for it, which must be next, unless the run is past the file's last.
  public dropped(record: CallRecord): Answer | undefined {
    const line = this.peek();
    if (!line || this.ignoreArgs()) {
      return undefined;
    }
    return this.checked(() => {
      if (line.kind !== 'drop' || `#${line.label}` !== record.self) {
        const has = line.kind === 'drop' ? `drop #${line.label}` : line.kind === 'answer' ? `the answer for ${line.callee}` : 'the next call';
        throw new Divergence(line, `the guest dropped ${record.self}, but the file has ${has} here`);
      }
      this.next++;
      return { source: line.source, comments: line.comments, comment: line.comment };
    }, () => undefined);
  }
}

// What a line the guest didn't get to says it should have done.
function unmet(line: ScriptLine): string {
  return line.kind === 'drop' ? `the guest didn't drop #${line.label}` : 'the guest made no call for this answer';
}

function answerOf(line: AnswerLine): Answer {
  return {
    source: line.source, value: line.value, hole: line.hole, none: line.none, comments: line.comments, comment: line.comment,
    durationNs: line.durationNs,
  };
}

// The packages whose JavaScript implements anything: what is left of it without comments. A
// template from the UI's editor or `template` is all comments.
export function implementedImports(code: Record<string, string>): string[] {
  const stripped = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '').trim();
  return Object.entries(code).filter(([_, text]) => stripped(text) !== '').map(([pkg]) => pkg);
}

// The header of an answers file: `command`, which made or replays the run, and the imports
// implemented in JavaScript, which a replay may give with --imports or not.
export function scriptHeader(command: string, implemented: string[]): string[] {
  return [`//! ${command}`, `//! imports implemented in JavaScript: ${implemented.join(', ') || 'none'}`];
}

// What an answers file says about a run, besides the log, which has the answers, e.g. the
// file's lines with their comments: the file's lines of the calls.
export interface ScriptOptions {
  header: string[];
  // The file's lines of the calls, in the order they were made.
  callLines?: Array<CallLine | undefined>;
  // Calls not made, which follow the rest.
  rest?: Array<{ text: string; line?: CallLine }>;
}

// A line of an answers file, and whether it is a hole, an answer still to give. A run's lines say
// which entry of its log they are of, their comments included, e.g. for the UI to edit them.
export interface ScriptText {
  text: string;
  hole?: boolean;
  entry?: CallEntry | ImportEntry;
  durationNs?: number;
}

// The lines of an answers file that reproduces the run of a log: its calls; each import the guest
// made and each drop of its, in order, with the answer it got, or a `?` if it still needs one; and
// where other instances came from, e.g. WASI's. New mocks show by their labels, which a replay
// binds them to. And its trace, the same lines as proxy-component's JSON Lines (see trace.ts):
// without the calls not made or the UI's direct calls on the host, or an import still to answer.
export function scriptOf(log: CallLog, options: ScriptOptions): { lines: ScriptText[]; trace: FuncCall[] } {
  const lines: ScriptText[] = options.header.map((text) => ({ text }));
  const trace: FuncCall[] = [];
  // The return of the last call, which follows the imports it made.
  let ret: FuncCall | undefined;
  const returned = () => {
    if (ret) {
      trace.push(ret);
      ret = undefined;
    }
  };
  const imports = log.imports();
  const calls = log.recordedCalls();
  // The labels of the imports and calls, whose lines show the instances they made.
  const made = new Set([...imports.map((i) => i.record.label), ...calls.map((c) => c.label), 'new mock']);
  const items: Array<{ seq: number; write: () => void }> = [
    ...calls.map((call, n) => ({ seq: call.seq, write: () => writeCall(call, options.callLines?.[n]) })),
    ...imports.map((entry) => ({ seq: entry.seq, write: () => writeImport(entry) })),
    ...log.instances.filter(({ seq, instance }) => seq >= log.since && !made.has(instance.origin))
      .map(({ seq, instance }) => ({ seq, write: () => lines.push({ text: `//! ${instance.origin} = #${instance.id}` }) })),
  ];
  const writeCall = (call: CallEntry & { record: CallRecord }, script?: CallLine) => {
    lines.push(...(script?.comments ?? []).map((text) => ({ text, entry: call })));
    const time = script?.durationNs;
    const notes = [timedComment(time), script?.comment, call.failed ? `! ${call.output}` : undefined];
    lines.push({
      text: callText(call.label, callResult(call) ?? (call.status === 'pending' ? script?.result : undefined), notes),
      entry: call, durationNs: time,
    });
    const { record } = call;
    if (record.kind === 'host') {
      return;
    }
    returned();
    if (record.callKind === 'drop') {
      trace.push({ ExportDrop: { handle: record.self! } });
      return;
    }
    trace.push({ ExportArgs: { method: record.callee, args: record.args } });
    const result = callResult(call);
    if (result !== undefined && result !== TRAP) {
      ret = { ExportRet: { method: record.callee, ret: result === '()' ? null : result, time } };
    }
  };
  const writeImport = (entry: ImportEntry) => {
    const { record } = entry;
    if (entry.prompt) {
      const was = entry.prompt.was === undefined ? '' : `; was ${entry.prompt.was}`;
      lines.push({ text: answerText(record.label, HOLE, `expects ${entry.prompt.type.name}${was}`), hole: true, entry });
      return;
    }
    if (entry.status === 'pending') {
      // Still running, e.g. the user's JavaScript, which a run that stopped left waiting.
      return;
    }
    // The answer, unless it was the user's: e.g. a file's line, with its comments.
    const answer = entry.answered?.by;
    lines.push(...(answer?.comments ?? []).map((text) => ({ text, entry })));
    // The UI's own calls on the host, e.g. a mock's method, are the guest's only in its file.
    const traced = entry.parent?.record?.kind !== 'host';
    if (record.callKind === 'drop') {
      // The guest's drop, e.g. `drop #y-3`.
      lines.push({ text: answerText(record.label, undefined, answer?.comment), entry });
      if (traced) {
        trace.push({ ImportDrop: { handle: record.self! } });
      }
      return;
    }
    // A call of a function without a result returned nothing, and is written without `= …`.
    const value = entry.answered?.trapped ? TRAP : answeredValue(entry) || undefined;
    // The happy path's answer is marked as such.
    const time = answer?.durationNs;
    const comment = [timedComment(time), answer?.source === 'default' ? 'default' : answer?.comment, entry.note].filter(Boolean).join('; ');
    lines.push({ text: answerText(record.label, value, comment), entry });
    if (traced) {
      trace.push({ ImportArgs: { method: record.callee, args: record.args } });
      if (value !== TRAP) {
        trace.push({ ImportRet: { method: record.callee, ret: value ?? null, time } });
      }
    }
  };
  items.sort((a, b) => a.seq - b.seq).forEach((item) => item.write());
  returned();
  for (const { text, line } of options.rest ?? []) {
    lines.push(...(line?.comments ?? []).map((comment) => ({ text: comment })));
    lines.push({ text: callText(text, line?.result, [line?.comment]) });
  }
  return { lines, trace };
}

// The result of a call that returned, as its line writes it: the value in WAVE, `()` for none,
// or `!trap` if it failed other than by returning an `err`. A drop has none unless it failed.
function callResult(call: CallEntry): string | undefined {
  if (call.status === 'pending') {
    return undefined;
  }
  if (call.failed) {
    return TRAP;
  }
  return call.record?.callKind === 'drop' ? undefined : call.output || '()';
}

export function callText(call: string, result: string | undefined, notes: Array<string | undefined>): string {
  const comment = notes.filter(Boolean).join('; ');
  return `> ${call}${result === undefined ? '' : ` = ${result}`}${comment ? `  // ${comment}` : ''}`;
}

// A line answering an import, e.g. `f(1) = 2`, a call of one that returns nothing, `f(1)`, or
// the guest's drop, `drop #y-3`, with its comment.
function answerText(call: string, value: string | undefined, comment: string | undefined): string {
  return `${call}${value === undefined ? '' : ` = ${value}`}${comment ? `  // ${comment}` : ''}`;
}

// The lines as an answers file writes them, without a run, e.g. a trace's, or the lines a run
// hasn't got to yet: `parseScript` reads them back as the same lines.
export function scriptLinesText(lines: ScriptLine[]): ScriptText[] {
  return lines.flatMap((line): ScriptText[] => {
    const comments = line.comments.map((text) => ({ text }));
    if (line.kind === 'call') {
      return [...comments, { text: callText(line.call, line.result, [timedComment(line.durationNs), line.comment]) }];
    }
    if (line.kind === 'drop') {
      return [...comments, { text: answerText(`drop #${line.label}`, undefined, line.comment) }];
    }
    const value = line.none ? undefined : line.hole ? HOLE : line.value ?? TRAP;
    const comment = [timedComment(line.durationNs), line.comment].filter(Boolean).join('; ');
    return [...comments, { text: answerText(`${line.callee}(${line.args})`, value, comment), hole: line.hole }];
  });
}

export function scriptText(lines: ScriptText[]): string {
  return lines.map((line) => `${line.text}\n`).join('');
}
