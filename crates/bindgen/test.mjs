import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { parse } from '@bytecodealliance/jco';
import { createBindgen } from './index.mjs';

const { trace: { Cursor, inspect }, abi: { Session, prepare } } = await createBindgen();
// Use the samples shipped with the exact trace dependency in Cargo.lock.
const metadata = JSON.parse(execFileSync('cargo', [
  'metadata', '--locked', '--format-version', '1', '--filter-platform', 'wasm32-wasip2',
], { cwd: import.meta.dirname, encoding: 'utf8' }));
const trace = metadata.packages.find(pkg => pkg.name === 'trace');
const samples = new URL('samples/', pathToFileURL(trace.manifest_path));
const sample = name => readFileSync(new URL(name, samples), 'utf8');

function own(t, resource) {
  t.after(() => resource[Symbol.dispose]());
  return resource;
}

test('WIT dependencies match the proxy-component checkout used by Cargo', () => {
  for (const name of ['util.wit', 'recorder.wit']) {
    const vendored = new URL('wit/deps/' + name, import.meta.url);
    const upstream = new URL('../../assets/' + name, pathToFileURL(trace.manifest_path));
    assert.deepEqual(readFileSync(vendored), readFileSync(upstream), 'Regenerate ' + name + ' with npm run build:bindgen');
  }
});

for (const name of readdirSync(samples).filter(name => name.endsWith('.trace'))) {
  test(`upstream display, predecessors and cursor for ${name}`, t => {
    const text = sample(name);
    const source = text.split(/\r?\n/);
    const { observations, skipped } = inspect(text);
    const formatted = observations.map(row => {
      assert.equal(row.raw, source[row.sourceLine - 1]);
      return `${row.number} [${row.causal.join(' ')}] ${row.display}\n`;
    }).join('');
    assert.equal(formatted, sample(name.replace(/\.trace$/, '.txt')));
    if (name === 'skipped.trace') {
      assert.deepEqual(observations.map(row => row.sourceLine), [7, 9]);
      assert.deepEqual(skipped.map(d => d.sourceLine), [1, 2, 3, 4, 5, 6, 8]);
    }
    const cursor = own(t, Cursor.parse(observations.map(row => row.raw).join('\n')));
    for (const row of observations) cursor.push(row.raw);
    cursor.finish();
  });
}

const yieldLine = '{"side":{"Guest":"#task-1"},"ThreadYield":null}';

test('analysis numbers causal and additional stability edges over kept observations', t => {
  const lines = [
    '{"side":{"Guest":"#a"},"Export":{"method":"m.run","args":[]}}',
    '{"side":{"Host":"#s"},"HostWrite":{"items":"[1]"}}',
    '{"side":{"Guest":"#a"},"Read":{"end":"#s","len":1,"result":{"Copied":{"count":1,"result":"Completed"}}}}',
  ];
  const { observations } = inspect([lines[0], 'noise', ...lines.slice(1)].join('\n'));
  assert.deepEqual(observations.map(o => [o.sourceLine, [...o.causal], [...o.stability]]), [
    [1, [], []], [3, [], [1]], [4, [1, 2], []],
  ]);
  const cursor = own(t, Cursor.parse(lines.join('\n')));
  for (const i of [1, 0, 2]) cursor.push(lines[i]);
  cursor.finish();
});

test('typed effects retain repeated borrows and distinguish candidates from exact ends', () => {
  const side = { Guest: '#a' };
  const rows = [
    { side, effects: [{ Bind: '#x' }], Export: { method: 'run', args: ['#x'] } },
    { side, effects: [{ Borrow: '#x' }, { Borrow: '#x' }], Call: {
      method: 'f', subtask: '#b', args: ['#borrow-x', '#borrow-x'],
    } },
    ...['@0:1', '#s'].map(end => ({
      side, effects: [{ Writable: '#candidate' }, { Readable: '#other' }],
      Read: { end, len: 1, result: 'Blocked' },
    })),
  ];
  const { observations: [, call, raw, exact] } = inspect(rows.map(row => JSON.stringify(row)).join('\n'));
  assert.deepEqual(call.effects, [{ tag: 'borrow', val: '#x' }, { tag: 'borrow', val: '#x' }]);
  assert.deepEqual([...call.causal], [1]);
  assert.deepEqual(raw.pairs, ['#candidate']);
  assert.equal(raw.pair, undefined);
  assert.deepEqual(raw.handoffs, []);
  assert.deepEqual(exact.pairs, ['#s']);
  assert.equal(exact.pair, '#s');
  assert.deepEqual(exact.handoffs, []);
});

test('inspection distinguishes the active pair from pairs transferred in its payload', () => {
  const side = { Host: '#stream' };
  const rows = [
    { side, HostWrite: { items: '[#accepted, #remaining]' } },
    { side, effects: [{ Writable: '#accepted' }], HostDone: { count: 1, items: null, result: 'Completed' } },
    { side: { Guest: '#task' }, Callback: { source: '#stream', event: { StreamRead: { count: 1, result: 'Completed' } } } },
  ];
  const { observations } = inspect(rows.map(row => JSON.stringify(row)).join('\n'));
  assert.deepEqual(observations.map(row => row.pair), ['#stream', '#stream', '#stream']);
  assert.deepEqual(observations.map(row => row.handoffs), [[], ['#accepted'], []]);
});

test('inspection preserves u64 timing, explicit nulls and omitted fields', () => {
  const raw = '{"side":{"Guest":"#task-1"},"Ret":{"subtask":"#subtask-1","ret":null},"at":18446744073709551615,"overhead":9007199254740993,"called_at":9007199254740994,"returned_at":9007199254740995}';
  const { observations: [row, other] } = inspect(raw + '\r\n' + yieldLine);
  assert.equal(row.raw, raw);
  assert.deepEqual([row.at, row.overhead, row.calledAt, row.returnedAt],
    [18446744073709551615n, 9007199254740993n, 9007199254740994n, 9007199254740995n]);
  assert.equal(other.at, undefined);
  assert.deepEqual(other.effects, []);
  assert.deepEqual(other.side, { tag: 'guest', val: '#task-1' });
});

test('inspection diagnoses invalid rows and replay rejects them before execution', () => {
  for (const invalid of [
    'stdout', '{"ThreadYield":null}', '{"side":{"Guest":"#task-1"},"Unknown":null}',
    '{"side":{"Host":"#task-1"},"ThreadYield":null}',
    '{"side":{"Guest":"#task-1"},"effects":[{"Unknown":"#a"}],"ThreadYield":null}',
    '{"side":{"Host":"#a"},"effects":["#a"],"HostReadableDrop":null}',
    '{"side":{"Guest":"#task-1"},"ThreadYield":null,"Callback":null}',
    '{"side":{"Guest":"#task-1"},"ThreadYield":null,"ThreadYield":null}',
  ]) {
    const input = [yieldLine, invalid, yieldLine].join('\n');
    assert.deepEqual(inspect(input).skipped.map(d => d.sourceLine), [2], invalid);
    assert.throws(() => Session.replay([], false, input), /line 2/);
    assert.throws(() => Cursor.parse(input), /line 2/);
  }
  assert.throws(() => inspect('stdout'), /no observations/);
  assert.throws(() => Cursor.parse(''), /empty trace/);
});

test('cursor rejects an early delivery without consuming it and permits independent host reordering', t => {
  const lines = sample('streams.trace').trimEnd().split('\n');
  const cursor = own(t, Cursor.parse(lines.join('\n')));
  const first = lines.findIndex(line => line.includes('HostWrite'));
  const delivery = lines.findIndex(line => line.includes('"WaitableSetWaitRet":'));
  for (const row of lines.slice(0, first)) cursor.push(row);
  assert.throws(() => cursor.push(lines[delivery]), /before it/);
  assert.deepEqual(JSON.parse(cursor.next()), JSON.parse(lines[delivery]));
  assert.equal(cursor.pending(), cursor.nextOf({ tag: 'host', val: '#stream-1' }));
  assert.deepEqual(JSON.parse(cursor.pending()), JSON.parse(lines[first]));
  assert.throws(() => cursor.finish(), /ended before/);
  const sum = lines.findIndex(line => line.includes('"source":"#subtask-3"'));
  const [result] = lines.splice(sum, 1);
  lines.splice(sum - 2, 0, result); // The guest can see the sum before the stream drops.
  for (const row of lines.slice(first)) cursor.push(row);
  assert.equal(cursor.next(), undefined);
  cursor.finish();
});

test('prepare returns rewritten bytes and indexed hook metadata', async () => {
  const empty = await parse('(component)');
  assert.deepEqual(prepare(empty), { component: empty, sites: [] });
  const guest = await parse(readFileSync(new URL('../../tests/fixtures/async/pick.wat', import.meta.url), 'utf8'));
  const { component, sites } = prepare(guest);
  assert.notDeepEqual(component, guest);
  const callback = sites.find(site => site.kind === 'callback');
  assert.deepEqual(callback.functions, ['test:ready/api.callback']);
  assert.equal(callback.op, 'callback');
  assert.ok(callback.offset > 0n);
  assert.equal(callback.instance, 0);
  assert.equal(callback.definition, 0);
  assert.throws(() => prepare(new Uint8Array([0])));
});

test('inspection reads the delivered value from each form of return', () => {
  const side = { Guest: '#t' };
  const subtask = '#s';
  const lines = [
    { Ret: { subtask, ret: '1' } },
    ...['WaitableSetWaitRet', 'WaitableSetPoll', 'Callback'].map((tag, i) => ({
      [tag]: { source: subtask, event: { Subtask: { ret: String(i + 2) } } },
    })),
    { SubtaskCancel: { subtask, result: { Returned: { ret: '5' } } } },
    { SubtaskCancel: { subtask, result: 'Blocked' } },
    { Ret: { subtask, ret: null } },
    { side: { Host: '#t' }, ExportRet: { ret: '6' } },
  ];
  const { observations, skipped } = inspect(lines.map(line => JSON.stringify({ side, ...line })).join('\n'));
  assert.deepEqual(skipped, []);
  assert.deepEqual(observations.map(p => p.returnValue), ['1', '2', '3', '4', '5', undefined, undefined, '6']);
});

function begin(session) {
  const task = session.openExport();
  session.startExport(task, 'm.run', []);
  return { task, id: session.call('m.get', ['1']) };
}

test('interleaved sessions keep separate labels and preserve the accepted prefix on divergence', t => {
  const recording = own(t, Session.recordRun([], false));
  const { task, id } = begin(recording);
  const prefix = recording.snapshot();
  recording.ret(id, '2', undefined);
  recording.exportRet(task, '2');
  const text = recording.finish();
  assert.throws(() => recording.openExport(), /session finished/);

  const first = own(t, Session.replay([], false, text));
  const second = own(t, Session.replay([], false, text));
  assert.deepEqual(begin(first), { task, id });
  assert.deepEqual(begin(second), { task, id });
  assert.throws(() => first.ret(id, '3', undefined), /but the run has/);
  assert.throws(() => first.finish(), /but the run has/);
  assert.equal(first.snapshot(), prefix);
  assert.equal(JSON.parse(first.divergentEvent()).Ret.ret, '3');
  assert.equal(second.divergentEvent(), undefined);
  second.ret(id, '2', undefined);
  second.exportRet(task, '2');
  assert.equal(second.finish(), text);
});

test('replay preserves optional timing fields at full u64 precision', t => {
  const text = [
    '{"side":{"Guest":"#task-1"},"Export":{"method":"m.run","args":[]},"at":9007199254740993}',
    '{"side":{"Guest":"#task-1"},"Call":{"subtask":"#subtask-1","method":"m.get","args":["1"]}}',
    '{"side":{"Guest":"#task-1"},"Ret":{"subtask":"#subtask-1","ret":"2"},"at":9007199254741021,"overhead":0,"called_at":9007199254740997,"returned_at":9007199254741011}',
    '{"side":{"Host":"#task-1"},"ExportRet":{"ret":"2"}}',
  ].join('\n') + '\n';
  const replay = own(t, Session.replay([], false, text));
  const { task, id } = begin(replay);
  replay.ret(id, '2', { calledAt: 1n, returnedAt: 2n });
  replay.exportRet(task, '2');
  assert.equal(replay.finish(), text);
});

test('strict replay enforces the schedule and relaxed replay skips consumed chains', t => {
  const [first, second, third] = [1, 2, 3].map(n =>
    JSON.stringify({ side: { Host: `#stream-${n}` }, HostReadableDrop: null }) + '\n');
  const input = first + '\n' + second + third;
  for (const start of ['replay', 'replayPrefix']) {
    const strict = own(t, Session[start]([], false, input));
    assert.equal(strict.nextScheduled(), 1);
    strict.hostEndDrop('#stream-1', 'readable');
    assert.equal(strict.nextScheduled(), 2);
    const mismatch = /L3: schedule mismatch, expected host #stream-2: drop reader, observed host #stream-3: drop reader/;
    assert.throws(() => strict.hostEndDrop('#stream-3', 'readable'), mismatch);
    assert.equal(strict.nextScheduled(), undefined);
    assert.equal(strict.snapshot(), first);
    assert.equal(strict.divergentEvent(), third.trim());
    assert.throws(() => strict.finish(), mismatch);

    // Relaxing permits an independent chain to run first. Skip it when
    // the recorded position catches up.
    const relaxed = own(t, Session[start]([], false, input));
    relaxed.relaxReplay();
    relaxed.hostEndDrop('#stream-2', 'readable');
    assert.equal(relaxed.nextScheduled(), 1);
    relaxed.hostEndDrop('#stream-1', 'readable');
    assert.equal(relaxed.nextScheduled(), 3);
    assert.equal(relaxed.replayState(), 'checking');
    relaxed.hostEndDrop('#stream-3', 'readable');
    assert.equal(relaxed.nextScheduled(), undefined);
    assert.equal(relaxed.replayState(), start === 'replayPrefix' ? 'live' : 'checking');
    assert.equal(relaxed.finish(), second + first + third);
  }
});

test('relaxed replay retains only outstanding operations when it releases the cursor', t => {
  const rows = [
    { side: { Host: '#a' }, HostReadableDrop: null },
    { side: { Host: '#b' }, HostReadableDrop: null },
    { side: { Host: '#c' }, HostReadableDrop: null },
    { side: { Host: '#c' }, HostWritableDrop: null },
  ];
  const text = rows.map(row => JSON.stringify(row)).join('\n');
  for (const diverge of [false, true]) {
    const session = own(t, Session.replayPrefix([], false, text));
    session.relaxReplay();
    session.hostEndDrop('#b', 'readable');
    assert.equal(session.nextOnObject('#a'), undefined);
    if (diverge) session.hostEndDrop('#c', 'writable');
    else session.releaseSchedule();
    assert.equal(session.replayState(), 'released');
    assert.equal(session.nextScheduled(), undefined);
    assert.equal(session.nextOnObject('#a'), 1);
    assert.equal(session.nextOnObject('#b'), undefined);
    // A different first operation invalidates the whole chain on #c.
    assert.equal(session.nextOnObject('#c'), diverge ? undefined : 3);
    session.hostEndDrop('#a', 'readable');
    session.releaseSchedule();
    assert.equal(session.nextOnObject('#a'), undefined);
    if (!diverge) {
      session.hostEndDrop('#c', 'readable');
      assert.equal(session.nextOnObject('#c'), 4);
    }
  }
});

test('timing follows the selected host order and stays intact when a mock takes over', t => {
  const first = '{"side":{"Host":"#stream-1"},"HostReadableDrop":null,"at":10}\n';
  const second = '{"side":{"Host":"#stream-2"},"HostReadableDrop":null,"at":20}\n';
  const session = own(t, Session.replayPrefix([], false, second + first));
  session.hostEndDrop('#stream-2', 'readable');
  session.hostEndDrop('#stream-1', 'readable');
  assert.equal(session.snapshot(), second + first);
  session.hostEndDrop('#stream-3', 'readable');
  session.omitTiming();
  assert.equal(session.finish(), second + first + '{"side":{"Host":"#stream-3"},"HostReadableDrop":null}\n');
});

test('a session requires a collected export result and a fully consumed trace', t => {
  const replay = own(t, Session.replay([], false, yieldLine));
  assert.throws(() => replay.finish(), /ended before/);

  const pending = own(t, Session.recordRun([], false));
  pending.openExport();
  assert.throws(() => pending.finish(), /unfinished export/);

  // An async lift exiting still leaves its result uncollected.
  const entry = { kind: 'entry', op: 'lift', offset: 0n, functions: ['m.run'], instance: 0, definition: 0 };
  const recording = own(t, Session.recordRun([entry], false));
  recording.startExport(recording.openExport(), 'm.run', []);
  recording.before(0, 0, 0, 0, 0);
  recording.after(0, 0, 0, 0, 0, 0n);
  assert.throws(() => recording.finish(), /unfinished export/);
});

test('pair IDs stay local and stream and future labels survive a handoff to the host', async t => {
  const id = 9007199254740993n;
  const { abi: api } = await createBindgen({ pairId: (i, h) => i === 2 && h === 4 ? id : undefined });
  const session = own(t, api.Session.recordRun([], true));
  const task = session.openExport();
  session.startExport(task, 'm.make', []);
  session.openPair(id, true, undefined);
  // Looking up an unbound pair must leave the session usable.
  assert.throws(() => session.pairLabel(2, 5), /no live pair/);
  const label = session.pairLabel(2, 4);
  assert.equal(label, '#stream-1');
  assert.deepEqual(session.pairBindings(), [[label, { readable: 'guest', writable: 'guest' }]]);
  session.moveReader(label, 'out');
  assert.deepEqual(session.pairBindings(), [[label, { readable: 'out', writable: 'guest' }]]);
  session.moveReader(label, 'guest');
  assert.equal(session.dropEnd(label, 'writable'), 'guest');
  session.moveReader(label, 'out');
  assert.deepEqual(session.pairBindings(), [[label, { readable: 'out', writable: undefined }]]);
  assert.equal(session.pairLabel(2, 4), label);
  session.relateReader(label, 'guest');
  session.exportRet(task, label);
  session.hostRead(label, 2);
  session.hostDone(label, 1, '[7]', 'completed');
  assert.equal(session.dropEnd(label, 'readable'), 'out');
  assert.deepEqual(session.pairBindings(), []);
  session.hostEndDrop(label, 'readable');
  const text = session.finish();
  assert.ok(!text.includes(String(id)));
  const { observations } = inspect(text);
  assert.deepEqual(observations[1].effects, [{ tag: 'readable', val: label }]);
  assert.deepEqual([...observations[2].causal], [2]);
  assert.deepEqual([...observations[4].causal], [4]);
});

test('two guests can use the same handle for different pairs at the same time', async t => {
  const [a, b] = await Promise.all([41n, 82n].map(id => createBindgen({
    pairId: (instance, handle) => instance === 1 && handle === 2 ? id : undefined,
  })));
  const left = own(t, a.abi.Session.recordRun([], true));
  const right = own(t, b.abi.Session.recordRun([], true));
  left.openPair(41n, true, undefined);
  right.openPair(82n, false, undefined);
  assert.equal(left.pairLabel(1, 2), '#stream-1');
  assert.equal(right.pairLabel(1, 2), '#future-1');
  assert.throws(() => left.checkFree('stream-1'), /already bound/);
  right.checkFree('stream-1');
  assert.equal(left.pairLabel(1, 2), '#stream-1');
});
