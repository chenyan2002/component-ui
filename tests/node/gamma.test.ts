import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gamma } from '../../src/obj/bindgen';
import type { ResourceType } from '../../src/obj/interfaces/local-bindgen-gamma';

// Γ is proxy-component's crates/gamma, which crates/bindgen exports (see docs/gamma.md).

const counter: ResourceType = { owner: 'host', name: 'test:host/types@0.1.0.counter' };
const session: ResourceType = { owner: 'guest', name: 'test:guest/api@0.1.0.session' };

// The message of an error Γ returns, which jco throws.
function errorOf(f: () => unknown): string {
  try {
    f();
  } catch (err: any) {
    return String(err.payload ?? err.message);
  }
  assert.fail('expected an error');
}

test('the rule comes from the owner, own or borrow, and the sender', () => {
  assert.equal(gamma.ruleOf(counter, false, 'host'), 'bind');
  assert.equal(gamma.ruleOf(counter, true, 'host'), 'lend');
  assert.equal(gamma.ruleOf(counter, false, 'guest'), 'move');
  assert.equal(gamma.ruleOf(session, true, 'host'), 'borrow');
  assert.equal(errorOf(() => gamma.ruleOf(session, true, 'guest')), "the guest lends its own session, which WIT can't express");
});

test('synth binds a fresh label, which the guest borrows and gives back', () => {
  const g = new gamma.Context();
  assert.equal(g.relate(counter, 7, false, 'host', undefined), 'counter-1');
  assert.equal(g.labelOf(counter, 7), 'counter-1');
  assert.deepEqual(g.bindings(), [{ label: 'counter-1', ty: counter, id: 7, scoped: false }]);
  assert.equal(g.relate(counter, 7, true, 'guest', undefined), 'borrow-counter-1');
  assert.equal(g.relate(counter, 7, false, 'guest', undefined), 'counter-1');
  assert.deepEqual(g.bindings(), []);
});

test('check takes labels from the recording, and reports a divergence', () => {
  const g = new gamma.Context();
  assert.equal(g.relate(session, 3, false, 'guest', 's'), 's');
  g.bind('c', counter, 1, false);
  g.bind('d', counter, 2, false);
  assert.equal(errorOf(() => g.relate(counter, 2, false, 'guest', 'c')), 'the trace has #c, the guest sent #d');
  // A failed rule leaves Γ unchanged.
  assert.equal(g.labelOf(counter, 1), 'c');
});

test('elab, choices and the host\'s drops', () => {
  const g = new gamma.Context();
  // Bind: a free label, for the caller to make the resource and bind it.
  const [fresh] = g.choices(counter, false, []);
  assert.deepEqual(g.elab(fresh, counter, false), { tag: 'new', val: { label: 'counter-1', scoped: false } });
  g.bind(fresh, counter, 5, false);
  // Move and Borrow: the live labels of a guest resource, then its identity.
  g.relate(session, 9, false, 'guest', 'a');
  assert.deepEqual(g.choices(session, true, []), ['borrow-a']);
  assert.deepEqual(g.choices(session, true, ['a']), []);
  assert.deepEqual(g.elab('borrow-a', session, true), { tag: 'existing', val: 9 });
  assert.equal(errorOf(() => g.take('counter-1')), "#counter-1 is a test:host/types@0.1.0.counter, which the host can't drop");
  assert.deepEqual(g.take('a'), [session, 9]);
  assert.equal(errorOf(() => g.elab('a', session, false)), '#a is not bound');
});

test('binding a label of the fresh form advances the counter, as a replay binds a recording\'s', () => {
  const g = new gamma.Context();
  g.bind('counter-3', counter, 1, false);
  assert.deepEqual(g.choices(counter, false, []), ['counter-4']);
});

test('lent bindings end with the export call, and contexts are independent', () => {
  const g = new gamma.Context();
  assert.equal(g.relate(counter, 1, true, 'host', 'borrow-c'), 'borrow-c');
  assert.equal(errorOf(() => g.relate(counter, 1, false, 'guest', 'c')), "#c is lent; it can't be moved or dropped");
  g.endScope();
  assert.deepEqual(g.bindings(), []);
  const other = new gamma.Context();
  assert.equal(other.relate(counter, 1, false, 'host', undefined), 'counter-1');
  assert.deepEqual(g.bindings(), []);
});
