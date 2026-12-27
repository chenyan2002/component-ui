import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test, type TestContext } from 'node:test';
import { parse } from '@bytecodealliance/jco';
import type { TraceCheck } from '../../src/abi-instrument';
import { CallLine, parseScript, Script, ScriptLine, scriptLinesText, scriptOf, scriptText } from '../../src/answers';
import { DefaultsLevel } from '../../src/answering';
import { CallEntry, CallLog, ImportEntry } from '../../src/call-log';
import { CallRecord } from '../../src/call-record';
import { Driver } from '../../src/driver';
import { loadComponent, type LoadedComponent } from '../../src/loader';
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
  assert.ok(RECORDED.endsWith(`drop #y-6\n${LAST_CALL}`), RECORDED);
  const edits: Array<[string, RegExp, RegExp]> = [
    // An import the file lacks, the next line being another.
    [RECORDED.replace(/^imports\/y\.set-a\(#borrow-y-1, 20\)\n/m, ''), /trace:\d+: the answer is for imports\/y\.get-a, but the guest called imports\/y\.set-a/, /^imports\/y\.get-a\(#borrow-y-1\) = 20$/],
    // A drop the file lacks.
    [RECORDED.replace(/^drop #y-2\n/m, ''), /trace:\d+: the guest dropped #y-2, but the file has the answer for new imports\/y here/, /^new imports\/y\(1\) = #y-3$/],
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
  const typed = script(RECORDED.replace('imports/y.get-a(#borrow-y-1) = 10', 'imports/y.get-a(#borrow-y-1) = "ten"'), true);
  const wrong = await run(RESOURCE, typed);
  assert.match(typed.left!.reason, /trace:\d+: "ten" is no s32/);
  assert.equal(wrong.waiting?.record.label, 'imports/y.get-a(#borrow-y-1)');
  assert.ok(wrong.text.endsWith('imports/y.get-a(#borrow-y-1) = ?  // expects s32\n'), wrong.text);
});

test('a replay that ignores the arguments of imports answers the guest\'s calls with the lines of the same imports', async () => {
  const edits: Array<[string, RegExp]> = [
    [RECORDED.replace('imports/y.set-a(#borrow-y-1, 20)', 'imports/y.set-a(#borrow-y-1, 99)'),
      /trace:\d+: the answer is for imports\/y\.set-a\(#borrow-y-1, 99\), but the guest called imports\/y\.set-a\(#borrow-y-1, 20\)/],
    // Drops are ignored: other, missing or extra ones.
    [RECORDED.replace(/^drop #y-2$/m, 'drop #y-9'), /trace:\d+: the guest dropped #y-2, but the file has drop #y-9 here/],
    [RECORDED.replace(/^drop #y-2\n/m, ''), /trace:\d+: the guest dropped #y-2, but the file has the answer for new imports\/y here/],
    [RECORDED.replace(/^drop #y-2\n/m, 'drop #y-2\ndrop #y-1\n'), /trace:\d+: the guest called new imports\/y\(1\), but the file has it drop #y-1 here/],
    [RECORDED.replace(/^drop #y-6\n/m, 'drop #y-6\ndrop #y-8\n'), /trace:\d+: the guest didn't drop #y-8 before the next call, drop #x-1/],
  ];
  for (const [edited, reason] of edits) {
    assert.notEqual(edited, RECORDED);
    const checked = await run(RESOURCE, script(edited), Y);
    assert.match(checked.outcome!.stopped?.reason ?? checked.outcome!.diverged ?? '', reason);
    // The run, and so its trace, has the guest's arguments, live or not; the setting is read as
    // the import is answered.
    let ignore = false;
    for (const s of [new Script(parseScript(edited, 'trace'), 'happy', false, true), new Script(parseScript(edited, 'trace'), 'happy', true, () => ignore)]) {
      ignore = true;
      const ignored = await run(RESOURCE, s, Y);
      assert.equal(ignored.outcome!.diverged, undefined);
      assert.equal(ignored.outcome!.stopped, undefined);
      assert.equal(s.left, undefined);
      assert.equal(ignored.text, RECORDED);
    }
  }
  // Another import still differs.
  const other = RECORDED.replace('imports/y.set-a(#borrow-y-1, 20)', 'imports/y.get-a(#borrow-y-1) = 1');
  const differs = await run(RESOURCE, new Script(parseScript(other, 'trace'), 'happy', false, true), Y);
  assert.match(differs.outcome!.stopped?.reason ?? '', /the answer is for imports\/y\.get-a, but the guest called imports\/y\.set-a/);
});

test('a live replay uses a fresh label when the constructor answer is invalid', async () => {
  // A new mock takes a fresh label in its place; past the trace, the guest waits for an s32.
  const constructs = script(RECORDED.replace('new imports/y(10) = #y-1', 'new imports/y(10) = 5'), true);
  const constructed = await run(RESOURCE, constructs);
  assert.match(constructs.left!.reason, /trace:\d+: 5 is no new y/);
  assert.equal(constructed.waiting?.record.label, 'imports/y.get-a(#borrow-y-1)');
  assert.match(constructed.text, /^new imports\/y\(10\) = #y-1\nimports\/y\.get-a\(#borrow-y-1\) = \? /m);
});

test('strict replay stops and live replay falls back to the WASI shim', async (t) => {
  const printer = readFileSync('public/printer.wasm');
  const greeting = 'greet("Ada")';
  const recorded = (await run(printer, new Script([], 'happy'), {}, [{ text: greeting }])).text;
  const cases = [
    { name: 'invalid WASI answer', value: 'ok("lots")', reason: /trace:\d+: ok\("lots"\) is no result/ },
    { name: 'unanswered WASI import', value: '?', reason: /the WASI shim answers .*, which can't wait for an answer/ },
  ];
  for (const { name, value, reason } of cases) {
    await t.test(name, async () => {
      const edited = recorded.replace('= ok(1000000)', `= ${value}`);
      assert.notEqual(edited, recorded);
      const strict = await run(printer, script(edited));
      assert.match(strict.outcome?.stopped?.reason ?? '', reason);
      const live = script(edited, true);
      const shim = await run(printer, live);
      assert.match(live.left?.reason ?? '', reason);
      assert.equal(shim.outcome?.stopped, undefined);
      assert.equal(call(shim.driver, greeting)?.output, '"greeted Ada"');
      assert.equal(shim.text, recorded);
    });
  }
});

test('a replay at a hole has the lines after it ahead: the CLI\'s stops, and a live one goes on once answered', async () => {
  const holed = RECORDED.replace('imports/y.get-a(#borrow-y-1) = 10', 'imports/y.get-a(#borrow-y-1) = ?');
  // What it did, then the rest of the file: the file, with the hole noted.
  const noted = holed.replace('(#borrow-y-1) = ?', '(#borrow-y-1) = ?  // expects s32');
  const stops = script(holed);
  const stopped = await run(RESOURCE, stops);
  assert.equal(stopped.outcome?.stopped?.unanswered, true);
  assert.equal(stops.ahead().at(-1)?.kind, 'call');
  assert.equal(stopped.text, noted);
  const goes = script(holed, true);
  const waiting = await run(RESOURCE, goes);
  assert.equal(waiting.waiting?.record.label, 'imports/y.get-a(#borrow-y-1)');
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
  const func = WIT.Func([], WIT.Result(WIT.Null, WIT.U32), 'func');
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
  const getA = imports.imports.find((i) => i.record.label === 'imports/y.get-a(#borrow-y-1)')!;
  const edited = (edit: TraceEdit) => scriptText(editTrace(lines, edit));
  // The line takes the answer, which drops the happy path's note; the lines after it stay.
  assert.equal(edited({ entry: getA, value: '11' }), RECORDED.replace('imports/y.get-a(#borrow-y-1) = 10', 'imports/y.get-a(#borrow-y-1) = 11'));
  assert.equal(edited({ entry: getA, value: '?' }), RECORDED.replace('imports/y.get-a(#borrow-y-1) = 10', 'imports/y.get-a(#borrow-y-1) = ?  // was 10'));
  // Asked again, the note of the old answer is the last one's.
  const again = lines.map((line) => (line.entry === getA ? { ...line, text: 'imports/y.get-a(#borrow-y-1) = 11  // was 10' } : line));
  assert.equal(scriptText(editTrace(again, { entry: getA, value: '?' })), RECORDED.replace('imports/y.get-a(#borrow-y-1) = 10', 'imports/y.get-a(#borrow-y-1) = ?  // was 11'));
  assert.throws(() => edited({ entry: getA, value: '' }), /Expected a value after =/);
});

// Check actual guest observations against a recording while the host runs live.
const fixture = (name: string) => readFileSync(`tests/fixtures/async/${name}`, 'utf8');
async function guest(name: string) {
  return loadComponent(nodePlatform, await parse(fixture(name + '.wat')));
}

async function start(t: TestContext, component: LoadedComponent, check?: TraceCheck, importCode = {}) {
  const driver = await Driver.create(nodePlatform, component, new CallLog(), {
    answers: { answer: () => undefined }, check, importCode,
  });
  t.after(() => driver.abi.dispose());
  return driver;
}

test('poll, wait and callback each take the recorded stream when both are ready', async t => {
  const component = await guest('pick');
  assert.deepEqual(component.imports, []);
  await Promise.all(['pick', 'wait', 'callback'].map(async method => {
    const trace = fixture(method + '.trace');
    const driver = await start(t, component, { trace, pairs: false, guide: true });
    await driver.run(`test:ready/api.${method}(1)`, '12');
    driver.abi.session.finish();
    assert.doesNotMatch(JSON.stringify(driver.log.entries), /proxy:abi/);
  }));
});

test('an unavailable recorded source fails before consuming another ready event', async t => {
  const trace = fixture('wait.trace').replace('"source":"@0:1"', '"source":"@0:99"');
  const driver = await start(t, await guest('pick'), { trace, pairs: false, guide: true });
  await driver.run('test:ready/api.wait(1)');
  assert.match(driver.lastFailure()?.output ?? '', /Expected @0:99, ready/);
  assert.doesNotMatch(driver.abi.session.snapshot(), /WaitableSetWait/);
});

test('a suspended wait delivers host replies in recorded order even if they resolve in reverse', async t => {
  const check = { trace: fixture('race.trace'), pairs: true, guide: true };
  const driver = await start(t, await guest('race'), check, { 'test:p3/host': fixture('host.js') });
  await driver.run('test:p3/api.race(101)', '10101020');
  driver.abi.session.finish();
});

test('stream and future labels survive transfer between components and handle reuse', async t => {
  const component = await guest('transfer');
  const call = 'test:ready/api.transfer(1)';
  const record = await start(t, component);
  await record.run(call, '42');
  const trace = record.abi.session.finish();
  assert.match(trace, /"end":"#stream-1"/);
  assert.match(trace, /#future-2/);
  assert.doesNotMatch(trace, /@\d+:\d+/);
  const replay = await start(t, component, { trace, pairs: true, guide: true });
  await replay.run(call, '42');
  assert.equal(replay.abi.session.finish(), trace);
});
