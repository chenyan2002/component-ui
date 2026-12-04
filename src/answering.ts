import * as WIT from './wit';
import type { CallRecord } from './call-record';
import { draftErrors } from './draft';
import { errorText, ImportPrompt } from './log';
import { describeInstance, Instance, ResourceRegistry } from './resources';
import { parseWave } from './wave';

// Answering the mocked imports, as the CLI does from its answers file, and both the CLI and
// the UI do by the happy path, at the level of `--defaults` or of the console's choice.

// `happy` answers by the happy path where there is an obvious answer; `none` never does.
export type DefaultsLevel = 'none' | 'happy';
export const DEFAULTS_LEVELS: DefaultsLevel[] = ['none', 'happy'];

// An answer to an import other than the user's: a value in WAVE, or none to trap the guest, or a
// hole, to answer later, which stops the run; or for a function without a result, `none`, as it
// returns nothing. `source` is where it came from, e.g. `answers.txt:3` or `default`. The log
// keeps it with the import it answered.
export interface Answer {
  source: string;
  value?: string;
  hole?: boolean;
  none?: boolean;
  // The host's own code that answered, if it did: the user's JavaScript or the WASI shim, which
  // answer again in a replay, so that the answer can't be asked for.
  host?: 'javascript' | 'wasi';
  // What the answers file wrote along with it: the comments before it and after it.
  comments?: string[];
  comment?: string;
  durationNs?: number;
}

// An answer or a call's result that traps, or failed, as answers files write it.
export const TRAP = '!trap';

// What a divergence error asks the user to do.
export const RESTART = 'The guest\'s calls changed here, e.g. after an earlier answer was edited: remove this line and the ones after it, and run again';

// The instances of a resource, e.g. `instances of x: #x-1 (from new exports/x(5))`, each
// described as in the UI's instance picker; `mock` when a new label is a new mock.
export function listInstances(registry: ResourceRegistry, resource: WIT.ResourceClass, instances: Instance[], mock: boolean): string {
  const listed = instances.map((instance) => describeInstance(registry, instance));
  return `instances of ${resource.witName}: ${listed.join(', ')}${mock ? ', or a new label for a new mock' : ''}`;
}

// What an answer source can ask about the resources an answer could return: whether a new mock
// can be, and a label for it, which Γ has never given.
export interface AnswerContext {
  canMock(resource: WIT.ResourceClass): boolean;
  fresh(resource: WIT.ResourceClass): string;
}

// Answers the mocked imports, in the order the guest calls them, with a value of the type
// `func` returns. Returns undefined when it has no answer, and throws when it can't answer, e.g.
// as its next answer is for another import.
// `type` is what the answer is of, if not the function's result, e.g. a constructor's resource.
export interface AnswerSource {
  answer(record: CallRecord, func: WIT.FuncClass, context: AnswerContext, type?: WIT.Type): Answer | undefined;
  // For a call the host's own code answers, the WASI shim or the user's JavaScript, which returns a
  // value: the answer recorded of it, if any, as a replay. Throws where the run differs.
  recorded?(record: CallRecord, func: WIT.FuncClass): Answer | undefined;
  // The guest dropped its handle on a host object: the line recorded of it, if any. Throws where
  // the run differs.
  dropped?(record: CallRecord): Answer | undefined;
  // The run differs from an answer it already gave, in a way the source doesn't check itself, e.g.
  // the value isn't of the type, or the shim gave the guest other handles than recorded. Says
  // whether the source goes on without its answers, as a live script does, rather than the run
  // stopping.
  diverged?(reason: string): boolean;
}

// What the happy path can know of the resources an answer could return.
export function promptContext(prompt: ImportPrompt): AnswerContext {
  return {
    canMock: (resource) => prompt.mock.canMock(resource),
    fresh: (resource) => prompt.registry.fresh(resource),
  };
}

// The happy path's answer of the type, if there is an obvious one at the level:
// - `ok` for a `result`, with the happy path of its payload, and tuples and records of those;
// - a new mock for a handle, which the host returns to the guest, under a fresh label.
// Other values, e.g. numbers, options and lists, are for the user to choose. An import's result
// can't send back an instance, so there is no instance to pass over for a mock.
export function happyValue(t: WIT.Type, context: AnswerContext, level: DefaultsLevel): string | undefined {
  // The resources of the new mocks, in order, whose labels are taken once the value is known, so
  // that a value given up on takes none (see `fresh`).
  const mocks: WIT.ResourceClass[] = [];
  const happy = (t: WIT.Type): string | undefined => {
    const all = (types: WIT.Type[]) => {
      const values = types.map(happy);
      return values.every((v) => v !== undefined) ? values as string[] : undefined;
    };
    if (t instanceof WIT.RecClass) {
      return happy(t.get_type()!);
    }
    if (t instanceof WIT.ResultClass) {
      const { ok } = t._fields;
      if (ok instanceof WIT.NullClass) {
        return 'ok';
      }
      const value = happy(ok);
      return value && `ok(${value})`;
    }
    if (t instanceof WIT.TupleClass) {
      const values = all(t._components);
      return values && `(${values.join(', ')})`;
    }
    if (t instanceof WIT.RecordClass && !(t instanceof WIT.FlagsClass)) {
      const fields = Object.entries(t._fields);
      const values = all(fields.map(([_, ty]) => ty));
      return values && `{${fields.map(([name], i) => `${name}: ${values[i]}`).join(', ')}}`;
    }
    const resource = t instanceof WIT.OwnedClass ? t.resource : t instanceof WIT.ResourceClass ? t : undefined;
    if (!resource || !context.canMock(resource)) {
      return undefined;
    }
    mocks.push(resource);
    return MOCK_HOLE;
  };
  const value = level === 'none' ? undefined : happy(t);
  let n = 0;
  return value?.split(MOCK_HOLE).reduce((text, part) => `${text}#${context.fresh(mocks[n++])}${part}`);
}

// Where the happy path's value has a new mock, before it takes a label; no WAVE has it.
const MOCK_HOLE = '\u0000';

// The happy path's answer of the type, at the level, if there is one: `default`. A call without
// a result needs none, and gets `none`.
export function defaultAnswer(t: WIT.Type | undefined, context: AnswerContext, level: DefaultsLevel): Answer | undefined {
  if (t === undefined) {
    return { source: 'default', none: true };
  }
  const value = happyValue(t, context, level);
  return value === undefined ? undefined : { source: 'default', value };
}

// Answers by the happy path alone, at the level `level` gives when the import is called, e.g. the one
// chosen in the console's settings.
export function defaultsSource(level: () => DefaultsLevel): AnswerSource {
  return {
    answer: (_record, func, context, type = func.ret) => defaultAnswer(type, context, level()),
  };
}

// Answers a prompt, or traps the guest, as the answer says; why it couldn't, if the answer isn't a
// value of the type the import returns.
export function answerPrompt(prompt: ImportPrompt, answer: Answer): string | undefined {
  if (answer.value === undefined) {
    prompt.trap(answer);
    return undefined;
  }
  let draft;
  try {
    draft = parseWave(prompt.type, answer.value);
  } catch (err) {
    return `${answer.source}: ${answer.value} is no ${prompt.type.name}: ${errorText(err)}`;
  }
  return prompt.answer(draft, answer) ? undefined : `${answer.source}: invalid answer: ${draftErrors(draft).join('; ')}`;
}
