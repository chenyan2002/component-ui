import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { CallLine, parseScript, Script, ScriptLine, scriptLinesText, scriptOf, scriptText } from '../../src/answers';
import { DefaultsLevel } from '../../src/answering';
import { CallEntry, CallLog, ImportEntry } from '../../src/call-log';
import { CallRecord } from '../../src/call-record';
import { Driver } from '../../src/driver';
import { loadComponent } from '../../src/loader';
import { nodePlatform } from '../../src/platform-node';
import { replay, ReplayCall } from '../../src/replay';
import { parseTrace } from '../../src/trace';
import { editTrace, TraceEdit, TraceLine } from '../../src/trace-edit';
import { parseWave } from '../../src/wave';
import * as WIT from '../../src/wit';

// The replay the CLI and the UI share, run in-process: a live script, the UI's, goes on where
// the run leaves it, and the text of a run is what it did, then the lines it hasn't got to.

const RESOURCE = readFileSync('public/resource.wasm');
const GUEST = readFileSync('tests/fixtures/proxy-run/guest.wasm');
const Y = { imports: readFileSync('tests/fixtures/y.js', 'utf8') };

// Runs calls, or those of the script's text, on a new instance, with `importCode` implementing
// imports, until the replay ends, or a live one waits for an answer, as the UI's does: `waiting`
// is then the import, whose answer `answer` gives, which the replay goes on with. `text` is the
// run's answers file, then the lines it didn't get to.
async function run(wasm: Uint8Array, script: Script, importCode: Record<string, string> = {}, calls?: ReplayCall[]) {
  let prompted: (entry: ImportEntry) => void;
  const prompts = () => new Promise<ImportEntry>((resolve) => (prompted = resolve));
  let prompt = prompts();
  // A prompt the script doesn't answer right away, as it does its own answers.
  const log = new CallLog(() => setTimeout(() => {
    const entry = log.imports().find((e) => e.prompt);
    if (entry) {
      prompted(entry);
    }
  }));
  const driver = await Driver.create(nodePlatform, await loadComponent(nodePlatform, wasm), log, { answers: script, importCode });
  const callLines: Array<CallLine | undefined> = [];
  const replaying = replay(driver, script, calls ?? script.calls.map((line) => ({ text: line.call, line })), callLines);
  const text = () => scriptText([...scriptOf(log, { header: [], callLines }).lines, ...scriptLinesText(script.ahead())]);
  const until = async () => {
    // The CLI's run stops at the prompt; a live one waits there.
    const ended = await (script.live ? Promise.race([replaying, prompt]) : replaying);
    const waiting = 'kind' in ended ? ended : undefined;
    return { driver, waiting, outcome: waiting ? undefined : ended as Awaited<typeof replaying>, text: text() };
  };
  return {
    ...await until(),
    // Answers the waiting import in WAVE, and runs on until the next.
    answer: async (entry: ImportEntry, value: string) => {
      prompt = prompts();
      assert.ok(entry.prompt!.answer(parseWave(entry.prompt!.type, value)));
      return until();
    },
  };
}

function script(text: string, live = false): Script {
  return new Script(parseScript(text, 'trace'), 'happy', live);
}

// The resource example's run with Y in JavaScript, as the CLI's tests record it.
const RECORDED = (await run(RESOURCE, new Script([], 'happy'), Y,
  ['new exports/x(5)', 'exports/x.get-a(#borrow-x-1)', 'exports.test-imports()', 'drop #x-1'].map((text) => ({ text })))).text;
const LAST_CALL = '> drop #x-1\n';

function call(driver: Driver, label: string): CallEntry | undefined {
  return driver.log.entries.find((e): e is CallEntry => e.kind === 'call' && e.label === label);
}

test('a live replay that the guest\'s calls leave goes on without the trace, which drops the lines it didn\'t get to', async () => {
  assert.ok(RECORDED.endsWith(`drop #y-7\n${LAST_CALL}`), RECORDED);
  const edits: Array<[string, RegExp, RegExp]> = [
    // An import the file lacks, the next line being another.
    [RECORDED.replace(/^imports\/y\.set-a\(#borrow-y-2, 20\)\n/m, ''), /trace:\d+: the answer is for imports\/y\.get-a, but the guest called imports\/y\.set-a/, /^imports\/y\.get-a\(#borrow-y-2\) = 20$/],
    // A drop the file lacks.
    [RECORDED.replace(/^drop #y-3\n/m, ''), /trace:\d+: the guest dropped #y-3, but the file has the answer for new imports\/y here/, /^new imports\/y\(1\) = #y-4$/],
  ];
  for (const [text, reason, at] of edits) {
    // The CLI's run stops there.
    const stopped = await run(RESOURCE, script(text), Y);
    assert.match(stopped.outcome!.stopped?.reason ?? '', reason);
    // The UI's goes on: the JavaScript answers the guest, the call returns, and the calls after
    // it aren't made.
    const s = script(text, true);
    const live = await run(RESOURCE, s, Y);
    assert.equal(live.outcome!.stopped, undefined);
    assert.match(live.outcome!.diverged ?? '', reason);
    assert.match(s.left!.reason, reason);
    assert.match(scriptLinesText([s.left!.line!])[0].text, at);
    assert.equal(scriptText(scriptLinesText(s.left!.dropped)).split('\n').at(-2), LAST_CALL.trim());
    assert.deepEqual(live.outcome!.rest.map((c) => c.text), ['drop #x-1']);
    assert.equal(call(live.driver, 'exports.test-imports()')?.output, 'ok');
    // The run's text is the run, as recorded, without the call not made.
    assert.equal(live.text, RECORDED.slice(0, -LAST_CALL.length));
  }
});

test('a live replay goes on past a result that differs, and past an answer that isn\'t of the type', async () => {
  const s = script(RECORDED.replace('#borrow-x-1) = 5', '#borrow-x-1) = 6'), true);
  const differs = await run(RESOURCE, s, Y);
  assert.match(differs.outcome!.diverged ?? '', /^trace:\d+: it returned 5, not 6\./);
  assert.equal(s.left!.line?.kind, 'call');
  assert.deepEqual(differs.outcome!.rest.map((c) => c.text), ['exports.test-imports()', 'drop #x-1']);
  assert.equal(differs.text, '> new exports/x(5) = #x-1\n> exports/x.get-a(#borrow-x-1) = 5\n');
  // With mocks for Y: past the trace, an s32 has no happy path, so the guest waits for it.
  const typed = script(RECORDED.replace('imports/y.get-a(#borrow-y-2) = 10', 'imports/y.get-a(#borrow-y-2) = "ten"'), true);
  const wrong = await run(RESOURCE, typed);
  assert.match(typed.left!.reason, /trace:\d+: "ten" is no s32/);
  assert.equal(wrong.waiting?.record.label, 'imports/y.get-a(#borrow-y-2)');
  assert.ok(wrong.text.endsWith('imports/y.get-a(#borrow-y-2) = ?  // expects s32\n'), wrong.text);
});

test('a live replay goes on past a constructor\'s answer that isn\'t a label, a WASI answer that isn\'t of the type, and a hole the shim answers', async () => {
  // A new mock takes a fresh label in its place; past the trace, the guest waits for an s32.
  const constructs = script(RECORDED.replace('new imports/y(10) = #y-2', 'new imports/y(10) = 5'), true);
  const constructed = await run(RESOURCE, constructs);
  assert.match(constructs.left!.reason, /trace:\d+: 5 is no new y/);
  assert.equal(constructed.waiting?.record.label, 'imports/y.get-a(#borrow-y-2)');
  assert.match(constructed.text, /^new imports\/y\(10\) = #y-2\nimports\/y\.get-a\(#borrow-y-2\) = \? /m);
  // The shim answers in place of the trace, and the call returns.
  const PRINTER = readFileSync('public/printer.wasm');
  const recorded = (await run(PRINTER, new Script([], 'happy'), {}, [{ text: 'greet("Ada")' }])).text;
  const edited = recorded.replace('= ok(1000000)', '= ok("lots")');
  assert.notEqual(edited, recorded);
  assert.match((await run(PRINTER, script(edited))).outcome?.stopped?.reason ?? '', /ok\("lots"\) is no result/);
  const wasi = script(edited, true);
  const shim = await run(PRINTER, wasi);
  assert.match(wasi.left!.reason, /trace:\d+: ok\("lots"\) is no result/);
  assert.equal(shim.outcome?.stopped, undefined);
  assert.equal(call(shim.driver, 'greet("Ada")')?.output, '"greeted Ada"');
  assert.equal(shim.text, recorded);
  // A hole the shim answers can't wait: the CLI's run stops, saying so, and a live one goes on.
  const holed = recorded.replace('= ok(1000000)', '= ?');
  assert.match((await run(PRINTER, script(holed))).outcome?.stopped?.reason ?? '', /the WASI shim answers .*, which can't wait for an answer/);
  const asked = script(holed, true);
  const shimmed = await run(PRINTER, asked);
  assert.match(asked.left!.reason, /the WASI shim answers .*, which can't wait for an answer/);
  assert.equal(call(shimmed.driver, 'greet("Ada")')?.output, '"greeted Ada"');
  assert.equal(shimmed.text, recorded);
});

test('a replay at a hole has the lines after it ahead: the CLI\'s stops, and a live one goes on once answered', async () => {
  const holed = RECORDED.replace('imports/y.get-a(#borrow-y-2) = 10', 'imports/y.get-a(#borrow-y-2) = ?');
  // What it did, then the rest of the file: the file, with the hole noted.
  const noted = holed.replace('(#borrow-y-2) = ?', '(#borrow-y-2) = ?  // expects s32');
  const stops = script(holed);
  const stopped = await run(RESOURCE, stops);
  assert.equal(stopped.outcome?.stopped?.unanswered, true);
  assert.equal(stops.ahead().at(-1)?.kind, 'call');
  assert.equal(stopped.text, noted);
  const goes = script(holed, true);
  const waiting = await run(RESOURCE, goes);
  assert.equal(waiting.waiting?.record.label, 'imports/y.get-a(#borrow-y-2)');
  assert.equal(waiting.text, noted);
  // Answered, the replay goes on with the rest of the file, and makes all its calls.
  const answered = await waiting.answer(waiting.waiting!, '10');
  assert.equal(answered.waiting, undefined);
  assert.deepEqual(answered.outcome, { stopped: undefined, diverged: undefined, failed: undefined, callLines: goes.calls, rest: [] });
  assert.equal(goes.left, undefined);
  assert.equal(answered.text, RECORDED);
});

test('the lines of a trace write as an answers file, which reads back as the same lines and replays', async () => {
  // Without where they were written, or the fields a line leaves out.
  const unsourced = (lines: ScriptLine[]) => JSON.parse(JSON.stringify(lines.map(({ source: _, ...line }) => line)));
  for (const file of ['lend.trace', 'record.trace']) {
    const lines = parseTrace(readFileSync(`tests/fixtures/proxy-run/${file}`, 'utf8'), file);
    const text = scriptText(scriptLinesText(lines));
    assert.deepEqual(unsourced(parseScript(text, 'trace')), unsourced(lines));
    const replayed = await run(GUEST, script(text, true));
    assert.equal(replayed.outcome?.diverged, undefined, replayed.outcome?.diverged);
    assert.equal(replayed.outcome?.stopped, undefined);
  }
  // An answers file writes again as it is, but for the lines --save writes anew.
  const body = RECORDED.replace(/^\/\/!.*\n/gm, '');
  assert.equal(scriptText(scriptLinesText(parseScript(RECORDED, 'trace'))), body);
});

test('the happy path past a script\'s lines takes the level as it is when an import needs it', () => {
  let level: DefaultsLevel = 'none';
  const s = new Script([], () => level);
  const func = WIT.Func([], [WIT.Result(WIT.Null, WIT.U32)], 'func');
  const context = { canMock: () => false, fresh: () => 'unused' };
  const record = { callee: 'f', label: 'f()', args: [] } as unknown as CallRecord;
  assert.equal(s.answer(record, func, context), undefined);
  level = 'happy';
  assert.deepEqual(s.answer(record, func, context), { source: 'default', value: 'ok' });
});

test('the console\'s edit of a trace: an answer, or a hole that asks again, noting the old answer', async () => {
  const { driver } = await run(RESOURCE, script(RECORDED), Y);
  const lines: TraceLine[] = scriptOf(driver.log, { header: [] }).lines;
  const calls = driver.log.entries.filter((e): e is CallEntry => e.kind === 'call');
  const imports = calls.find((c) => c.label === 'exports.test-imports()')!;
  const getA = imports.imports.find((i) => i.record.label === 'imports/y.get-a(#borrow-y-2)')!;
  const edited = (edit: TraceEdit) => scriptText(editTrace(lines, edit));
  // The line takes the answer, which drops the happy path's note; the lines after it stay.
  assert.equal(edited({ entry: getA, value: '11' }), RECORDED.replace('imports/y.get-a(#borrow-y-2) = 10', 'imports/y.get-a(#borrow-y-2) = 11'));
  assert.equal(edited({ entry: getA, value: '?' }), RECORDED.replace('imports/y.get-a(#borrow-y-2) = 10', 'imports/y.get-a(#borrow-y-2) = ?  // was 10'));
  // Asked again, the note of the old answer is the last one's.
  const again = lines.map((line) => (line.entry === getA ? { ...line, text: 'imports/y.get-a(#borrow-y-2) = 11  // was 10' } : line));
  assert.equal(scriptText(editTrace(again, { entry: getA, value: '?' })), RECORDED.replace('imports/y.get-a(#borrow-y-2) = 10', 'imports/y.get-a(#borrow-y-2) = ?  // was 11'));
  assert.throws(() => edited({ entry: getA, value: '' }), /Expected a value after =/);
});
