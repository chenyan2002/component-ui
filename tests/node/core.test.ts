import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { AnswerSource } from '../../src/answering';
import { CallLog } from '../../src/call-log';
import { CallRecord } from '../../src/call-record';
import { call, drop, ExportsContext } from '../../src/calls';
import { ComponentInstance } from '../../src/component-instance';
import { ownFunc } from '../../src/import-observer';
import { JSPI_SUPPORTED, LoadedComponent, loadComponent } from '../../src/loader';
import { nodePlatform } from '../../src/platform-node';
import { describeInstance, ResourceRegistry } from '../../src/resources';
import * as WIT from '../../src/wit';

// The core runs headless in Node: no DOM, the same WASI as the browser, and imports that wait
// for an answer. Built and run by `npm run test:node`.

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

test('an import without an implementation waits for its answer', async () => {
  const prompts: string[] = [];
  const s = await start('calculator.wasm', {
    answer: (record) => {
      prompts.push(record.label);
      return { source: 'test', value: '42' };
    },
  });
  await callFunc(s, 'docs:calculator/calculate@0.1.0', 'evalExpression', ['add', 1, 2]);
  assert.deepEqual(prompts, ['docs:adder/add@0.1.0.add(1, 2)']);
  assert.deepEqual(lines(s.log), [
    'docs:calculator/calculate@0.1.0.eval-expression(add, 1, 2) -> 42',
    'docs:adder/add@0.1.0.add(1, 2) -> 42',
  ]);
  assert.deepEqual(records(s.log), [
    {
      kind: 'export', callKind: 'func', iface: 'docs:calculator/calculate@0.1.0', func: 'eval-expression', args: ['add', '1', '2'],
      callee: 'docs:calculator/calculate@0.1.0.eval-expression', label: 'docs:calculator/calculate@0.1.0.eval-expression(add, 1, 2)',
    },
    {
      kind: 'import', callKind: 'func', iface: 'docs:adder/add@0.1.0', func: 'add', args: ['1', '2'],
      callee: 'docs:adder/add@0.1.0.add', label: 'docs:adder/add@0.1.0.add(1, 2)',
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
      callee: 'new exports/x', label: 'new exports/x(5)',
    },
    // A method's instance is its first argument.
    {
      kind: 'export', callKind: 'method', iface: 'exports', resource: 'x', func: 'get-a', self: '#borrow-x-1', args: ['#borrow-x-1'],
      callee: 'exports/x.get-a', label: 'exports/x.get-a(#borrow-x-1)',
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
  const registry = new ResourceRegistry([WIT.Interface('test:host/types@0.1.0', {}, { y: rec })]);
  // A host object the UI made, e.g. a mock, which Γ doesn't bind until it crosses.
  const obj = {};
  const instance = registry.hold(y, obj, 'new mock');
  assert.equal(instance.id, 'y-1');
  assert.deepEqual(registry.holding(instance), { status: 'held', you: true, guest: 0, lent: undefined });
  assert.equal(registry.typeName(y), 'test:host/types@0.1.0.y');
  // Passed as a borrow, it is lent to the guest until the call returns.
  registry.sent([[y, obj, true]], 'exports.f(#borrow-y-1)');
  assert.deepEqual(registry.holding(instance), { status: 'lent', you: true, guest: 0, lent: 'exports.f(#borrow-y-1)' });
  assert.equal(describeInstance(registry, instance), '#y-1 (from new mock; held by you; lent to the guest for exports.f(#borrow-y-1))');
  assert.deepEqual(registry.counts(), { bound: 0, lent: 1, held: 0, moved: 0, dropped: 0 });
  registry.endScope();
  assert.equal(registry.holding(instance).status, 'held');
  assert.deepEqual(instance.history, ['lent to exports.f(#borrow-y-1)']);
  // Passed owned, it is the guest's: bound, until the guest gives it back.
  registry.sent([[y, obj, false]], 'exports.g(#y-1)');
  assert.deepEqual(registry.holding(instance), { status: 'bound', you: false, guest: 1, lent: undefined });
  registry.moved([[y, obj]], 'moved into imports.h(#y-1)');
  assert.equal(registry.holding(instance).status, 'moved');
  assert.equal(instance.fate, 'moved into imports.h(#y-1)');
});
