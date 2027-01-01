import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test, type TestContext } from 'node:test';
import { parse } from '@bytecodealliance/jco';
import { CallLog } from '../../src/call-log';
import { loadComponent, type LoadedComponent } from '../../src/loader';
import { nodePlatform } from '../../src/platform-node';
import { replayTrace, TraceReplay } from '../../src/trace-replay';
import { throughLine, withHoles } from '../../src/trace-edit';
import { jsonl, observations } from '../recording';
import { loadGuest, startDriver } from './guests';
import { proxyGuest, sample } from './proxy';
import { replayStable } from './stability';

const guest = (name: string) => loadGuest(`tests/fixtures/async/${name}.wat`);
const fixture = (name: string) => readFileSync(`tests/fixtures/async/${name}`, 'utf8');

async function runReplay(t: TestContext, component: LoadedComponent, replay: TraceReplay) {
  const driver = await replay.create(nodePlatform, component, new CallLog());
  t.after(() => driver.abi.dispose());
  await replay.run(driver);
  return driver;
}

async function relaxedReplay(t: TestContext, component: LoadedComponent, rows: unknown[]) {
  const driver = await runReplay(t, component, new TraceReplay(jsonl(rows), { relaxed: true }));
  return observations(driver.abi.session.snapshot(), false);
}

test('relaxed replay still reports guest traps', async t => {
  const component = await loadComponent(nodePlatform, await parse(`(component
    (core module $m (func (export "boom") unreachable))
    (core instance $i (instantiate $m))
    (func (export "boom") (canon lift (core func $i "boom"))))`));
  await assert.rejects(relaxedReplay(t, component, [
    { side: { Guest: '#task-1' }, Export: { method: 'boom', args: [] } },
    { side: { Host: '#task-1' }, ExportRet: { ret: null } },
  ]), /unreachable|trap/i);
});

test('relaxed replay waits for actual data when a read is scheduled before the guest write', async t => {
  const component = await loadGuest('public/wasi_http_p3.wasm');
  const original = observations(fixture('http.trace'));
  const moved = original.slice();
  moved.splice(20, 0, ...moved.splice(29, 2));
  const actual = await relaxedReplay(t, component, moved);
  const write = actual.findIndex(r => r.Write?.len === 88);
  assert.ok(write >= 0 && write < actual.findIndex(r => r.HostDone?.count === 88));
  assert.deepEqual(actual.filter(r => r.HostDone), original.filter(r => r.HostDone));
});

test('relaxed replay can use a recorded write needed before the expected export return', async t => {
  const actual = await relaxedReplay(t, await guest('copies'), [
    { side: { Guest: '#task-1' }, effects: [{ Writable: '#stream-1' }, { Writable: '#future-1' }], Export: { method: 'test:mock/api.take', args: ['#stream-1', '#future-1'] } },
    { side: { Guest: '#task-1' }, WaitableSetPoll: null },
    { side: { Guest: '#task-1' }, Read: { end: '#future-1', len: null, result: 'Blocked' } },
    { side: { Host: '#task-1' }, ExportRet: { ret: '1' } },
    { side: { Host: '#future-1' }, HostWrite: { items: '[0]' } },
    { side: { Host: '#future-1' }, HostDone: { count: 1, result: 'Completed' } },
  ]);
  assert.equal(actual.filter(row => row.HostWrite).length, 1);
  assert.equal(actual.at(-1).ExportRet.ret, '0');
});

test('cancel, retry and drop mock ends before the guest continues', async t => {
  const component = await guest('copies');
  const future = { Host: '#future-1' };
  const stream = { Host: '#stream-1' };
  const rows = [
    { side: { Guest: '#task-1' }, effects: [{ Writable: '#future-1' }], Export: { method: 'test:mock/api.pass-future', args: ['#future-1'] } },
    { side: { Guest: '#task-1' }, TaskReturn: null },
    { side: { Guest: '#task-1' }, CallbackCode: 'Exit' },
    { side: { Host: '#task-1' }, effects: [{ Readable: '#future-1' }], ExportRet: { ret: '#future-1' } },
    { side: { Guest: '#task-2' }, effects: [{ Writable: '#stream-1' }], Export: { method: 'test:mock/api.pass-stream', args: ['#stream-1'] } },
    // No promise continuation between this export and CallbackCode::Exit.
    { side: future, HostRead: { capacity: 1 } },
    { side: future, HostDone: { count: 0, items: '[]', result: 'Cancelled' } },
    { side: future, HostWrite: { items: '[7]' } },
    { side: future, HostDone: { count: 0, items: null, result: 'Cancelled' } },
    { side: future, HostWrite: { items: '[8]' } },
    { side: future, HostReadableDrop: null },
    { side: future, HostDone: { count: 0, items: null, result: 'Dropped' } },
    { side: future, HostWritableDrop: null },
    { side: stream, HostWrite: { items: '[7]' } },
    { side: stream, HostDone: { count: 0, items: null, result: 'Cancelled' } },
    { side: stream, HostWritableDrop: null },
    { side: { Guest: '#task-2' }, TaskReturn: null },
    { side: { Guest: '#task-2' }, CallbackCode: 'Exit' },
    { side: { Host: '#task-2' }, effects: [{ Readable: '#stream-1' }], ExportRet: { ret: '#stream-1' } },
    { side: stream, HostReadableDrop: null },
  ];
  const text = jsonl(rows);
  assert.equal((await replayStable(t, component, text)).trim(), text);
});

test('relaxed replay reuses each asynchronous answer once after a different guest observation', async t => {
  const component = await guest('race');
  const moved = observations(fixture('race.trace'));
  moved.splice(1, 0, { side: { Guest: '#task-1' }, WaitableSetPoll: null });
  const actual = await relaxedReplay(t, component, moved);
  const delivered = actual.filter(row => row.WaitableSetWaitRet).map(row => row.WaitableSetWaitRet);
  assert.deepEqual(Object.fromEntries(delivered.map(d => [d.source, d.event.Subtask.ret])),
    { '#subtask-1': '1010', '#subtask-2': '1020' });
  assert.equal(actual.at(-1).ExportRet.ret, delivered.map(d => d.event.Subtask.ret).join(''));
});

test('relaxed replay finds a recorded answer by method after an unobserved call', async t => {
  const component = await loadGuest('public/wasi_http_p3.wasm');
  const original = observations(fixture('http.trace'));
  const moved = original.slice();
  moved.splice(1, 0,
    { side: { Guest: '#task-1' }, Call: { subtask: '#other', method: 'unrelated', args: [] } },
    { side: { Guest: '#task-1' }, Ret: { subtask: '#other', ret: '7' } });
  const actual = await relaxedReplay(t, component, moved);
  assert.deepEqual(actual.filter(row => row.Ret), original.filter(row => row.Ret));
  assert.ok(actual.some(row => row.ExportRet?.ret === 'ok(#response-1)'));
});

test('relaxed replay does not take another receiver’s answer for the same method', async t => {
  const base = 'tests/fixtures/proxy-run/';
  const component = await loadGuest(base + 'guest.wasm');
  const rows = observations(readFileSync(base + 'lend.trace', 'utf8').replaceAll(', label: none', ''), false).slice(0, 9);
  const { side, Call } = rows[6];
  // The first get matches the method and subtask but belongs to a different counter.
  rows.splice(6, 0, { side, Call: { ...Call, args: ['#borrow-other'] } },
    { side, Ret: { subtask: Call.subtask, ret: '99' } });
  rows[8].Call.subtask = rows[9].Ret.subtask = '#subtask-4';
  const actual = await relaxedReplay(t, component, rows);
  assert.equal(actual.at(-1).ExportRet.ret, '[7, 0, 0, 0]');
});

test('JSONL replays browser HTTP reads during a constructor and drops after the export', async t => {
  const component = await loadGuest('public/wasi_http_p3.wasm');
  const text = fixture('http.trace');
  const result = await replayStable(t, component, text, 'browser HTTP');
  assert.equal(result.trim(), text.trim());
  await assert.rejects(replayTrace(nodePlatform, component, text + 'invalid\n'), /L34/);
  await assert.rejects(replayTrace(nodePlatform, component, ''), /empty trace/);
  const partial = text.replace(/^.*"HostDone".*\n/m, '');
  await assert.rejects(replayTrace(nodePlatform, component, partial), /L13: Missing HostDone for #future-1/);
});

test('replay collects ready copies and export results in the selected order', async t => {
  const component = await loadGuest('public/wasi_http_p3.wasm');
  const original = fixture('http.trace').trim().split('\n');
  // The guest has already offered the future. Start the host read in the
  // same guest turn, then collect the stream on either side of its callback.
  const moves = [
    [13, 1, 18], [12, 2, 17], [12, 2, 18], [12, 2, 21],
    [29, 1, 22], [29, 1, 24], [29, 2, 22], [29, 2, 23], [29, 2, 24], [29, 2, 28],
  ];
  for (const [start, count, slot] of moves) {
    const lines = original.slice();
    lines.splice(slot, 0, ...lines.splice(start, count));
    const moved = lines.join('\n');
    assert.equal((await replayTrace(nodePlatform, component, moved)).trim(), moved);
    const rows = observations(moved, false);
    assert.deepEqual(await relaxedReplay(t, component, rows), rows);
    if (start === 13) {
      await assert.rejects(replayTrace(nodePlatform, component, moved.replace('[ok(none)]', '[]')), /L19: .*HostDone/);
    }
  }
});

test('strict replay rejects a changed length, source or cancel count in a raw trace', async () => {
  const component = await proxyGuest('p3-stream');
  const input = sample('streams.trace');
  await assert.rejects(replayTrace(nodePlatform, component, input.replace('"len":64', '"len":63')), /L4/);
  const wrongSource = input.replace('"source":"@0:1"', '"source":"@0:91"');
  await assert.rejects(replayTrace(nodePlatform, component, wrongSource), /L10 .*Expected @0:91, ready #stream-1/);
  const wrongCancel = input.replace(/"CancelRead".*/, line => line.replace('"count":3', '"count":2'));
  await assert.rejects(replayTrace(nodePlatform, component, wrongCancel), /L142/);
});

test('strict replay checks guest order and the bytes of a scheduled stream completion', async () => {
  const component = await loadGuest('public/wasi_http_p3.wasm');
  const rows = observations(fixture('http.trace'));
  const move = (slot: number) => {
    const edited = rows.slice();
    edited.splice(slot, 0, ...edited.splice(29, 2));
    return jsonl(edited);
  };
  await assert.rejects(replayTrace(nodePlatform, component, move(20)), /L21: schedule mismatch/);
  await assert.rejects(replayTrace(nodePlatform, component, move(24).replace('routes: GET', 'edited: GET')), /L25: .*HostDone/);
  // Collect before the guest closes its writer. jco still reports all
  // 88 bytes but the pending read now completes without EOF.
  const beforeClose = move(21).replace('"result":"Dropped"', '"result":"Completed"');
  assert.equal((await replayTrace(nodePlatform, component, beforeClose)).trim(), beforeClose);
  const afterClose = move(24).replace('"result":"Dropped"', '"result":"Completed"');
  await assert.rejects(replayTrace(nodePlatform, component, afterClose), /L25: .*HostDone/);
});

test('JSONL answers pending calls by subtask in the recorded delivery order', async () => {
  const component = await guest('race');
  const text = fixture('race.trace');
  const lines = text.trim().split('\n');
  lines.splice(7, 0, ...lines.splice(10, 3));
  const untimed = jsonl(observations(text));
  for (const recording of [text, untimed, lines.join('\n').replace('10101020', '10201010')]) {
    const replayed = await replayTrace(nodePlatform, component, recording);
    assert.equal(replayed.trim(), recording.trim());
  }
});

test('poll, wait and callback each take the recorded stream when both are ready', async t => {
  const component = await guest('pick');
  assert.deepEqual(component.imports, []);
  await Promise.all(['pick', 'wait', 'callback'].map(async method => {
    const trace = fixture(method + '.trace');
    const driver = await startDriver(t, component, { check: { trace, pairs: false, guide: true } });
    await driver.run(`test:ready/api.${method}(1)`, '12');
    assert.equal(driver.abi.sets.size, 0);
    driver.abi.session.finish();
    assert.doesNotMatch(JSON.stringify(driver.log.entries), /proxy:abi/);
    assert.deepEqual([...driver.abi.sets.snapshots.values()], [[], ['@0:3', '@0:1'], ['@0:3']]);
    assert.doesNotMatch(driver.abi.session.snapshot(), /"ready"\s*:/i);
    const recovered = await replayTrace(nodePlatform, component, trace);
    const events = observations(recovered);
    const sources = events.map(e => e.WaitableSetPoll ?? e.WaitableSetWaitRet ?? e.Callback).filter(Boolean);
    assert.deepEqual(sources.map(event => event.source), ['#stream-1', '#stream-2']);
    assert.deepEqual(events.filter(row => row.WaitableJoin).map(row => [row.WaitableJoin, row.set]), [
      ['#stream-2', '#set-1'], ['#stream-1', '#set-1'], ['#stream-1', undefined], ['#stream-2', undefined],
    ]);
    assert.deepEqual(events.filter(row => row.GuestReadableDrop).map(row => row.GuestReadableDrop),
      ['#stream-1', '#stream-2']);
    const wrongSet = trace.replace('"set":"#set-1","WaitableSetPoll":null', '"set":"#other","WaitableSetPoll":null');
    await assert.rejects(replayTrace(nodePlatform, component, wrongSet), /#other/);
  }));
});

test('guided replay checks the set and source before consuming a ready event', async t => {
  const component = await guest('pick');
  const original = fixture('wait.trace');
  const cases = [
    [original.replace('"source":"@0:1"', '"source":"@0:99"'), /Expected @0:99, ready/],
    [original.replace('"#set-1","WaitableSetWaitRet"', '"#other","WaitableSetWaitRet"'), /Expected #other, got a delivery from #set-1/],
  ] as const;
  for (const [trace, message] of cases) {
    const driver = await startDriver(t, component, { check: { trace, pairs: false, guide: true } });
    await driver.run('test:ready/api.wait(1)');
    assert.match(driver.lastFailure()?.output ?? '', message);
    const [set] = driver.abi.sets.rows();
    assert.equal(set.ready, 2);
    assert.deepEqual(set.members.map(m => m.label).sort(), ['@0:1', '@0:3']);
    // Reading the table again leaves both events available.
    assert.deepEqual(driver.abi.sets.rows(), [set]);
    assert.doesNotMatch(driver.abi.session.snapshot(), /"WaitableSetWaitRet":/);
  }
});

test('relaxed replay lets jco pick when the recorded waitable is unavailable', async t => {
  const trace = fixture('wait.trace').replace('"source":"@0:1"', '"source":"@0:99"');
  const driver = await startDriver(t, await guest('pick'), { check: { trace, pairs: false, guide: 'prefer' } });
  driver.abi.session.relaxReplay();
  await driver.run('test:ready/api.wait(1)');
  assert.equal(driver.lastFailure(), undefined);
  const actual = observations(driver.abi.session.snapshot(), false);
  assert.match(actual.find(row => row.WaitableSetWaitRet).WaitableSetWaitRet.source, /^@0:[13]$/);
  assert.ok(actual.at(-1).ExportRet);
});

test('a suspended wait delivers host replies in recorded order even if they resolve in reverse', async t => {
  const check = { trace: fixture('race.trace'), pairs: true, guide: true };
  const driver = await startDriver(t, await guest('race'), { check, importCode: { 'test:p3/host': fixture('host.js') } });
  // Delivery retires the subtask binding before the guest detaches it.
  // The table must keep the name recorded at join throughout this gap.
  const delivered: string[][] = [];
  driver.abi.addEventListener('trace', () => {
    const last = driver.abi.session.snapshot().trimEnd().split('\n').at(-1);
    if (!last || !JSON.parse(last).WaitableSetWaitRet) return;
    const [set] = driver.abi.sets.rows();
    delivered.push([set.label, ...set.members.map(member => member.label)]);
  });
  const snapshots: string[][] = [];
  driver.abi.sets.addEventListener('change', () => {
    for (const set of driver.abi.sets.rows()) {
      if (set.waiting) snapshots.push(set.members.map(m => m.label));
    }
  });
  await driver.run('test:p3/api.race(101)', '10101020');
  assert.deepEqual(snapshots[0], ['#subtask-2', '#subtask-1']);
  assert.deepEqual(delivered, [['#set-1', '#subtask-2', '#subtask-1'], ['#set-1', '#subtask-2']]);
  assert.equal(driver.abi.sets.size, 0);
  driver.abi.session.finish();
});

test('stream and future labels survive transfer between components and handle reuse', async t => {
  const component = await guest('transfer');
  const call = 'test:ready/api.transfer(1)';
  const record = await startDriver(t, component);
  await record.run(call, '42');
  const trace = record.abi.session.finish();
  assert.match(trace, /"end":"#stream-1"/);
  assert.match(trace, /#future-2/);
  assert.doesNotMatch(trace, /@\d+:\d+/);
  const replay = await startDriver(t, component, { check: { trace, pairs: true, guide: true } });
  await replay.run(call, '42');
  replay.abi.session.finish(); // The cursor checks every event independently of timing.
});

test('answer metadata is valid only on pending import calls during continuation', () => {
  const full = fixture('race.trace');
  const attach = (text: string, value: string) => text.replace('{"side":{"Guest":"#task-1"},"Call"', `{"answer":${value},"side":{"Guest":"#task-1"},"Call"`);
  const pending = throughLine(full, 3);
  assert.throws(() => new TraceReplay(attach(full, '"1"'), { prefix: true }), /L3: answer belongs only/);
  assert.throws(() => new TraceReplay(attach(pending, '1'), { prefix: true }), /L3: expected a WAVE string/);
  assert.throws(() => new TraceReplay(attach(pending, '"?"')), /L3: pending Call/);
});

test('answering a pending subtask live or from saved JSONL produces the same delivery', { timeout: 5000 }, async t => {
  const text = throughLine(fixture('race.trace'), 11);
  const component = await guest('race');
  const replay = new TraceReplay(text, { prefix: true, interactive: true });
  const driver = await runReplay(t, component, replay);
  const saved = withHoles(driver.abi.session.snapshot(), driver.log);
  const rows = observations(saved);
  assert.equal(rows[2].answer, undefined);
  assert.equal(rows[3].answer, '?');
  const filled = saved.replace('"answer":"?"', '"answer":"55"');
  const resumed = new TraceReplay(filled, { prefix: true });
  const next = await runReplay(t, component, resumed);
  const result = next.abi.session.finish();
  assert.doesNotMatch(result, /"answer":/);
  assert.equal(observations(result)[11].WaitableSetWaitRet.event.Subtask.ret, '55');
  await replayTrace(nodePlatform, component, result);

  // Answer the original prompt directly and compare the entire continuation.
  const prompt = driver.log.imports().find(entry => entry.prompt)?.prompt;
  assert.ok(prompt);
  assert.ok(prompt.answer({ kind: 'text', text: '55' }));
  const { activity } = driver.ctx;
  while (activity.pending) await new Promise(resolve => activity.addEventListener('change', resolve, { once: true }));
  const live = observations(driver.abi.session.finish());
  assert.equal(live.at(-1).ExportRet.ret, '10100055');
  assert.deepEqual(live, observations(result));
});

test('a live inline reply waits for the rest of the recorded prefix', async t => {
  const replay = new TraceReplay(throughLine(fixture('race.trace'), 11), {
    prefix: true, live: { answer: () => ({ source: 'live', value: '55' }) },
  });
  const driver = await runReplay(t, await guest('race'), replay);
  assert.equal(observations(driver.abi.session.finish()).at(-1).ExportRet.ret, '10100055');
});
