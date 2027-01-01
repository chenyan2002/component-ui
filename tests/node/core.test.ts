import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { parse } from '@bytecodealliance/jco';
import { Driver } from '../../src/driver';
import { initDraft, parseArgs } from '../../src/draft';
import { formatValue } from '../../src/wave';
import { AnswerSource } from '../../src/answering';
import { abi, trace as inspector } from '../../src/bindgen';
import { timeline } from '../../src/trace-model';
import { replayTrace, TraceReplay } from '../../src/trace-replay';
import { CallLog } from '../../src/call-log';
import { CallRecord } from '../../src/call-record';
import { call, drop, ExportsContext } from '../../src/calls';
import { ComponentInstance } from '../../src/component-instance';
import { ownFunc } from '../../src/import-observer';
import { JSPI_SUPPORTED, LoadedComponent, loadComponent, withWasiShim } from '../../src/loader';
import { nodePlatform } from '../../src/platform-node';
import { describeInstance, ownedHandles, ResourceRegistry } from '../../src/resources';
import * as WIT from '../../src/wit';
import { jsonl, observations } from '../recording';
import { loadGuest, startDriver } from './guests';
import { proxyGuest } from './proxy';
import { replayStable } from './stability';

// The core runs headless in Node: no DOM, the same WASI as the browser, and imports that wait
// for an answer. Built and run by `npm run test:node`.

assert.ok(JSPI_SUPPORTED, 'run Node with --experimental-wasm-jspi');

interface Session {
  component: LoadedComponent;
  ctx: ExportsContext;
  log: CallLog;
}

// Instantiates an example; `answers` answers the imports without an implementation.
async function start(file: string, answers: AnswerSource = { answer: () => undefined }): Promise<Session> {
  const component = await loadGuest('public/' + file);
  const log = new CallLog();
  const { ctx } = await ComponentInstance.create(nodePlatform, component, log, { answers });
  return { component, ctx, log };
}

// The calls and the imports made during them, in the order they started.
function entries(log: CallLog) {
  return log.entries.flatMap((e) => (e.kind === 'call' ? [e, ...e.imports] : e.kind === 'import' ? [e] : []));
}

function records(log: CallLog): CallRecord[] {
  return entries(log).map((e) => e.record!);
}

// Each call and import with its result, e.g. `add(1, 2) -> 3`.
function lines(log: CallLog): string[] {
  return entries(log).map((e) => `${e.record!.label} ${e.status === 'error' ? '!!' : '->'} ${e.output}`);
}

// What the component wrote to stdout and stderr.
function output(log: CallLog): string {
  return log.entries.map((e) => (e.kind === 'stream' ? e.text : '')).join('');
}

// Calls the function `name`, by its jco name, of the exported interface `iface`.
function callFunc(s: Session, iface: string, name: string, args: any[]) {
  const exported = s.component.interfaces.find((i) => i._name === iface);
  assert.ok(exported, `no exported interface ${iface}`);
  return call(s.ctx, { type: 'func', iface: exported }, name, exported._fields[name], args);
}

test('an import without an implementation waits for its answer', async t => {
  const prompts: string[] = [];
  const s = await start('calculator.wasm', {
    answer: (record) => {
      prompts.push(record.label);
      return { source: 'test', value: '42' };
    },
  });
  await callFunc(s, 'docs:calculator/calculate@0.1.0', 'evalExpression', ['add', 1, 2]);
  assert.deepEqual(s.component.sites, []);
  const trace = s.ctx.abi.session.finish();
  assert.match(trace, /docs:adder\/add@0\.1\.0\.add/);
  const replay = await startDriver(t, s.component, {
    answers: { answer: () => ({ source: 'test', value: '42' }) }, check: { trace, pairs: true, guide: true },
  });
  await replay.run('docs:calculator/calculate@0.1.0.eval-expression(add, 1, 2)', '42');
  replay.abi.session.finish(); // The cursor checks every event independently of timing.
  assert.deepEqual(prompts, ['docs:adder/add@0.1.0.add(1, 2)']);
  assert.deepEqual(lines(s.log), [
    'docs:calculator/calculate@0.1.0.eval-expression(add, 1, 2) -> 42',
    'docs:adder/add@0.1.0.add(1, 2) -> 42',
  ]);
  assert.deepEqual(records(s.log), [
    {
      kind: 'export', callKind: 'func', iface: 'docs:calculator/calculate@0.1.0', func: 'eval-expression', args: ['add', '1', '2'],
      traceId: '#task-1', callee: 'docs:calculator/calculate@0.1.0.eval-expression', label: 'docs:calculator/calculate@0.1.0.eval-expression(add, 1, 2)',
    },
    {
      kind: 'import', callKind: 'func', iface: 'docs:adder/add@0.1.0', func: 'add', args: ['1', '2'],
      traceId: '#subtask-1', callee: 'docs:adder/add@0.1.0.add', label: 'docs:adder/add@0.1.0.add(1, 2)',
    },
  ]);
});

test('stdout and stderr go to the log', async () => {
  const s = await start('printer.wasm');
  const root = s.component.interfaces.find((i) => i.isRoot)!._name;
  await callFunc(s, root, 'greet', ['node']);
  await callFunc(s, root, 'warn', ['careful']);
  // The calls, among the shim's WASI calls that wrote, which the log records as the shim's answers.
  assert.deepEqual(lines(s.log).filter((line) => !line.startsWith('wasi:')), ['greet("node") -> "greeted node"', 'warn("careful") -> ']);
  assert.ok(entries(s.log).some((e) => e.kind === 'import' && e.answered?.by?.source === 'wasi'));
  assert.match(output(s.log), /Hello, node!/);
  assert.match(output(s.log), /careful/);
});

test('calls on resources are recorded with their resource and instance', async () => {
  const s = await start('resource.wasm');
  const iface = s.component.interfaces.find((i) => i._name === 'exports')!;
  const x = iface.get_resources().find((r) => r.witName === 'x')!;
  await call(s.ctx, { type: 'constructor', iface, resource: x }, 'constructor', ownFunc(x._fields, 'constructor')!, [5]);
  const [instance] = s.ctx.registry.bound(x, false);
  await call(s.ctx, { type: 'method', resource: x }, 'getA', x._fields.getA, [instance.obj]);
  drop(s.ctx, instance.id);
  assert.equal(instance.id, 'x-1');
  assert.deepEqual(records(s.log), [
    {
      kind: 'export', callKind: 'constructor', iface: 'exports', resource: 'x', func: 'constructor', args: ['5'],
      traceId: '#task-1', callee: 'new exports/x', label: 'new exports/x(5)',
    },
    // A method's instance is its first argument.
    {
      kind: 'export', callKind: 'method', iface: 'exports', resource: 'x', func: 'get-a', self: '#borrow-x-1', args: ['#borrow-x-1'],
      traceId: '#task-2', callee: 'exports/x.get-a', label: 'exports/x.get-a(#borrow-x-1)',
    },
    {
      kind: 'export', callKind: 'drop', iface: 'exports', resource: 'x', func: 'drop', self: '#x-1', args: [],
      callee: 'drop', label: 'drop #x-1',
    },
  ]);
  assert.deepEqual(lines(s.log), ['new exports/x(5) -> #x-1', 'exports/x.get-a(#borrow-x-1) -> 5', 'drop #x-1 -> dropped']);
});

test('the table\'s rows say who holds each instance, from Γ: a host object lent for a call, then the UI\'s again', () => {
  const y = WIT.Resource('y', {}, 'test:host/types@0.1.0');
  const rec = WIT.Rec();
  rec.fill(y);
  const session = abi.Session.recordRun([], false);
  const registry = new ResourceRegistry([WIT.Interface('test:host/types@0.1.0', {}, { y: rec })], session);
  // A host object the UI made, e.g. a mock, which Γ doesn't bind until it crosses.
  const obj = {};
  const instance = registry.hold(y, obj, 'new mock');
  assert.equal(instance.id, 'y-1');
  assert.deepEqual(registry.holding(instance), { status: 'held', you: true, guest: 0, lent: undefined });
  assert.equal(registry.typeName(y), 'test:host/types@0.1.0.y');
  // Passed as a borrow, it is lent to the guest until the call returns.
  const task = session.openExport();
  registry.sent([[y, obj, true]], 'exports.f(#borrow-y-1)', task);
  session.startExport(task, 'exports.f', ['#borrow-y-1']);
  assert.deepEqual(registry.holding(instance), { status: 'lent', you: true, guest: 0, lent: 'exports.f(#borrow-y-1)' });
  assert.equal(describeInstance(registry, instance), '#y-1 (from new mock; held by you; lent to the guest for exports.f(#borrow-y-1))');
  assert.deepEqual(registry.counts(), { bound: 0, lent: 1, held: 0, moved: 0, dropped: 0 });
  session.exportRet(task, undefined);
  registry.endScope(task);
  assert.equal(registry.holding(instance).status, 'held');
  assert.deepEqual(instance.history, ['lent to exports.f(#borrow-y-1)']);
  // Passed owned, it is the guest's: bound, until the guest gives it back.
  const second = session.openExport();
  registry.sent([[y, obj, false]], 'exports.g(#y-1)', second);
  session.startExport(second, 'exports.g', ['#y-1']);
  assert.deepEqual(registry.holding(instance), { status: 'bound', you: false, guest: 1, lent: undefined });
  registry.moved([[y, obj, false]], 'moved into imports.h(#y-1)');
  assert.equal(registry.holding(instance).status, 'moved');
  assert.equal(instance.fate, 'moved into imports.h(#y-1)');
  session.exportRet(second, undefined);
  session.finish();
  session[Symbol.dispose]();
});

test('only accepted readers and resources contribute effects, in WIT order', t => {
  const session = abi.Session.recordRun([], false);
  t.after(() => session[Symbol.dispose]());
  const item = WIT.Resource('item', {}, 'test:host/types');
  const rec = WIT.Rec();
  rec.fill(item);
  const registry = new ResourceRegistry([WIT.Interface('test:host/types', {}, { item: rec })], session);
  const outer = session.hostLabel(true, undefined);
  const values = [1, 2].map(() => {
    const obj = {};
    registry.hold(item, obj, 'test');
    return [{ label: session.hostLabel(false, undefined) }, obj];
  });
  registry.asyncHandleId = (_, value) => (value as { label: string }).label.slice(1);
  const list = WIT.Vec(WIT.Tuple([WIT.Future(WIT.U32), WIT.ownedOf(item)]));
  session.hostWrite(outer, formatValue(registry, list, values));
  registry.acquired(ownedHandles(list, values.slice(0, 1)), outer);
  session.hostDone(outer, 1, undefined, 'dropped');
  session.hostEndDrop(outer, 'writable');
  const [offer, done, drop] = observations(session.finish());
  assert.equal(offer.HostWrite.items, '[(#future-1, #item-1), (#future-2, #item-2)]');
  assert.equal(offer.effects, undefined);
  assert.deepEqual(done.effects, [{ Writable: '#future-1' }, { Bind: '#item-1' }]);
  assert.equal(drop.effects, undefined);
});

test('startup imports stay in the call log and destructor imports run in the drop task', async t => {
  const wat = await readFile('tests/node/fixtures/cannot-wait.wat', 'utf8');
  const driver = await Driver.start(nodePlatform, await parse(wat), { answer: () => ({ source: 'test', value: '42' }) }, {}, true);
  t.after(() => driver.abi.dispose());
  await driver.run('test:cannot-wait/api.started()', '42');
  await driver.run('new test:cannot-wait/api/r(5)', '#r-1');
  await driver.run('drop #r-1');
  const rows = driver.abi.session.finish().trim().split('\n').map(line => JSON.parse(line));
  assert.ok(rows.some(row => row.ExportRet?.ret === '#r-1'));
  const drop = rows.find(row => row.HostDrop);
  const calls = rows.filter(row => row.Call);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].Call.args, ['5']);
  assert.ok(drop?.side.Guest);
  assert.equal(calls[0].side.Guest, drop.side.Guest);
});

test('a P3 WASI import stays separate from the Preview 2 shim of the same name', async t => {
  const guest = await loadComponent(nodePlatform, await parse(`(component
    (import "wasi:clocks/monotonic-clock@0.2.9" (instance $two (export "now" (func (result u64)))))
    (import "wasi:clocks/monotonic-clock@0.3.2" (instance $three (export "now" (func (result u64)))))
    (core func $a (canon lower (func $two "now")))
    (core func $b (canon lower (func $three "now")))
    (core module $m (import "" "a" (func $a (result i64))) (import "" "b" (func $b (result i64)))
      (func (export "both") (result i64) (drop (call $a)) (call $b)))
    (core instance $i (instantiate $m (with "" (instance (export "a" (func $a)) (export "b" (func $b))))))
    (func (export "both") (result u64) (canon lift (core func $i "both"))))`));
  const clock = 'wasi:clocks/monotonic-clock@0.3.2';
  assert.deepEqual(guest.customImports, [clock]);
  assert.deepEqual(withWasiShim(guest, false).customImports, ['wasi:clocks/monotonic-clock', clock]);
  const driver = await startDriver(t, guest, {
    importCode: { [clock]: 'export function now() {return 42n}' },
  });
  await driver.run('both()', '42');
});

test('error-context is a distinct WIT handle and instrumentation rejects reserved imports', async () => {
  const guest = await loadComponent(nodePlatform, await parse('(component (import "explain" (func (param "cause" error-context))))'));
  assert.equal(guest.imports[0]._fields.explain._args[0][1], WIT.ErrorContext);
  const reserved = await parse('(component (import "proxy:abi/hooks" (instance)))');
  await assert.rejects(loadComponent(nodePlatform, reserved), /reserved for instrumentation/);
});

// Wait for a concrete jco state, without polling the trace or consuming a waitable.
async function blocked(driver: Driver, label: string, end: 'readable' | 'writable') {
  const { pairs } = driver.abi;
  while (pairs.rows().find(row => row.label === label)?.[end].status !== 'blocked') {
    await new Promise<void>(resolve => pairs.addEventListener('change', () => resolve(), { once: true }));
  }
}

test('a mock write can block before a guest read, complete partially or lose its reader', { timeout: 5000 }, async t => {
  const driver = await startDriver(t, await loadGuest('tests/fixtures/async/copies.wat'));
  const { mocks, session } = driver.abi;
  const types = [WIT.Stream(WIT.U8), WIT.U32];
  assert.equal(parseArgs(types, types.map(initDraft), driver.registry), undefined);
  assert.equal(driver.abi.pairs.size, 0);
  const seen = new Set<string>();
  for (const size of [1, 0]) {
    const stream = mocks.create(WIT.Stream(WIT.U8)).writer;
    const future = mocks.create(WIT.Future(WIT.U32)).writer;
    await assert.rejects(driver.run(`test:mock/api.take(${future.label}, ${stream.label})`), /Expected a live/);
    const run = driver.run(`test:mock/api.take(${stream.label}, ${future.label})`);
    const write = stream.write(Uint8Array.of(7, 8, 9));
    await blocked(driver, stream.label, 'writable');
    await blocked(driver, future.label, 'readable');
    const [set] = driver.abi.sets.rows();
    assert.equal(set.waiting, 1);
    assert.deepEqual(set.members, [{ label: future.label, operation: 'read', ready: false }]);
    assert.ok(!seen.has(set.label));
    seen.add(set.label);
    assert.equal(session.snapshot().split('\n').filter(line =>
      line.includes(stream.label) && line.includes('HostDone')).length, 0);
    await assert.rejects(future.drop(), /without first writing/);
    assert.deepEqual(await future.write(size), { count: 1, result: 'completed' });
    await assert.rejects(future.write(2), /already finished/);
    assert.deepEqual(await write, { count: size, result: size ? 'completed' : 'dropped' });
    if (size) {
      // The guest took one item and closed the reader before this write.
      await run;
      assert.deepEqual(await stream.write([8, 9]), { count: 0, result: 'dropped' });
      await assert.rejects(stream.write([9]), /already finished/);
    }
    await Promise.all([stream.drop(), future.drop()]);
    assert.equal(await run, undefined);
    assert.equal(driver.abi.sets.size, 0);
    assert.deepEqual(session.pairBindings(), []);
  }
  const recording = session.finish();
  await replayStable(t, driver.component, recording);
  // Start on lowering, just before wait entry, or just after delivery.
  // Collecting before the guest closes its reader preserves the copied prefix.
  const original = observations(recording);
  const start = original.findIndex(row => row.HostWrite && row.side.Host === '#stream-1');
  const wait = original.findIndex(row => 'WaitableSetWaitStart' in row);
  assert.ok(wait > 1 && wait < start);
  for (const slot of [1, wait, original.findIndex(row => row.WaitableSetWaitRet)]) {
    const moved = original.slice();
    const [event] = moved.splice(start, 1);
    moved.splice(slot, 0, event);
    const edited = jsonl(moved);
    assert.equal((await replayTrace(nodePlatform, driver.component, edited)).trim(), edited);
  }
  // A synchronous guest read makes the blocked host write ready. Its
  // completion must follow the read that transferred the first byte.
  const read = original.findIndex(row => row.Read?.end === '#stream-1');
  assert.equal(original[read]?.Read.result.Copied.count, 1);
  assert.equal(original[read + 1]?.side.Host, '#stream-1');
  assert.equal(original[read + 1]?.HostDone?.count, 1);
  assert.deepEqual(original.filter(row => row.side.Host?.startsWith('#stream') && row.HostDone)
    .map(row => row.HostDone), [
      { count: 1, items: null, result: 'Completed' },
      { count: 0, items: null, result: 'Dropped' },
      { count: 0, items: null, result: 'Dropped' },
    ]);
});

test('mock futures work in both directions and an import can return one before it is written', { timeout: 5000 }, async t => {
  const driver = await startDriver(t, await proxyGuest('p3-stream'), {
    answers: { answer: () => ({ source: 'test', value: '#future-1' }) },
  });
  const { writer } = driver.abi.mocks.create(WIT.Future(WIT.U32));
  const run = driver.run('test:p3s/api.resolve(4)', '42');
  await blocked(driver, writer.label, 'readable');
  await writer.write(42);
  await writer.drop();
  assert.equal(await run, undefined);
  assert.deepEqual(driver.abi.session.pairBindings(), []);

  // Offer the value immediately after the import returns the future.
  // The guest now reads it synchronously, without a wait. Future reads
  // carry only a result code in the ABI, so the packed count is zero.
  const recording = driver.abi.session.finish();
  await replayStable(t, driver.component, recording, 'future from import');
  const rows = observations(recording);
  const wait = rows.find(row => row.WaitableSetWaitRet);
  const [entry, call, ret, read, write, done, drop, close, returned, exit, result] = rows.filter(row =>
    !row.set && !row.WaitableJoin);
  assert.equal(close.GuestReadableDrop, '#future-1');
  assert.equal(wait.WaitableSetWaitRet.source, '#future-1');
  read.Read.result = { Copied: { count: 0, result: 'Completed' } };
  const early = jsonl([entry, call, ret, write, done, read, close, returned, exit, result, drop]);
  assert.equal((await replayStable(t, driver.component, early, 'early future write')).trim(), early);

  const other = await startDriver(t, await loadGuest('tests/fixtures/async/copies.wat'));
  await other.run('test:mock/api.make(23)', '#future-1');
  const reader = other.abi.mocks.get('#future-1', 'readable')!;
  assert.deepEqual(await reader.read(), { count: 1, items: [23], result: 'completed' });
  await assert.rejects(reader.read(), /already finished/);
  await reader.drop();
  await other.ctx.exports._util.whenIdle();
  assert.deepEqual(other.abi.session.pairBindings(), []);
  await replayStable(t, other.component, other.abi.session.finish(), 'future from export');
});

test('cancel blocked host reads and writes, retry on the same ends and replay', { timeout: 10000 }, async t => {
  const driver = await startDriver(t, await loadGuest('tests/fixtures/async/copies.wat'));
  const { mocks, session } = driver.abi;
  for (const type of [WIT.Stream(WIT.U8), WIT.Future(WIT.U32)]) {
    const { writer } = mocks.create(type);
    const { label } = writer;
    await driver.run(`test:mock/api.pass-${type.kind}(${label})`, label);
    const reader = mocks.get(label, 'readable')!;
    assert.equal(reader.cancel(), false);
    const read = reader.read(type.kind === 'stream' ? 0 : 1);
    await blocked(driver, label, 'readable');
    const queued = type.kind === 'stream' ? reader.read() : undefined;
    assert.equal(writer.cancel(), false);
    assert.equal(reader.cancel(), true);
    assert.equal(reader.cancel(), false);
    assert.deepEqual(await read, { count: 0, result: 'cancelled', items: [] });
    if (queued) {
      await blocked(driver, label, 'readable');
      assert.equal(reader.cancel(), true);
      assert.deepEqual(await queued, { count: 0, result: 'cancelled', items: [] });
    }
    const write = writer.write(type.kind === 'stream' ? [7] : 7);
    await blocked(driver, label, 'writable');
    assert.equal(writer.cancel(), true);
    assert.deepEqual(await write, { count: 0, result: 'cancelled' });
    const result = reader.read();
    const retry = writer.write(type.kind === 'stream' ? [9] : 9);
    assert.deepEqual(await retry, { count: 1, result: 'completed' });
    assert.equal(reader.cancel(), false);
    assert.deepEqual(await result, { count: 1, result: 'completed', items: [9] });
    if (type.kind === 'stream') {
      await reader.drop();
      await writer.drop();
    } else {
      await writer.drop();
      await reader.drop();
    }
  }
  const recording = session.finish();
  const rows = observations(recording);
  assert.equal(rows.filter(row => row.HostDone?.result === 'Cancelled').length, 5);
  assert.deepEqual(rows.filter(row => 'HostWritableDrop' in row).map(row => row.side.Host),
    ['#stream-1', '#future-1']);
  for (const p of timeline(inspector.inspect(recording).observations).points) {
    if (p.tag !== 'HostDone') continue;
    assert.equal(p.spans[0].start.tag, JSON.parse(p.raw).HostDone.items === null ? 'HostWrite' : 'HostRead');
  }
  assert.equal(await replayStable(t, driver.component, recording), recording);
});

test('replay a writer-first drop when the host holds both ends', { timeout: 10000 }, async t => {
  const driver = await startDriver(t, await loadGuest('tests/fixtures/async/copies.wat'));
  const { mocks, session } = driver.abi;
  const { writer } = mocks.create(WIT.Stream(WIT.U8));
  const { label } = writer;
  await driver.run(`test:mock/api.pass-stream(${label})`, label);
  await writer.drop();
  const prefix = session.snapshot();
  const last = inspector.inspect(prefix).observations.at(-1)!;
  assert.equal(last.display, 'host #stream-1: drop writer');
  const replay = new TraceReplay(prefix, { prefix: true, interactive: true });
  const resumed = await replay.create(nodePlatform, driver.component, new CallLog());
  t.after(() => resumed.abi.dispose());
  await replay.run(resumed);
  assert.equal(resumed.abi.mocks.get(label, 'writable'), undefined);
  assert.ok(resumed.abi.mocks.get(label, 'readable'));
  session.omitTiming();
  const reader = mocks.get(label, 'readable')!;
  assert.deepEqual(await reader.read(), { count: 0, result: 'dropped', items: [] });
  await reader.drop();
  const recording = session.finish();
  const rows = observations(recording, false);
  assert.deepEqual(rows[4], { side: { Host: label }, HostWritableDrop: null });
  assert.deepEqual(rows.at(-1), { side: { Host: label }, HostReadableDrop: null });
  await assert.rejects(replayTrace(nodePlatform, driver.component,
    recording.replace('HostWritableDrop', 'HostReadableDrop')), /HostRead.*No host end/);
  assert.equal(await replayStable(t, driver.component, recording), recording);
});

test('replay closing the peer of a blocked host copy', { timeout: 5000 }, async t => {
  const driver = await startDriver(t, await loadGuest('tests/fixtures/async/copies.wat'));
  const { mocks, session } = driver.abi;
  for (const [type, end] of [
    [WIT.Stream(WIT.U8), 'readable'], [WIT.Stream(WIT.U8), 'writable'], [WIT.Future(WIT.U32), 'writable'],
  ] as const) {
    const { writer } = mocks.create(type);
    const { label } = writer;
    await driver.run(`test:mock/api.pass-${type.kind}(${label})`, label);
    const reader = mocks.get(label, 'readable')!;
    const copy = end === 'readable' ? reader.read() : writer.write(type.kind === 'stream' ? [1] : 1);
    await blocked(driver, label, end);
    await (end === 'readable' ? writer : reader).drop();
    assert.equal((await copy).result, 'dropped');
    await (end === 'readable' ? reader : writer).drop();
  }
  const recording = session.finish();
  assert.equal(await replayStable(t, driver.component, recording), recording);
});

test('mock streams queue host operations and drain a returned reader', { timeout: 5000 }, async t => {
  const driver = await startDriver(t, await proxyGuest('p3-stream'));
  const { mocks, session } = driver.abi;
  const { writer } = mocks.create(WIT.Stream(WIT.U8));
  const first = writer.write([1, 2]);
  const next = writer.write([3, 4]);
  const close = writer.drop();
  assert.equal(writer.pending, 3);
  assert.doesNotMatch(session.snapshot(), /HostWrite/);
  const run = driver.run('test:p3s/api.count(#stream-1)', '10');
  await Promise.all([first, next, close, run]);
  assert.equal(writer.pending, 0);
  await assert.rejects(writer.write([5]), /closed/);
  await driver.run('test:p3s/api.produce(4)', '#stream-2');
  const reader = mocks.get('#stream-2', 'readable')!;
  await assert.rejects(reader.drain(0).next(), /positive capacity/);
  assert.deepEqual(await reader.read(0), { items: [], count: 0, result: 'completed' });
  assert.equal(reader.done, false);
  const chunks = [];
  for await (const chunk of reader.drain(2)) chunks.push(...chunk.items!);
  assert.deepEqual(chunks, [1, 2, 3, 4]);
  await reader.drop();
  await driver.run('test:p3s/api.produce(0)', '#stream-3');
  const empty = mocks.get('#stream-3', 'readable')!;
  assert.deepEqual(await empty.read(0), { items: [], count: 0, result: 'dropped' });
  await empty.drop();
  await driver.ctx.exports._util.whenIdle();
  const recording = session.finish();
  await replayStable(t, driver.component, recording);
  const trace = observations(recording);
  assert.deepEqual(trace.filter(row => row.side.Host === '#stream-1').map(row =>
    row.HostWrite?.items ?? row.HostDone?.count ?? 'drop'), ['[1, 2]', 2, '[3, 4]', 2, 'drop']);
  assert.deepEqual(session.pairBindings(), []);
});

test('passing a lifted stream back transfers the same pair without host copies', { timeout: 5000 }, async t => {
  const driver = await startDriver(t, await proxyGuest('p3-stream'));
  const { mocks, session, pairs } = driver.abi;
  await driver.run('test:p3s/api.produce(4)', '#stream-1');
  assert.deepEqual(mocks.choices(WIT.Stream(WIT.U8)), ['#stream-1']);
  assert.deepEqual(mocks.choices(WIT.Stream(WIT.U32)), []);
  assert.deepEqual(mocks.choices(WIT.Future(WIT.U8)), []);
  await assert.rejects(driver.run('test:p3s/api.count(#stream-2)'), /Expected a live/);
  assert.equal(await driver.run('test:p3s/api.count(#stream-1)', '10'), undefined);
  await driver.ctx.exports._util.whenIdle();
  assert.equal(pairs.size, 1);
  assert.ok(pairs.rows()[0].history.includes('Reader passed to guest'));
  assert.deepEqual(mocks.choices(WIT.Stream(WIT.U8)), []);
  assert.deepEqual(session.pairBindings(), []);
  const recording = session.finish();
  assert.doesNotMatch(recording, /Host(Read|Write|Done)/);
  await replayStable(t, driver.component, recording);
});

test('the host can read a stream while the import receiving it still awaits an answer', { timeout: 5000 }, async t => {
  const driver = await startDriver(t, await proxyGuest('p3-stream'));
  const run = driver.run('test:p3s/api.make(4)', '10', true);
  await blocked(driver, '#stream-1', 'writable');
  const reader = driver.abi.mocks.get('#stream-1', 'readable')!;
  const chunk = await reader.read(8);
  assert.deepEqual(chunk.items, [1, 2, 3, 4]);
  await reader.drop();
  const entry = entries(driver.log).find(e => e.kind === 'import');
  assert.ok(entry?.kind === 'import' && entry.prompt);
  assert.ok(entry.prompt.answer({ kind: 'text', text: '10' }));
  assert.equal(await run, undefined);
  assert.deepEqual(driver.abi.session.pairBindings(), []);
  await replayStable(t, driver.component, driver.abi.session.finish());
});

test('disposing the store rejects queued mock operations', async () => {
  const driver = await Driver.create(nodePlatform, await proxyGuest('p3-stream'), new CallLog(), {
    answers: { answer: () => undefined },
  });
  const { writer } = driver.abi.mocks.create(WIT.Stream(WIT.U8));
  const write = writer.write([1]);
  const drop = writer.drop();
  driver.abi.dispose();
  await assert.rejects(write, /closed/);
  await assert.rejects(drop, /closed/);
});

test('host streams and futures keep their labels when lowered into the guest', async t => {
  const bytes = await parse(await readFile('tests/fixtures/async/inputs.wat', 'utf8'));
  const driver = await Driver.start(nodePlatform, bytes, { answer: () => undefined }, {
    'test:p3/host': `export class Item {}
    export async function get(x) {
      async function* values() { yield [2 * x - 1, new Item()]; }
      return [values(), Promise.resolve(2 * x)];
    }`,
  }, true);
  t.after(() => driver.abi.dispose());
  assert.equal(driver.importType('test:p3/host.get')?.name, 'tuple<stream<tuple<u32, item>>, future<u32>>');
  await driver.run('test:p3/api.inputs(1)', '1234');
  assert.deepEqual(driver.abi.session.pairBindings(), []);
  const pairs = driver.abi.pairs.rows();
  assert.equal(pairs.length, 4);
  for (const pair of pairs) {
    assert.equal(pair.creator, 'host');
    assert.deepEqual(pair.history.slice(0, 2), ['Pair created by host', 'Reader passed to guest']);
    assert.ok(pair.history.includes('Host wrote 1 item'));
    assert.ok(pair.history.includes('Guest read 1 item'));
    assert.deepEqual(pair.writable, { holder: 'host', status: 'dropped' });
    assert.deepEqual(pair.readable, { holder: 'guest', status: 'dropped' });
  }
  const trace = driver.abi.session.finish();
  assert.match(trace, /\(#stream-1, #future-1\)/);
  await replayStable(t, driver.component, trace);
  assert.match(trace, /"end":"#future-2"/);
  const activity = timeline(inspector.inspect(trace).observations);
  assert.equal(activity.pending, false);
  assert.equal(activity.lanes.flatMap(lane => lane.spans).filter(span =>
    span.kind === 'read' && span.end?.tag === 'WaitableSetWaitRet').length, 4);
  const rows = observations(trace);
  for (const [i, label] of ['#stream-1', '#future-1', '#stream-2', '#future-2'].entries()) {
    const host = rows.filter(row => row.side.Host === label);
    assert.equal(host.length, 3);
    const item = i % 2 === 0 ? `(${i + 1}, #item-${1 + i / 2})` : String(i + 1);
    assert.deepEqual(host[0].HostWrite, { items: `[${item}]` });
    assert.deepEqual(host[1].HostDone, { count: 1, items: null, result: 'Completed' });
    assert.equal(host[2].HostWritableDrop, null);
    assert.ok(rows.indexOf(host[1]) < rows.findIndex(row => row.WaitableSetWaitRet?.source === label));
  }
  assert.deepEqual(rows.filter(r => r.GuestDrop).map(r => r.GuestDrop), ['#item-1', '#item-2']);
  assert.equal(formatValue(driver.registry, WIT.ErrorContext, 7), '#error-context-1');
});

test('blocking and callback delivery preserve host time and async resource borrows', async t => {
  const driver = await startDriver(t, await proxyGuest('p3'), {
    importCode: { 'test:p3/host': `
      export function get(x) { return new Promise(resolve => setTimeout(() => resolve(x * 10), 12)); }
      export class Counter { constructor(x) { this.n = x; } }
      export function make(x) { return new Counter(x); }
      export async function read(c) { return c.n; }
    ` },
  });
  await driver.run('test:p3/api.block(1)', '1010');
  await driver.run('test:p3/api.fetch(1)', '1010');
  await driver.run('test:p3/api.fresh(1)', '1');
  const recording = driver.abi.session.finish();
  await replayStable(t, driver.component, recording);
  const rows = recording.trim().split('\n').map(line => JSON.parse(line));
  const { points } = timeline(inspector.inspect(recording).observations);
  for (const delivery of [rows.find(r => r.Ret?.ret === '1010'), rows.find(r => r.Callback?.event.Subtask?.ret === '1010')]) {
    const span = points[rows.indexOf(delivery)].spans[0];
    assert.equal(span.start.tag, 'Call');
    assert.equal(span.hostTime, BigInt(delivery.returned_at - delivery.called_at));
    assert.equal(span.delivery, BigInt(delivery.at - delivery.returned_at));
    assert.ok(delivery.returned_at - delivery.called_at > 5_000_000);
    const previous = rows[rows.indexOf(delivery) - 1];
    assert.ok(delivery.at - previous.at - delivery.overhead > 5_000_000);
  }
  assert.deepEqual(rows.find(r => r.Call?.method.endsWith('.read')).Call.args, ['#borrow-counter-1']);
  assert.equal(rows.find(r => r.GuestDrop).GuestDrop, '#counter-1');
});

test('stream lifts and a top-level future result keep their labels through host copies', async t => {
  const driver = await startDriver(t, await proxyGuest('p3-stream'), {
    importCode: { 'test:p3s/host': `
      export async function sum(stream) {
        const chunk = await stream.read(64);
        await stream.return();
        return chunk.value.reduce((sum, item) => sum + item, 0);
      }
      export function later(n) { return Promise.resolve(n * 10); }
    ` },
  });
  await driver.run('test:p3s/api.make(4)', '10');
  const api = driver.ctx.exports['test:p3s/api'];
  // Retain the JS value for the host read while the driver records its return.
  const produce = api.produce;
  let readable: { read(size: number): Promise<{ value: Uint8Array }>; return(): Promise<unknown> } | undefined;
  api.produce = async (n: number) => readable = await produce(n);
  await driver.run('test:p3s/api.produce(4)');
  assert.ok(readable);
  assert.deepEqual(driver.abi.pairs.rows().find(pair => pair.label === '#stream-2'), {
    label: '#stream-2', type: 'stream<u8>', creator: 'guest', ended: false,
    history: ['Pair created by guest', 'Reader passed to host', 'Guest write blocked'],
    writable: { holder: 'guest', status: 'blocked' },
    readable: { holder: 'host', status: 'idle' },
  });
  assert.deepEqual((await readable.read(64)).value, Uint8Array.of(1, 2, 3, 4));
  await readable.return();
  await driver.ctx.exports._util.whenIdle();
  assert.deepEqual(driver.abi.session.pairBindings(), []);
  await driver.run('test:p3s/api.resolve(4)', '40');
  const history = driver.abi.pairs.rows().find(pair => pair.label === '#stream-2')!.history;
  assert.deepEqual(history.slice(3), [
    { description: 'Host read 4 items', value: '[1, 2, 3, 4]' },
    'Host dropped reader', 'Guest wrote 4 items (reader closed)', 'Guest dropped writer',
  ]);
  const recorded = driver.abi.session.finish();
  await replayStable(t, driver.component, recorded);
  const rows = recorded.trim().split('\n').map(line => JSON.parse(line));
  assert.deepEqual(rows.find(row => row.Call)?.Call.args, ['#stream-1']);
  assert.deepEqual(rows.filter(row => row.Write).map(row => row.Write.end), ['#stream-1', '#stream-2']);
  for (const label of ['#stream-1', '#stream-2']) {
    const host = rows.filter(row => row.side.Host === label);
    assert.deepEqual(host[0].HostRead, { capacity: 64 });
    // make drops its writer before jco delivers the four copied bytes.
    const result = label === '#stream-1' ? 'Dropped' : 'Completed';
    assert.deepEqual(host[1].HostDone, { count: 4, items: '[1, 2, 3, 4]', result });
    assert.equal(host[2].HostReadableDrop, null);
  }
  const delivery = rows.find(r => r.WaitableSetWaitRet?.event.Subtask?.ret === '#future-1');
  assert.deepEqual(delivery?.effects, [{ Writable: '#future-1' }]);
  assert.deepEqual(rows.find(r => r.side.Host === '#future-1').HostWrite, { items: '[40]' });
  const handoff = rows.find(row => row.ExportRet?.ret === '#stream-2');
  assert.deepEqual(handoff?.effects, [{ Readable: '#stream-2' }]);
});
