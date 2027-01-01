import * as WIT from './wit';
import { CallRecord } from './call-record';
import { Answer, AnswerContext, AnswerSource, defaultAnswer, DefaultsLevel, TRAP } from './answering';
import { canonicalWave, literalEnd } from './wave';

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

// --answer supplies only live imports. Replay inputs always come from JSONL.
function inlineAnswer(text: string, index: number) {
  const source = '--answer ' + (index + 1);
  const open = text.indexOf('(');
  if (text.startsWith('#')) throw new Error('Write a method as resource.method(#borrow-x-1, …)');
  if (open < 1) throw new Error(source + ': Expected `import(args) = value`, with the call arguments');
  const close = closing(text, open);
  const result = text.slice(close).trim();
  if (result && !/^=\s*\S/.test(result)) throw new Error(source + ': Expected = value');
  const value = result.slice(1).trim();
  const answer: Answer = { source, none: !result, value: !result || value === TRAP ? undefined : value };
  return { answer, callee: text.slice(0, open).trim(), args: text.slice(open + 1, close - 1) };
}

export class InlineAnswers implements AnswerSource {
  private readonly pending;
  lastUsed?: Answer;

  constructor(values: string[], private readonly level: DefaultsLevel) {
    this.pending = values.map(inlineAnswer);
  }

  answer(record: CallRecord, func: WIT.FuncClass, context: AnswerContext, type = func.ret) {
    const next = this.pending[0];
    if (!next || !type && next.callee !== record.callee) return defaultAnswer(type, context, this.level);
    const { answer, callee, args } = next;
    const target = record.callee !== callee ? callee : !sameArgs(func, args, record) ? `${callee}(${args})` : undefined;
    if (target) throw new Error(`${answer.source}: the answer is for ${target}, but the guest called ${record.label}`);
    if (!!type === answer.none) throw new Error(`${answer.source}: ${record.label} ${type ? 'requires a result' : 'returns nothing'}`);
    this.pending.shift();
    return this.lastUsed = answer;
  }

  unused() {
    const next = this.pending[0];
    return next && `${next.answer.source}: the guest made no call for this answer`;
  }
}
