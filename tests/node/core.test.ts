import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { parse } from '@bytecodealliance/jco';
import { Driver } from '../../src/driver';
import { initDraft, parseArgs } from '../../src/draft';
import { formatValue } from '../../src/wave';
import { AnswerSource } from '../../src/answering';
import { abi, trace as inspector } from '../../src/bindgen';
import { membersAt, timeline } from '../../src/trace-model';
import { ScheduleEdits, TraceSchedule } from '../../src/trace-schedule';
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
import { observations } from '../recording';

// The core runs headless in Node: no DOM, the same WASI as the browser, and imports that wait
// for an answer. Built and run by `npm run test:node`.

// A cold Cargo cache can require downloads. Resolve the fixtures once before test timers start.
const proxyRoot = findProxyRoot();

interface Session {
  component: LoadedComponent;
  ctx: ExportsContext;
  log: CallLog;
}

// Instantiates an example; `answers` answers the imports without an implementation.
async function start(file: string, answers: AnswerSource = { answer: () => undefined }): Promise<Session> {
  const component = await loadComponent(nodePlatform, await readFile(resolve('public', file)));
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

test('JSPI is available', () => {
  assert.ok(JSPI_SUPPORTED, 'run Node with --experimental-wasm-jspi');
});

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
  const replay = await Driver.create(nodePlatform, s.component, new CallLog(), {
    answers: { answer: () => ({ source: 'test', value: '42' }) }, check: { trace, pairs: true, guide: true },
  });
  t.after(() => replay.abi.dispose());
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
  const driver = await Driver.create(nodePlatform, guest, new CallLog(), {
    answers: { answer: () => undefined }, importCode: { [clock]: 'export function now() {return 42n}' },
  });
  t.after(() => driver.abi.dispose());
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
  const bytes = await parse(await readFile('tests/fixtures/async/copies.wat', 'utf8'));
  const driver = await Driver.start(nodePlatform, bytes, { answer: () => undefined }, {}, true);
  t.after(() => driver.abi.dispose());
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
  await replayTrace(nodePlatform, driver.component, recording);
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
    const edited = moved.map(row => JSON.stringify(row)).join('\n');
    assert.equal((await replayTrace(nodePlatform, driver.component, edited)).trim(), edited);
  }
  const trace = recording.trim().split('\n').map(line => JSON.parse(line));
  // A synchronous guest read makes the blocked host write ready. Its
  // completion must follow the read that transferred the first byte.
  const read = trace.findIndex(row => row.Read?.end === '#stream-1');
  assert.equal(trace[read]?.Read.result.Copied.count, 1);
  assert.equal(trace[read + 1]?.side.Host, '#stream-1');
  assert.equal(trace[read + 1]?.HostDone?.count, 1);
  assert.deepEqual(trace.filter(row => row.side.Host?.startsWith('#stream') && row.HostDone)
    .map(row => row.HostDone), [
      { count: 1, items: null, result: 'Completed' },
      { count: 0, items: null, result: 'Dropped' },
      { count: 0, items: null, result: 'Dropped' },
    ]);
});

test('mock futures work in both directions and an import can return one before it is written', { timeout: 5000 }, async t => {
  const driver = await Driver.create(nodePlatform, await proxyGuest('p3-stream'), new CallLog(), {
    answers: { answer: () => ({ source: 'test', value: '#future-1' }) },
  });
  t.after(() => driver.abi.dispose());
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
  const rows = observations(driver.abi.session.finish());
  const wait = rows.find(row => row.WaitableSetWaitRet);
  const [entry, call, ret, read, write, done, drop, close, returned, exit, result] = rows.filter(row =>
    !row.set && !row.WaitableJoin);
  assert.equal(close.GuestReadableDrop, '#future-1');
  assert.equal(wait.WaitableSetWaitRet.source, '#future-1');
  read.Read.result = { Copied: { count: 0, result: 'Completed' } };
  const early = [entry, call, ret, write, done, read, close, returned, exit, result, drop].map(row => JSON.stringify(row)).join('\n');
  assert.equal((await replayTrace(nodePlatform, driver.component, early)).trim(), early);

  const bytes = await parse(await readFile('tests/fixtures/async/copies.wat', 'utf8'));
  const other = await Driver.start(nodePlatform, bytes, { answer: () => undefined }, {}, true);
  t.after(() => other.abi.dispose());
  await other.run('test:mock/api.make(23)', '#future-1');
  const reader = other.abi.mocks.get('#future-1', 'readable')!;
  assert.deepEqual(await reader.read(), { count: 1, items: [23], result: 'completed' });
  await assert.rejects(reader.read(), /already finished/);
  await reader.drop();
  await other.ctx.exports._util.whenIdle();
  assert.deepEqual(other.abi.session.pairBindings(), []);
});

test('cancel blocked host reads and writes, retry on the same ends and replay', { timeout: 10000 }, async t => {
  const bytes = await parse(await readFile('tests/fixtures/async/copies.wat', 'utf8'));
  const driver = await Driver.start(nodePlatform, bytes, { answer: () => undefined }, {}, true);
  t.after(() => driver.abi.dispose());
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
  assert.equal(observations(recording).filter(row => row.HostDone?.result === 'Cancelled').length, 5);
  assert.deepEqual(observations(recording).filter(row => 'HostWritableDrop' in row).map(row => row.side.Host),
    ['#stream-1', '#future-1']);
  for (const p of timeline(inspector.inspect(recording).observations).points) {
    if (p.tag !== 'HostDone') continue;
    assert.equal(p.spans[0].start.tag, JSON.parse(p.raw).HostDone.items === null ? 'HostWrite' : 'HostRead');
  }
  assert.equal(await replayTrace(nodePlatform, driver.component, recording), recording);
});

test('replay a writer-first drop when the host holds both ends', { timeout: 10000 }, async t => {
  const bytes = await parse(await readFile('tests/fixtures/async/copies.wat', 'utf8'));
  const driver = await Driver.start(nodePlatform, bytes, { answer: () => undefined }, {}, true);
  t.after(() => driver.abi.dispose());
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
  assert.equal(await replayTrace(nodePlatform, driver.component, recording), recording);
});

test('replay closing the peer of a blocked host copy', { timeout: 5000 }, async t => {
  const bytes = await parse(await readFile('tests/fixtures/async/copies.wat', 'utf8'));
  const driver = await Driver.start(nodePlatform, bytes, { answer: () => undefined }, {}, true);
  t.after(() => driver.abi.dispose());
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
  assert.equal(await replayTrace(nodePlatform, driver.component, recording), recording);
});

test('mock streams queue host operations and drain a returned reader', { timeout: 5000 }, async t => {
  const driver = await Driver.create(nodePlatform, await proxyGuest('p3-stream'), new CallLog(), {
    answers: { answer: () => undefined },
  });
  t.after(() => driver.abi.dispose());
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
  await replayTrace(nodePlatform, driver.component, recording);
  const trace = recording.trim().split('\n').map(line => JSON.parse(line));
  assert.deepEqual(trace.filter(row => row.side.Host === '#stream-1').map(row =>
    row.HostWrite?.items ?? row.HostDone?.count ?? 'drop'), ['[1, 2]', 2, '[3, 4]', 2, 'drop']);
  assert.deepEqual(session.pairBindings(), []);
});

test('passing a lifted stream back transfers the same pair without host copies', { timeout: 5000 }, async t => {
  const driver = await Driver.create(nodePlatform, await proxyGuest('p3-stream'), new CallLog(), {
    answers: { answer: () => undefined },
  });
  t.after(() => driver.abi.dispose());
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
  await replayTrace(nodePlatform, driver.component, recording);
});

test('the host can read a stream while the import receiving it still awaits an answer', { timeout: 5000 }, async t => {
  const driver = await Driver.create(nodePlatform, await proxyGuest('p3-stream'), new CallLog(), {
    answers: { answer: () => undefined },
  });
  t.after(() => driver.abi.dispose());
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
  await replayTrace(nodePlatform, driver.component, driver.abi.session.finish());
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

test('timeline separates callback waits from outstanding copies and tracks membership at each delivery', async () => {
  const { observations } = inspector.inspect(await proxyRecording('http'));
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
  const { observations } = inspector.inspect(rows.map(row => JSON.stringify(row)).join('\n'));
  const { lanes, points } = timeline(observations);
  assert.deepEqual(lanes.map(lane => [lane.label, lane.marks.map(p => p.number)]), [
    ['#task-1', [1, 2, 3, 4]], ['#stream-1', [1, 2, 4]], ['#trailers', [3, 5]], ['#future-2', [4]],
  ]);
  assert.deepEqual(points.map(p => p.causal), observations.map(o => o.causal));
  assert.deepEqual(points[2].handoffs, ['#trailers']);
  assert.deepEqual(points[2].pairs, []);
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
  await replayTrace(nodePlatform, driver.component, trace);
  assert.match(trace, /"end":"#future-2"/);
  const activity = timeline(inspector.inspect(trace).observations);
  assert.equal(activity.pending, false);
  assert.equal(activity.lanes.flatMap(lane => lane.spans).filter(span =>
    span.kind === 'read' && span.end?.tag === 'WaitableSetWaitRet').length, 4);
  const rows = trace.trim().split('\n').map(line => JSON.parse(line));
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

function findProxyRoot() {
  const metadata = JSON.parse(execFileSync('cargo', [
    'metadata', '--manifest-path', 'crates/bindgen/Cargo.toml', '--format-version', '1',
    '--locked', '--filter-platform', 'wasm32-wasip2',
  ], { encoding: 'utf8' }));
  const proxy = metadata.packages.find((pkg: { name: string }) => pkg.name === 'abi-proxy');
  return new URL('../../', pathToFileURL(proxy.manifest_path));
}

async function proxyGuest(name: string) {
  const path = new URL(`tests/fixtures/${name}/guest.wat`, proxyRoot);
  return loadComponent(nodePlatform, await parse(await readFile(path, 'utf8')));
}

function proxyRecording(name: string) {
  return readFile(new URL(`crates/trace/samples/${name}.trace`, proxyRoot), 'utf8');
}

async function proxyTrace(name: string) {
  return timeline(inspector.inspect(await proxyRecording(name)).observations).points;
}

test('recover raw proxy handles across stream and future copies, reuse and cancellation', async () => {
  const guest = await proxyGuest('p3-stream');
  const input = await proxyRecording('streams');
  const actual = await replayTrace(nodePlatform, guest, input);
  const events = observations(actual);
  assert.equal(events.length, 146);
  assert.deepEqual([4, 24, 72, 87].map(line => events[line - 1].Read.end),
    ['#stream-1', '#stream-2', '#future-1', '#stream-4']);
  assert.equal(events[109].Write.end, '#stream-5');
  assert.equal(events[141].CancelRead.end, '#stream-6');
  assert.equal(await replayTrace(nodePlatform, guest, actual), actual);
  const shifted = input.replaceAll('@0:1"', '@0:81"').replaceAll('@0:2"', '@0:17"');
  assert.equal(await replayTrace(nodePlatform, guest, shifted), actual);
  await assert.rejects(replayTrace(nodePlatform, guest, input.replace('"len":64', '"len":63')), /L4/);
  const wrongSource = input.replace('"source":"@0:1"', '"source":"@0:91"');
  await assert.rejects(replayTrace(nodePlatform, guest, wrongSource), /L10 .*Expected @0:91, ready #stream-1/);
  const wrongCancel = input.replace(/"CancelRead".*/, line => line.replace('"count":3', '"count":2'));
  await assert.rejects(replayTrace(nodePlatform, guest, wrongCancel), /L142/);
});

test('recover HTTP pairs before handoff and preserve callback order when two members are ready', async t => {
  const guest = await loadComponent(nodePlatform, await readFile('public/wasi_http_p3.wasm'));
  const input = await proxyRecording('http');
  const result = await replayTrace(nodePlatform, guest, input);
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
  assert.equal(await replayTrace(nodePlatform, guest, result), result);
  // After the guest reader closes the host can start, collect and close
  // independently. Keep each step on its original side of the next export.
  const { points } = timeline(inspector.inspect(result).observations);
  const schedule = new TraceSchedule(points);
  const write = points.find(p => p.tag === 'HostWrite' && p.side.val === '#future-2')!;
  const first = schedule.range(write)!;
  assert.equal(points[first.min - 1].tag, 'GuestReadableDrop');
  assert.equal(first.placement(first.min - 1), 'blocked');
  assert.equal(first.max, first.start); // Cannot cross its completion.
  const writerDrop = points.find(p => p.tag === 'HostWritableDrop' && p.side.val === '#future-2')!;
  assert.equal(schedule.range(writerDrop)!.placement(46), 'conditional'); // Next export has started.
  // The intervening callback waits are within the stable range.
  assert.match(schedule.range(writerDrop)!.explain(46), /Crosses Export at L47/);
  const started = first.move(first.min)!;
  assert.equal(first.placement(first.min), 'stable');
  assert.match(first.explain(first.min), /Stable · Guest reader closed at L15/);
  const done = schedule.range(write.spans[0].end!, { order: started })!;
  assert.equal(done.placement(first.min), 'blocked');
  assert.equal(done.placement(first.min + 2), 'stable');
  const collected = done.move(first.min + 2)!;
  const drop = schedule.range(writerDrop, { order: collected })!;
  assert.equal(drop.placement(first.min + 4), 'stable');
  for (const order of [started, collected, drop.move(first.min + 4)!]) {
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
  const points = await proxyTrace('http');
  const schedule = new TraceSchedule(points);
  const range = schedule.range(points[26])!;
  const done = schedule.range(points[27])!;
  const drop = schedule.range(points[28])!;
  assert.equal(done.min, done.max); // Done stays between read and drop.
  // The host acquires the reader at L11. The poll misses at L20, the
  // stream callback runs at L36 and the future callback runs at L42.
  assert.equal(range.placement(10), 'blocked');
  assert.match(range.explain(10), /#future-1 handed over at L11/);
  // The nearest violated edge comes from the stream completion, after the poll.
  assert.match(range.explain(19), /Crosses Done on #stream-1 at L26/);
  assert.match(range.explain(19, points, true), /at L27$/);
  for (const slot of [11, 19, 20]) assert.equal(range.placement(slot), 'conditional');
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

test('the recorded reader drop bounds the unwritten future writer even in a file', async () => {
  const text = await readFile('tests/fixtures/async/http.trace', 'utf8');
  const { points } = timeline(inspector.inspect(text).observations);
  const schedule = new TraceSchedule(points);
  const drop = points.at(-1)!;
  const range = schedule.range(drop)!;
  assert.equal(points[range.min - 1].tag, 'GuestReadableDrop');
  assert.deepEqual([...drop.causal], [18]);
  assert.equal(range.placement(17), 'blocked');
  assert.match(range.explain(17), /Blocked · Guest reader closed at L18/);
  assert.match(range.explain(18), /Stable · Guest reader closed at L18/);
  const component = await loadComponent(nodePlatform, await readFile('public/wasi_http_p3.wasm'));
  for (let slot = range.min; slot <= range.max; slot++) {
    assert.equal(range.placement(slot), 'stable');
    const moved = range.move(slot)!.map(p => p.raw).join('\n');
    assert.equal((await replayTrace(nodePlatform, component, moved)).trim(), moved);
  }
});

test('host ranges flag the HTTP scheduling gaps and account for previous edits', async () => {
  const text = await readFile('tests/fixtures/async/http.trace', 'utf8');
  const { points } = timeline(inspector.inspect(text).observations);
  const schedule = new TraceSchedule(points);
  const read = schedule.range(points[11])!;
  assert.equal(read.placement(17), 'conditional');
  assert.equal(read.placement(18), 'conditional');
  assert.equal(read.placement(20), 'blocked');
  // Collection after the guest writer drop and before the callback.
  assert.equal(schedule.range(points[29])!.placement(22), 'conditional');
  assert.match(schedule.range(points[29])!.explain(22), /Crosses Return on #task-1 at L29/);
  const order = read.move(18)!;
  const drop = schedule.range(points[32], { order })!;
  assert.ok(drop.stableMin > drop.stableMax);
  assert.equal(drop.placement(31), 'conditional');
  assert.match(drop.explain(31, points, true), /Another edit places L12 before its predecessor L19/);
  assert.equal(drop.min, 17); // Moving the read shifted the reader drop one column earlier.
  assert.match(drop.explain(drop.min - 1), /^Blocked/);
  assert.equal(schedule.range(points[11], { order })!.placement(read.start), 'stable');

  const component = await loadComponent(nodePlatform, await readFile('public/wasi_http_p3.wasm'));
  for (const slot of [17, 18]) {
    const moved = read.move(slot)!.map(p => p.raw).join('\n');
    assert.equal((await replayTrace(nodePlatform, component, moved)).trim(), moved);
  }
  // Check every stable move against actual execution.
  const seen = new Set<string>();
  for (const p of points) {
    const range = schedule.range(p);
    if (!range) continue;
    for (let slot = range.stableMin; slot <= range.stableMax; slot++) {
      const moved = range.move(slot)!.map(e => {
        const { at, overhead, ...line } = JSON.parse(e.raw);
        return JSON.stringify(line);
      }).join('\n');
      if (seen.has(moved)) continue;
      seen.add(moved);
      assert.equal((await replayTrace(nodePlatform, component, moved)).trim(), moved);
    }
  }
  assert.ok(seen.size > 1);
});

test('host ranges allow swapping fresh reads started together inside one import', () => {
  const side = { Guest: '#task-1' };
  const labels = ['#stream-1', '#stream-2'];
  const rows = [
    { side, effects: labels.map(Readable => ({ Readable })), Call: { subtask: '#subtask-1', method: 'm.get', args: labels } },
    ...labels.map(Host => ({ side: { Host }, HostRead: { capacity: 1 } })),
    { side, Ret: { subtask: '#subtask-1', ret: null } },
    ...labels.map(end => ({ side, Write: { end, len: 1, result: { Copied: { count: 1, result: 'Completed' } } } })),
    ...labels.map(Host => ({ side: { Host }, HostDone: { count: 1, items: '[1]', result: 'Completed' } })),
  ];
  const pointsOf = (events: unknown[]) =>
    timeline(inspector.inspect(events.map(e => JSON.stringify(e)).join('\n')).observations).points;
  const points = pointsOf(rows);
  const read = new TraceSchedule(points).range(points[1])!;
  assert.equal(read.placement(2), 'stable');
  assert.equal(read.placement(3), 'conditional');
  for (const candidates of [[], ['#stream-3']]) {
    const raw = pointsOf([{ side, effects: candidates.map(Readable => ({ Readable })), Write: { end: '@0:1', len: 1, result: 'Blocked' } }, ...rows]);
    assert.equal(new TraceSchedule(raw).range(raw[2])!.placement(3), 'conditional');
  }
});

test('only an identified peer drop and a handle-free copy can safely cross a poll', () => {
  const guest = { Guest: '#task-1' };
  const host = { Host: '#stream-1' };
  const placement = (reader: string, items: string, intervening: object[] = []) => {
    const rows = [
      { side: guest, Export: { method: 'run', args: [host.Host] } },
      { side: guest, set: '#set-1', WaitableSetNew: null },
      { side: guest, effects: [{ Writable: host.Host }], GuestReadableDrop: reader },
      { side: guest, set: '#set-1', WaitableSetPoll: null },
      ...intervening,
      { side: host, HostWrite: { items } },
      { side: host, HostDone: { count: 0, items: null, result: 'Dropped' } },
      { side: host, HostWritableDrop: null },
    ];
    const text = rows.map(row => JSON.stringify(row)).join('\n');
    const { points } = timeline(inspector.inspect(text).observations);
    return new TraceSchedule(points).range(points[4 + intervening.length])!.placement(3);
  };
  assert.equal(placement(host.Host, '[1]'), 'stable');
  assert.equal(placement('@0:1', '[1]'), 'conditional');
  assert.equal(placement(host.Host, '[#resource-1]'), 'conditional');
  assert.equal(placement(host.Host, '[1]', [
    { side: guest, Call: { subtask: '#subtask-1', method: 'get', args: [] } },
    { side: guest, Ret: { subtask: '#subtask-1', ret: '7' } },
  ]), 'conditional');
  assert.equal(placement(host.Host, '[1]', [
    { side: guest, set: '#set-1', WaitableSetWaitStart: null },
    { side: guest, set: '#set-1', WaitableSetWaitRet: { source: '#subtask-1', event: { Subtask: { ret: '7' } } } },
  ]), 'conditional');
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
    const { points, lanes } = timeline(inspector.inspect(events.map(e => JSON.stringify(e)).join('\n')).observations);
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
  const { points } = timeline(inspector.inspect(events.map(e => JSON.stringify(e)).join('\n')).observations);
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
  const { points } = timeline(inspector.inspect(text).observations);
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
  const { points } = timeline(inspector.inspect(text).observations);
  const range = new TraceSchedule(points).range(points[2])!;
  assert.equal(range.placement(1), 'conditional');
  assert.match(range.explain(1), /Crosses Result at L2/);
});

test('undo and reset keep the original dependencies across edits', async () => {
  const points = await proxyTrace('http');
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

test('every slot agrees with checking all original edges in the proposed order', async () => {
  for (const name of ['streams', 'http', 'resources', 'shapes', 'skipped']) {
    const points = await proxyTrace(name);
    const schedule = new TraceSchedule(points);
    for (const point of points) {
      if (point.side.tag === 'guest' || point.tag === 'ExportRet') {
        assert.equal(schedule.range(point), undefined);
        continue;
      }
      const range = schedule.range(point)!;
      assert.equal(range.placement(range.start), 'stable');
      assert.equal(range.move(-1), undefined);
      assert.equal(range.move(points.length), undefined);
      for (let slot = 0; slot < points.length; slot++) {
        const order = points.filter(p => p !== point);
        order.splice(slot, 0, point);
        const positions = new Map(order.map((p, i) => [p.number, i]));
        const respects = (edges: 'causal' | 'stability') =>
          order.every((p, i) => p[edges].every(n => positions.get(n)! < i));
        const expected = !respects('causal') ? 'blocked' : respects('stability') ? 'stable' : 'conditional';
        assert.equal(range.placement(slot), expected, `${name} L${point.number} to slot ${slot}`);
        assert.deepEqual(range.move(slot), expected === 'blocked' ? undefined : order);
      }
    }
  }
});

test('blocking and callback delivery preserve host time and async resource borrows', async t => {
  const driver = await Driver.create(nodePlatform, await proxyGuest('p3'), new CallLog(), {
    answers: { answer: () => undefined },
    importCode: { 'test:p3/host': `
      export function get(x) { return new Promise(resolve => setTimeout(() => resolve(x * 10), 12)); }
      export class Counter { constructor(x) { this.n = x; } }
      export function make(x) { return new Counter(x); }
      export async function read(c) { return c.n; }
    ` },
  });
  t.after(() => driver.abi.dispose());
  await driver.run('test:p3/api.block(1)', '1010');
  await driver.run('test:p3/api.fetch(1)', '1010');
  await driver.run('test:p3/api.fresh(1)', '1');
  const recording = driver.abi.session.finish();
  await replayTrace(nodePlatform, driver.component, recording);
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
  const driver = await Driver.create(nodePlatform, await proxyGuest('p3-stream'), new CallLog(), {
    answers: { answer: () => undefined },
    importCode: { 'test:p3s/host': `
      export async function sum(stream) {
        const chunk = await stream.read(64);
        await stream.return();
        return chunk.value.reduce((sum, item) => sum + item, 0);
      }
      export function later(n) { return Promise.resolve(n * 10); }
    ` },
  });
  t.after(() => driver.abi.dispose());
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
  await replayTrace(nodePlatform, driver.component, recorded);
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
