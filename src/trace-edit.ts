import { AnswerLine, parseAnswer, parseScript, scriptLinesText, ScriptText } from './answers';
import { TRAP } from './answering';
import { ImportEntry } from './call-log';

// Edits of a run's trace that the UI's console makes on its entries: another answer to an import
// the guest made. The edited trace runs again, keeping the lines after the edit, which the replay
// follows as long as the guest's calls still match them.

// A line of the trace as the UI shows it: of the run, with the log entry it is of, or one the run
// hasn't got to yet.
export interface TraceLine extends ScriptText {
  ahead?: boolean;
}

// The import returns `value` instead, in WAVE, or `!trap`; or with `?`, the run asks for its
// answer again, noting the old one, e.g. `= ?  // was 10`, which the form starts from.
export interface TraceEdit {
  entry: ImportEntry;
  value: string;
}

// Where an edit's lines are written, in messages.
const EDIT = 'edit';

// The trace with the edit made. Throws if the edit doesn't read, e.g. a value that isn't one.
export function editTrace(lines: TraceLine[], edit: TraceEdit): TraceLine[] {
  // The entry's own line, which its comment lines come before.
  const i = lines.map((line) => line.entry).lastIndexOf(edit.entry);
  if (i < 0) {
    throw new Error(`${edit.entry.record.label} has no line in the trace`);
  }
  const old = parseScript(lines[i].text, EDIT)[0] as AnswerLine;
  const line = parseAnswer(`${old.callee}(${old.args}) = ${edit.value.trim()}`, EDIT) as AnswerLine;
  // The happy path's note, or an old answer's, is the old answer's; asked again, the line notes
  // the old answer, last, as its value may have `; ` in it.
  const own = old.comment?.split('; ').filter((part) => part !== 'default' && !part.startsWith('was ')) ?? [];
  const was = line.hole && !old.hole && !old.none ? [`was ${old.value ?? TRAP}`] : [];
  const comment = [...own, ...was].join('; ') || undefined;
  return [...lines.slice(0, i), ...scriptLinesText([{ ...line, comments: [], comment }]), ...lines.slice(i + 1)];
}
