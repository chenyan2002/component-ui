import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test, type TestContext } from 'node:test';
import { parse } from '@bytecodealliance/jco';
import { trace as inspector } from '../../src/bindgen';
import { CallLog } from '../../src/call-log';
import { loadComponent, type LoadedComponent } from '../../src/loader';
import { nodePlatform } from '../../src/platform-node';
import { membersAt, spanTime, timeline, type Point } from '../../src/trace-model';
import { replayTrace, TraceReplay } from '../../src/trace-replay';
import { ScheduleEdits, TraceSchedule } from '../../src/trace-schedule';
import { jsonl, observations } from '../recording';
import { loadGuest } from './guests';
import { proxyFixture, proxyGuest, sample, sampleNames } from './proxy';
import { replayStable } from './stability';

function pointsOf(text: string) {
  return timeline(inspector.inspect(text).observations).points;
}

// Raw handles and recovered pair labels can give different stable intervals.
async function replayProxy(t: TestContext, guest: LoadedComponent, input: string, name: string) {
  const resolved = await replayStable(t, guest, input, 'proxy ' + name + ' (raw)');
  assert.equal(await replayStable(t, guest, resolved, 'proxy ' + name + ' (resolved)'), resolved);
  return resolved;
}

test('timeline separates callback waits from outstanding copies and tracks membership at each delivery', () => {
  const { observations } = inspector.inspect(sample('http.trace'));
  const { points, lanes } = timeline(observations);
  const wait = points[38].spans.find(span => span.kind === 'wait')!;
  assert.equal(wait.end, points[41]);
  assert.equal(points[41].spans.find(span => span.kind === 'write')?.start, points[7]);
  assert.equal(points[33].spans.length, 0); // Resume from Yield.
  assert.deepEqual([...membersAt(points, points[19])!.keys()], ['@0:6', '@0:4']);
  assert.deepEqual([...membersAt(points, points[35])!.keys()], ['@0:6', '@0:4']);
  assert.deepEqual([...membersAt(points, points[41])!.keys()], ['@0:6']);
  assert.equal(points[41].source, '@0:6');
  assert.equal(membersAt(points, points[44])!.size, 0);
  assert.equal(lanes.find(row => row.label === '#future-2')!.ends?.reader, undefined); // Raw candidate only.
  const prefix = timeline(observations.slice(0, 40));
  assert.equal(prefix.points[38].spans[0].end, undefined);
});

test('synchronous copies span entry to return and keep raw handles on the task lane', async t => {
  const input = sample('sync.trace');
  const { observations } = inspector.inspect(input);
  const { points, lanes, pending } = timeline(observations);
  assert.equal(pending, false);
  for (const [entry, result] of [[3, 5], [23, 27], [34, 39]]) {
    const start = points[entry - 1];
    const span = start.spans[0];
    assert.equal(span.start, start);
    assert.equal(span.end, points[result - 1]);
    assert.equal(span.kind, start.tag === 'ReadStart' ? 'read' : 'write');
    assert.equal(start.pair, undefined);
    assert.deepEqual(start.handoffs, []);
    assert.equal(lanes.find(lane => lane.spans.includes(span))?.label, start.side.val);
  }
  assert.deepEqual(points[2].pairs, ['#stream-1']);
  assert.deepEqual(points[33].pairs, []);
  assert.equal(points[31].spans[0].end, points[34]); // ExportRet, even with a write in progress.
  assert.equal(new TraceSchedule(points).range(points[12])!.stableMax, points.length - 1);

  // Apply the same change as proxy-component's test-p3-stream-sync target.
  const wat = proxyFixture('p3-stream/guest.wat');
  const sync = wat.replace(/(canon (?:stream|future)\.(?:read|write) .*) async /g, '$1 ');
  const guest = await loadComponent(nodePlatform, await parse(sync));
  await replayProxy(t, guest, input, 'sync');
});

test('interleaved sync copies and yields resume on their own threads', () => {
  const a = { Guest: '#a' }, b = { Guest: '#b' };
  const copy = (end: string) => ({ end, len: 1 });
  const result = { Copied: { count: 1, result: 'Completed' } };
  const rows = [
    { side: a, ReadStart: copy('#s') },
    { side: b, ReadStart: copy('#t') },
    { side: b, Read: { ...copy('#t'), result } },
    { side: a, Read: { ...copy('#s'), result } },
    { side: a, ThreadYieldStart: null },
    { side: b, ThreadYieldStart: null },
    { side: b, ThreadYield: null },
    { side: a, ThreadYield: null },
  ];
  const { observations } = inspector.inspect(rows.map((row, i) => JSON.stringify({ ...row, at: i * 1000 })).join('\n'));
  const { points, lanes, pending } = timeline(observations);
  assert.equal(pending, false);
  for (const [start, end] of [[0, 3], [1, 2], [4, 7], [5, 6]]) {
    assert.equal(points[start].spans[0].end, points[end]);
  }
  assert.equal(lanes.find(row => row.label === '#s')?.spans[0], points[0].spans[0]);
  assert.equal(spanTime(points[0].spans[0]), 'Read 3 µs');
  assert.equal(spanTime(points[4].spans[0]), 'Yield 3 µs');
  const prefix = timeline(observations.slice(0, 7));
  assert.equal(prefix.pending, true);
  assert.equal(prefix.points[4].spans[0].end, undefined);
});

test('a cancellation span ends at the ABI return even when the call stays pending', () => {
  const points = pointsOf(sample('cancel.trace'));
  for (const [call, cancel, result] of [[1, 2, 3], [8, 11, 12]]) {
    assert.equal(points[cancel].spans[0].kind, 'cancel');
    assert.equal(points[cancel].spans[0].end, points[result]);
    assert.equal(points[call].spans[0].end, points[result]);
  }
  const side = { Guest: '#t' }, subtask = '#s';
  const rows = [
    { side, Call: { subtask, method: 'm', args: [] } },
    { side, SubtaskCancelStart: subtask },
    { side, SubtaskCancel: { subtask, result: 'Blocked' } },
    { side, Callback: { source: subtask, event: 'SubtaskCancelled' } },
  ];
  const { observations } = inspector.inspect(jsonl(rows));
  const { points: blocked, pending } = timeline(observations);
  assert.equal(blocked[1].spans[0].end, blocked[2]);
  assert.equal(blocked[0].spans[0].end, blocked[3]);
  assert.equal(pending, false);
});

test('historical set membership follows rejoin, detach and implicit guest drop', () => {
  const side = { Guest: '#task-1' };
  const set = '#set-1';
  const rows = [
    { set, WaitableSetNew: null }, { set: '#set-2', WaitableSetNew: null },
    { set, WaitableJoin: '@0:1' }, { set, WaitableJoin: '@0:2' }, { set, WaitableJoin: '@0:3' },
    { set: '#set-2', WaitableJoin: '@0:1' }, { WaitableJoin: '@0:2' },
    { GuestReadableDrop: '@0:3' }, { set, WaitableSetPoll: null },
    { set: '#set-2', WaitableSetPoll: null },
  ];
  const { points } = timeline(inspector.inspect(rows.map(row => JSON.stringify({ side, ...row })).join('\n')).observations);
  assert.equal(membersAt(points, points[4])!.size, 3);
  assert.equal(membersAt(points, points[8])!.size, 0);
  assert.deepEqual([...membersAt(points, points[9])!.keys()], ['@0:1']);
});

test('timeline uses typed transfers for pair lanes and preserves causal dependencies', () => {
  const side = { Guest: '#task-1' };
  const rows = [
    { side, effects: [{ Writable: '#stream-1' }], Export: { method: 'run', args: ['some(#stream-1)', '"#future-99"'] } },
    { side, effects: [{ Readable: '#stream-1' }], Call: { subtask: '#subtask-1', method: 'host.get', args: ['#stream-1'] } },
    { side, effects: [{ Writable: '#trailers' }], Callback: { source: '#subtask-1', event: { Subtask: { ret: 'ok((#fields-1, #trailers))' } } } },
    { side: { Host: '#task-1' }, effects: [{ Readable: '#future-2' }, { Readable: '#stream-1' }], ExportRet: { ret: '(#future-2, #stream-1)' } },
    { side: { Host: '#trailers' }, HostWritableDrop: null },
  ];
  const { observations } = inspector.inspect(jsonl(rows));
  const { lanes, points } = timeline(observations);
  assert.deepEqual(lanes.map(lane => [lane.label, lane.marks.map(p => p.number)]), [
    ['#task-1', [1, 2, 3, 4]], ['#stream-1', [1, 2, 4]], ['#trailers', [3, 5]], ['#future-2', [4]],
  ]);
  assert.deepEqual(points.map(p => p.causal), observations.map(o => o.causal));
  assert.deepEqual(points[2].handoffs, ['#trailers']);
  assert.deepEqual(points[2].pairs, []);
});

test('a partial host write retries the six bytes left after the first read', async t => {
  const guest = await proxyGuest('p3-stream');
  const input = proxyFixture('p3-stream/host-write.trace');
  const resolved = await replayProxy(t, guest, input, 'host write');
  const rows = observations(resolved, false);
  assert.deepEqual(rows.filter(row => row.side.Host === '#stream-2' && row.HostDone).map(row => row.HostDone.count), [64, 6]);
  assert.equal(rows.at(-1).ExportRet.ret, '70');
});

test('recover raw proxy handles across stream and future copies, reuse and cancellation', async t => {
  const guest = await proxyGuest('p3-stream');
  const input = sample('streams.trace');
  const actual = await replayProxy(t, guest, input, 'streams');
  const events = observations(actual);
  assert.equal(events.length, 146);
  assert.deepEqual([4, 24, 72, 87].map(line => events[line - 1].Read.end),
    ['#stream-1', '#stream-2', '#future-1', '#stream-4']);
  assert.equal(events[109].Write.end, '#stream-5');
  assert.equal(events[141].CancelRead.end, '#stream-6');
  // The empty Dropped result at L61 proves closure even when the guest
  // writer at L57 has only a raw handle.
  for (const text of [input, actual]) {
    const points = pointsOf(text);
    const schedule = new TraceSchedule(points);
    const drop = schedule.range(points[61])!;
    assert.equal(drop.placement(60), 'blocked'); // Before HostDone.
    assert.equal(drop.stableMax, points.length - 1);
    // L61 stays inside a stackful wait. L123 can cross callback exit
    // only when the guest writer drop at L121 is identified.
    assert.equal(schedule.range(points[60])!.placement(59), 'conditional');
    assert.equal(schedule.range(points[122])!.placement(121), text === actual ? 'stable' : 'conditional');
    // The host transferred three items. Closing the writer preserves
    // readiness across yields and must precede CancelRead at L142.
    const writer = schedule.range(points[131])!;
    assert.equal(writer.placement(130), 'blocked');
    assert.equal(writer.placement(140), text === actual ? 'stable' : 'conditional');
    assert.equal(writer.placement(141), 'blocked');
  }
  const shifted = input.replaceAll('@0:1"', '@0:81"').replaceAll('@0:2"', '@0:17"');
  assert.equal(await replayTrace(nodePlatform, guest, shifted), actual);
});

test('an inline drop preserves an immediate reply while a callback still waits', async t => {
  const guest = await loadGuest('public/wasi_http_p3.wasm');
  const rows = observations(sample('http.trace'), false);
  // Move the idle future writer drop between get-method and its return.
  rows.splice(47, 0, ...rows.splice(32, 1));
  assert.equal(rows[46].Call.subtask, '#subtask-6');
  assert.equal(rows[47].side.Host, '#future-2');
  assert.equal(rows[48].Ret.subtask, '#subtask-6');
  const replay = new TraceReplay(jsonl(rows));
  const answers = t.mock.method(replay, 'answer');
  const driver = await replay.create(nodePlatform, guest, new CallLog());
  t.after(() => driver.abi.dispose());
  await replay.run(driver);
  const replies = new Map(answers.mock.calls.map(call => [call.arguments[0].traceId, call.result]));
  assert.equal(replies.get('#subtask-6')!.ready, undefined);
  assert.ok(replies.get('#subtask-9')!.ready); // wait-for completes at Callback.
});

test('recover HTTP pairs before handoff and preserve callback order when two members are ready', async t => {
  const guest = await loadGuest('public/wasi_http_p3.wasm');
  const input = sample('http.trace');
  const result = await replayProxy(t, guest, input, 'HTTP');
  const replay = new TraceReplay(input, { relaxed: true, onFallback: mock => assert.fail(mock.target) });
  const driver = await replay.create(nodePlatform, guest, new CallLog());
  t.after(() => driver.abi.dispose());
  assert.equal(await replay.run(driver), undefined);
  assert.equal(driver.abi.session.snapshot(), result);
  const actual = observations(result);
  assert.equal(actual.length, 152);
  const times = (text: string) => text.trim().split('\n').map(line => {
    const { at, overhead, called_at, returned_at } = JSON.parse(line);
    return [at, overhead, called_at, returned_at];
  });
  assert.deepEqual(times(result), times(input));
  assert.deepEqual(actual.filter(r => r.Write).map(r => r.Write.end),
    ['#future-1', '#stream-1', '#future-3', '#stream-2', '#future-5', '#stream-3']);
  assert.deepEqual(actual.filter(r => r.Callback?.source.startsWith('#stream') || r.Callback?.source.startsWith('#future'))
    .map(r => r.Callback.source), ['#stream-1', '#future-1', '#future-3', '#stream-2', '#future-5', '#stream-3']);
  const points = pointsOf(result);
  const schedule = new TraceSchedule(points);
  // Recovering identity lets a buffered read pass collection, but not
  // the preceding guest yield. The raw version is checked below.
  const read = schedule.range(points[26])!;
  assert.equal(read.stableMin, 21);
  assert.equal(read.placement(20), 'conditional');

  // After the guest reader closes the host can start, collect and close
  // independently. Only the idle drop can cross the next export.
  const write = points.find(p => p.tag === 'HostWrite' && p.side.val === '#future-2')!;
  const first = schedule.range(write)!;
  assert.equal(points[first.min - 1].tag, 'GuestReadableDrop');
  assert.equal(first.placement(first.min - 1), 'blocked');
  assert.equal(first.max, first.start); // Cannot cross its completion.
  const writerDrop = points.find(p => p.tag === 'HostWritableDrop' && p.side.val === '#future-2')!;
  const close = schedule.range(writerDrop)!;
  assert.equal(close.placement(47), 'stable'); // Between Call and Ret.
  const delayedDrop = close.move(46)!;
  const completion = schedule.range(write.spans[0].end!, { order: delayedDrop })!;
  assert.equal(completion.placement(45), 'conditional');
  assert.match(completion.explain(45), /Crosses Export at L47/);
  const started = first.move(first.min)!;
  assert.equal(first.placement(first.min), 'stable');
  assert.match(first.explain(first.min), /Stable · Guest reader closed at L15/);
  const done = schedule.range(write.spans[0].end!, { order: started })!;
  assert.equal(done.placement(first.min), 'blocked');
  assert.equal(done.placement(first.min + 2), 'stable');
  const collected = done.move(first.min + 2)!;
  const drop = schedule.range(writerDrop, { order: collected })!;
  assert.equal(drop.placement(first.min + 4), 'stable');
  for (const order of [collected, drop.move(first.min + 4)!]) {
    const edited = order.map(p => p.raw).join('\n');
    assert.equal((await replayTrace(nodePlatform, guest, edited)).trim(), edited);
  }
  // Both placements of the final stream completion and drop are possible.
  const rows = result.trim().split('\n');
  rows.splice(41, 0, ...rows.splice(39, 2));
  const delayed = rows.join('\n') + '\n';
  assert.equal(await replayTrace(nodePlatform, guest, delayed), delayed);
});

test('host ranges respect handoffs and flag crossing guest events even with a known later delivery', async t => {
  const points = pointsOf(sample('http.trace'));
  const schedule = new TraceSchedule(points);
  const range = schedule.range(points[26])!;
  // The discarded write to #future-2 only proves closure at HostDone.
  assert.equal(schedule.range(points[30])!.placement(29), 'conditional');
  assert.equal(schedule.range(points[32])!.stableMax, points.length - 1);
  const done = schedule.range(points[27])!;
  const drop = schedule.range(points[28])!;
  assert.equal(done.min, done.max); // Done stays between read and drop.
  // The host acquires the reader at L11. The poll misses at L20, the
  // stream callback runs at L36 and the future callback runs at L42.
  assert.equal(range.placement(10), 'blocked');
  assert.match(range.explain(10), /#future-1 handed over at L11/);
  assert.equal(range.placement(21), 'conditional'); // Raw handles cannot prove independence.
  // The nearest violated edge comes from the stream completion, after the poll.
  assert.match(range.explain(19), /Crosses Done on #stream-1 at L26/);
  assert.match(range.explain(19, points, true), /at L27$/);
  assert.equal(range.placement(19), 'conditional');
  assert.equal(range.placement(27), 'blocked');
  assert.equal(drop.placement(40), 'conditional');
  assert.equal(drop.placement(41), 'blocked');
  const delayed = drop.move(35)!;
  assert.deepEqual(delayed.slice(33, 37).map(p => p.sourceLine), [35, 36, 29, 37]);
  const cursor = inspector.Cursor.parse(points.map(p => p.raw).join('\n'));
  t.after(() => cursor[Symbol.dispose]());
  for (const point of delayed) cursor.push(point.raw);
  cursor.finish();

  const early = range.move(11)!;
  const again = schedule.range(points[26], { order: early })!;
  assert.equal(again.placement(again.start), 'conditional');
  assert.match(again.explain(again.start), /Before Done on #stream-1/);
  assert.deepEqual(again.move(range.start)?.map(p => p.number), points.map(p => p.number));
});

test('HTTP moves explain the reader drop and conflicts from earlier edits', async () => {
  const text = readFileSync('tests/fixtures/async/http.trace', 'utf8');
  const points = pointsOf(text);
  const schedule = new TraceSchedule(points);
  const writer = schedule.range(points.at(-1)!)!;
  assert.equal(writer.min, 18);
  assert.match(writer.explain(17), /Blocked · Guest reader closed at L18/);
  assert.match(writer.explain(18), /Stable · Guest reader closed at L18/);
  assert.equal(writer.stableMax, writer.max);

  const read = schedule.range(points[11])!;
  // The stream read parks. The future can finish first, but both
  // reads must start before the constructor returns.
  assert.equal(read.placement(13), 'stable');
  assert.equal(read.placement(14), 'conditional');
  assert.equal(read.placement(20), 'blocked');
  // The writer closed after transferring 88 bytes. Collection can
  // precede the callback, but must follow the close.
  const done = schedule.range(points[29])!;
  assert.equal(done.placement(21), 'blocked');
  assert.equal(done.placement(22), 'stable');
  const order = read.move(18)!;
  checkSlots('edited HTTP', schedule, order);
  const drop = schedule.range(points[32], { order })!;
  assert.ok(drop.stableMin > drop.stableMax);
  assert.match(drop.explain(31, points, true), /Another edit places L14 before its predecessor L19/);
  assert.equal(drop.min, 17); // Moving the read shifted the reader drop one column earlier.
  assert.match(drop.explain(drop.min - 1), /^Blocked/);

  // This particular conditional move still replays.
  const moved = order.map(p => p.raw).join('\n');
  assert.equal((await replayTrace(nodePlatform, await loadGuest('public/wasi_http_p3.wasm'), moved)).trim(), moved);
});

test('host ranges allow swapping fresh reads started together inside one import', async t => {
  const side = { Guest: '#task-1' };
  const labels = ['#stream-1', '#stream-2'];
  const rows = [
    { side, Export: { method: 'run', args: [] } },
    { side, effects: labels.map(Readable => ({ Readable })), Call: { subtask: '#subtask-1', method: 'receive', args: labels } },
    ...labels.map(Host => ({ side: { Host }, HostRead: { capacity: 1 } })),
    { side, Ret: { subtask: '#subtask-1', ret: '7' } },
    ...labels.flatMap(end => [
      { side, Write: { end, len: 1, result: { Copied: { count: 1, result: 'Completed' } } } },
      { side, GuestWritableDrop: end },
    ]),
    { side, TaskReturn: null },
    { side, CallbackCode: 'Exit' },
    { side: { Host: '#task-1' }, ExportRet: { ret: '7' } },
    ...labels.map((Host, i) => ({ side: { Host }, HostDone: { count: 1, items: `b"${'ab'[i]}"`, result: 'Dropped' } })),
    ...labels.map(Host => ({ side: { Host }, HostReadableDrop: null })),
  ];
  const text = jsonl(rows);
  const points = pointsOf(text);
  const read = new TraceSchedule(points).range(points[2])!;
  assert.equal(read.placement(3), 'stable');
  assert.equal(read.placement(4), 'conditional');
  await replayStable(t, await loadGuest('tests/fixtures/async/initial-reads.wat'), text);
});

test('host ranges keep warnings for drops that could wake a blocked reader', () => {
  const side = { Guest: '#task-1' };
  for (const candidates of [[], ['#stream-1'], ['#stream-1', '#stream-2']]) {
    const events = [
      { side, effects: [{ Writable: '#stream-1' }, { Writable: '#stream-2' }], Export: { method: 'm.run', args: ['#stream-1', '#stream-2'] } },
      { side, effects: candidates.map(Writable => ({ Writable })), Read: { end: '@0:1', len: 1, result: 'Blocked' } },
      { side, WaitableSetPoll: null },
      { side: { Host: '#stream-1' }, HostWritableDrop: null },
    ];
    const { points, lanes } = timeline(inspector.inspect(jsonl(events)).observations);
    const blocked = points[1];
    assert.equal(lanes.find(lane => lane.spans.includes(blocked.spans[0]))?.label, side.Guest);
    assert.deepEqual(blocked.shared, candidates);
    assert.equal(new TraceSchedule(points).range(points[3])!.placement(2), 'conditional');
  }
});

test('host ranges flag ambiguous deliveries and crossing a plain callback resume', () => {
  const guest = { Guest: '#task-1' };
  const events = [
    { side: guest, effects: [{ Writable: '#stream-1' }, { Writable: '#stream-2' }], Export: { method: 'm.run', args: ['#stream-1', '#stream-2'] } },
    { side: { Host: '#stream-1' }, HostWrite: { items: '[1]' } },
    { side: guest, Callback: null },
    { side: guest, WaitableSetPoll: null },
    { side: guest, effects: [{ Writable: '#stream-1' }, { Writable: '#stream-2' }], Callback: {
      source: '@0:1', event: { StreamRead: { count: 1, result: 'Completed' } },
    } },
  ];
  const { points } = timeline(inspector.inspect(jsonl(events)).observations);
  const range = new TraceSchedule(points).range(points[1])!;
  assert.equal(range.placement(2), 'conditional');
  assert.equal(range.placement(3), 'conditional');
  assert.equal(range.placement(4), 'blocked');
});

test('host handoffs constrain both the moving payload and its first consumer', () => {
  const text = [
    '{"side":{"Guest":"#task-1"},"Call":{"subtask":"#subtask-1","method":"m.get","args":["#stream-1"]}}',
    '{"side":{"Host":"#stream-1"},"HostRead":{"capacity":1}}',
    '{"side":{"Host":"#stream-1"},"effects":[{"Readable":"#future-1"}],"HostDone":{"count":1,"items":"[#future-1]","result":"Completed"}}',
    '{"side":{"Guest":"#task-1"},"ThreadYield":null}',
    '{"side":{"Host":"#future-1"},"HostRead":{"capacity":1}}',
  ].join('\n');
  const points = pointsOf(text);
  const schedule = new TraceSchedule(points);
  assert.equal(schedule.range(points[4])!.min, 3);
  assert.equal(schedule.range(points[2])!.max, 3); // Done can cross the yield, up to the future read.
  assert.deepEqual([...points[4].causal], [3]);
});

test('a host writer can run before its reader is delivered by an import', () => {
  const text = [
    '{"side":{"Guest":"#task-1"},"Call":{"subtask":"#subtask-1","method":"m.get","args":[]}}',
    '{"side":{"Guest":"#task-1"},"effects":[{"Writable":"#stream-1"}],"Ret":{"subtask":"#subtask-1","ret":"#stream-1"}}',
    '{"side":{"Host":"#stream-1"},"HostWrite":{"items":"[1]"}}',
  ].join('\n');
  const points = pointsOf(text);
  const range = new TraceSchedule(points).range(points[2])!;
  assert.equal(range.placement(1), 'conditional');
  assert.match(range.explain(1), /Crosses Result at L2/);
});

test('undo and reset keep the original dependencies across edits', () => {
  const points = pointsOf(sample('http.trace'));
  const edits = new ScheduleEdits(points);
  const read = edits.range(26)!;
  assert.equal(read.placement(19), 'conditional');
  assert.ok(edits.move(read, 19));
  const drop = edits.range(28)!;
  assert.ok(drop.stableMin > drop.stableMax);
  assert.ok(edits.move(drop, 35));
  assert.equal(edits.undo(35, false), 28);
  assert.equal(edits.range(19)!.placement(19), 'conditional');
  assert.equal(edits.range(19)!.placement(26), 'stable');
  assert.equal(edits.undo(19, true), 26);
  assert.equal(edits.edited, false);
  assert.equal(edits.range(28)!.placement(28), 'stable');
});

// Check every insertion directly against the original edges, even after
// an earlier edit moved an unrelated event across a stability boundary.
function checkSlots(name: string, schedule: TraceSchedule, order: Point[]) {
  for (const point of order) {
    if (point.side.tag === 'guest' || point.tag === 'ExportRet') {
      assert.equal(schedule.range(point, { order }), undefined);
      continue;
    }
    const range = schedule.range(point, { order })!;
    assert.equal(range.move(-1), undefined);
    assert.equal(range.move(order.length), undefined);
    for (let slot = 0; slot < order.length; slot++) {
      const proposed = order.filter(p => p !== point);
      proposed.splice(slot, 0, point);
      const positions = new Map(proposed.map((p, i) => [p.number, i]));
      const respects = (edges: 'causal' | 'stability') =>
        proposed.every((p, i) => p[edges].every(n => positions.get(n)! < i));
      const expected = !respects('causal') ? 'blocked' : respects('stability') ? 'stable' : 'conditional';
      assert.equal(range.placement(slot), expected, `${name} L${point.number} to slot ${slot}`);
      assert.deepEqual(range.move(slot), expected === 'blocked' ? undefined : proposed);
    }
  }
}

test('every slot agrees with the original edges for each upstream sample', () => {
  for (const name of sampleNames) {
    const points = pointsOf(sample(name));
    checkSlots(name, new TraceSchedule(points), points);
  }
});
