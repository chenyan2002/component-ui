import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test, type TestContext } from 'node:test';
import { parse } from '@bytecodealliance/jco';
import type { TraceCheck } from '../../src/abi-instrument';
import { CallLog } from '../../src/call-log';
import { Driver } from '../../src/driver';
import { loadComponent, type LoadedComponent } from '../../src/loader';
import { nodePlatform } from '../../src/platform-node';
import { replayTrace, TraceReplay } from '../../src/trace-replay';
import { throughLine, withHoles } from '../../src/trace-edit';
import { observations } from '../recording';

const fixture = (name: string) => readFileSync(`tests/fixtures/async/${name}`, 'utf8');

test('JSONL replays browser HTTP reads during a constructor and drops after the export', async () => {
  const component = await loadComponent(nodePlatform, readFileSync('public/wasi_http_p3.wasm'));
  const text = fixture('http.trace');
  const result = await replayTrace(nodePlatform, component, text);
  assert.equal(result.trim(), text.trim());
  await assert.rejects(replayTrace(nodePlatform, component, text.replace('routes: GET', 'changed: GET')), /HostDone/);
  await assert.rejects(replayTrace(nodePlatform, component, text + 'invalid\n'), /L26/);
  await assert.rejects(replayTrace(nodePlatform, component, ''), /empty trace/);
  const partial = text.replace(/^.*"HostDone".*\n/m, '');
  await assert.rejects(replayTrace(nodePlatform, component, partial), /L11: Missing HostDone for #future-1/);
});

test('JSONL answers pending calls by subtask in the recorded delivery order', async () => {
  const component = await guest('race');
  const text = fixture('race.trace');
  const lines = text.trim().split('\n');
  [lines[4], lines[5]] = [lines[5], lines[4]];
  const untimed = observations(text).map(row => JSON.stringify(row)).join('\n');
  for (const recording of [text, untimed, lines.join('\n').replace('10101020', '10201010')]) {
    const replayed = await replayTrace(nodePlatform, component, recording);
    assert.equal(replayed.trim(), recording.trim());
  }
});

// Check actual guest observations against a recording while the host runs live.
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
    assert.equal(driver.abi.sets.size, 0);
    driver.abi.session.finish();
    assert.doesNotMatch(JSON.stringify(driver.log.entries), /proxy:abi/);
  }));
});

test('an unavailable recorded source fails before consuming another ready event', async t => {
  const trace = fixture('wait.trace').replace('"source":"@0:1"', '"source":"@0:99"');
  const driver = await start(t, await guest('pick'), { trace, pairs: false, guide: true });
  await driver.run('test:ready/api.wait(1)');
  assert.match(driver.lastFailure()?.output ?? '', /Expected @0:99, ready/);
  const [set] = driver.abi.sets.rows();
  assert.equal(set.ready, 2);
  assert.deepEqual(set.members.map(m => m.label).sort(), ['@0:1', '@0:3']);
  // Reading the table again leaves both events available.
  assert.deepEqual(driver.abi.sets.rows(), [set]);
  assert.doesNotMatch(driver.abi.session.snapshot(), /WaitableSetWait/);
});

test('a suspended wait delivers host replies in recorded order even if they resolve in reverse', async t => {
  const check = { trace: fixture('race.trace'), pairs: true, guide: true };
  const driver = await start(t, await guest('race'), check, { 'test:p3/host': fixture('host.js') });
  const snapshots: string[][] = [];
  driver.abi.sets.addEventListener('change', () => {
    for (const set of driver.abi.sets.rows()) {
      if (set.waiting) snapshots.push(set.members.map(m => m.label));
    }
  });
  await driver.run('test:p3/api.race(101)', '10101020');
  assert.deepEqual(snapshots[0], ['#subtask-2', '#subtask-1']);
  assert.equal(driver.abi.sets.size, 0);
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
  replay.abi.session.finish(); // The cursor checks every event independently of timing.
});

test('answer metadata is valid only on pending import calls during continuation', () => {
  const full = fixture('race.trace');
  const attach = (text: string, value: string) => text.replace('{"side":{"Guest":"#task-1"},"Call"', `{"answer":${value},"side":{"Guest":"#task-1"},"Call"`);
  const pending = throughLine(full, 2);
  assert.throws(() => new TraceReplay(attach(full, '"1"'), { prefix: true }), /L2: answer belongs only/);
  assert.throws(() => new TraceReplay(attach(pending, '1'), { prefix: true }), /L2: expected a WAVE string/);
  assert.throws(() => new TraceReplay(attach(pending, '"?"')), /L2: pending Call/);
});

test('a filled hole belongs to its subtask and becomes a real wait delivery', async t => {
  const text = throughLine(fixture('race.trace'), 5);
  const component = await guest('race');
  const replay = new TraceReplay(text, { prefix: true, interactive: true });
  const driver = await replay.create(nodePlatform, component, new CallLog());
  t.after(() => driver.abi.dispose());
  await replay.run(driver);
  const saved = withHoles(driver.abi.session.snapshot(), driver.log);
  const rows = observations(saved);
  assert.equal(rows[1].answer, undefined);
  assert.equal(rows[2].answer, '?');
  const filled = saved.replace('"answer":"?"', '"answer":"55"');
  const resumed = new TraceReplay(filled, { prefix: true });
  const next = await resumed.create(nodePlatform, component, new CallLog());
  t.after(() => next.abi.dispose());
  await resumed.run(next);
  const result = next.abi.session.finish();
  assert.doesNotMatch(result, /"answer":/);
  assert.equal(observations(result)[5].WaitableSetWait.event.Subtask.ret, '55');
  await replayTrace(nodePlatform, component, result);
});

test('continue after an async delivery releases the guided wait and records the live result', { timeout: 5000 }, async t => {
  const component = await guest('race');
  const recording = fixture('race.trace');
  const replay = new TraceReplay(throughLine(recording, 5), { prefix: true, interactive: true });
  const driver = await replay.create(nodePlatform, component, new CallLog());
  t.after(() => driver.abi.dispose());
  await replay.run(driver);
  const prompt = driver.log.imports().find(entry => entry.prompt)?.prompt;
  assert.ok(prompt);
  assert.ok(prompt.answer({ kind: 'text', text: '55' }));
  const { activity } = driver.ctx;
  while (activity.pending) await new Promise(resolve => activity.addEventListener('change', resolve, { once: true }));
  const result = observations(driver.abi.session.finish());
  assert.equal(result.at(-1).ExportRet.ret, '10100055');
});

test('a live inline reply waits for the rest of the recorded prefix', async t => {
  const replay = new TraceReplay(throughLine(fixture('race.trace'), 5), {
    prefix: true, live: { answer: () => ({ source: 'live', value: '55' }) },
  });
  const driver = await replay.create(nodePlatform, await guest('race'), new CallLog());
  t.after(() => driver.abi.dispose());
  await replay.run(driver);
  assert.equal(observations(driver.abi.session.finish()).at(-1).ExportRet.ret, '10100055');
});
