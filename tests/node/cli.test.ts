import { observations } from '../recording';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { parse } from '@bytecodealliance/jco';

// The CLI, as built into dist-cli by `npm run build:cli`, run as an agent would.

const dir = mkdtempSync(join(tmpdir(), 'component-ui-cli-'));

function cli(...args: string[]) {
  const result = spawnSync(process.execPath, ['dist-cli/component-ui.mjs', ...args], { encoding: 'utf8' });
  return { code: result.status, out: result.stdout, err: result.stderr };
}

function file(name: string, text: string): string {
  const path = join(dir, name);
  writeFileSync(path, text);
  return path;
}

const CALC = 'public/calculator.wasm';
const EVAL = 'docs:calculator/calculate@0.1.0.eval-expression(add, 1, 2)';
const RESOURCE = 'public/resource.wasm';
const PRINTER = 'public/printer.wasm';
const Y = 'imports=tests/fixtures/y.js';
const ADD = `docs:adder/add=${file('add.js', 'export function add(a, b) { return a + b; }')}`;

const RECORDED = (() => {
  const trace = join(dir, 'recorded.jsonl');
  const calls = ['new exports/x(5)', 'exports/x.get-a(#borrow-x-1)', 'exports.test-imports()', 'drop #x-1'];
  const run = cli('call', RESOURCE, ...calls, '--imports', Y, '--trace', trace);
  assert.equal(run.code, 0, run.out);
  return { trace, entries: readFileSync(trace, 'utf8') };
})();

test('inspect shows the exports, the mocked imports, and the types', () => {
  const { code, out } = cli('inspect', CALC);
  assert.equal(code, 0);
  assert.match(out, /^ {2}docs:calculator\/calculate@0\.1\.0\.eval-expression\(op: op, x: u32, y: u32\) -> u32$/m);
  assert.match(out, /^ {2}docs:adder\/add@0\.1\.0\.add\(a: u32, b: u32\) -> u32$/m);
  assert.match(out, /^ {2}op = enum \{ add \}$/m);
  // A method takes its instance first.
  const resource = cli('inspect', RESOURCE).out;
  assert.match(resource, /^ {2}exports\/x\.get-a\(self: borrow<x>\) -> s32$/m);
  // Imports that need no answer are listed apart, and so are the host resources the exports use.
  assert.match(resource, /^Mocked imports answered on their own, .*:\n {2}new imports\/y\(a: s32\)\n {2}imports\/y\.set-a\(self: borrow<y>, a: s32\)$/m);
  assert.match(resource, /^Types: none$/m);
  // A resource's constructor and statics come first, then its methods, as the UI shows them.
  assert.match(cli('inspect', 'tests/fixtures/kv-store.wasm').out, /^Host resources the exports use, .*:\n {2}fastly:compute\/async-io\/pollable@0\.1\.0\.new-ready\(\) -> pollable\n {2}fastly:compute\/async-io\/pollable@0\.1\.0\.is-ready\(self: borrow<pollable>\) -> bool$/m);
  // A resource an export defines is the guest's, also where another export `use`s it.
  const wrapped = cli('inspect', 'tests/fixtures/record_imports.wasm').out;
  const hostResources = wrapped.slice(wrapped.indexOf('Host resources'), wrapped.indexOf('Mocked imports to answer'));
  assert.match(wrapped, /^ {2}wrapped-fastly:compute\/http-resp\/response@0\.1\.0\.new\(\)/m);
  assert.match(hostResources, /^ {2}fastly:compute\/http-resp\/response@0\.1\.0\./m);
  assert.doesNotMatch(hostResources, /wrapped-/);
});

test('a run stops at an import without an answer, and says what it expects', () => {
  const { code, out } = cli('call', CALC, EVAL);
  assert.equal(code, 2);
  assert.equal(out, [
    `› ${EVAL}`,
    '  ↳ docs:adder/add@0.1.0.add(1, 2)',
    '    ? u32',
    'stopped: No answer for docs:adder/add@0.1.0.add(1, 2)',
    '  expects u32',
    '  supply the next result with --answer',
    '    docs:adder/add@0.1.0.add(1, 2) = <u32>',
    '',
  ].join('\n'));
});

test('answers are used in order, and show where they came from', () => {
  // A run printed from its first import has no note on earlier lines.
  const one = cli('call', CALC, EVAL, '--answer', 'docs:adder/add@0.1.0.add(1, 2) = 3');
  assert.equal(one.code, 0);
  assert.equal(one.out, `› ${EVAL}\n  ↳ docs:adder/add@0.1.0.add(1, 2)\n    = 3  (--answer 1)\n  = 3\n`);
  const { code, out } = cli('call', CALC, EVAL, EVAL, '--all', '--answer', 'docs:adder/add@0.1.0.add(1, 2) = 3', '--answer', 'docs:adder/add@0.1.0.add(1, 2) = 4');
  assert.equal(code, 0);
  assert.deepEqual(out.split('\n').filter((line) => line.includes('=')), [
    '    = 3  (--answer 1)', '  = 3', '    = 4  (--answer 2)', '  = 4',
  ]);
});

test('an answer for another import, other arguments, or no call at all stops the run', () => {
  const other = cli('call', CALC, EVAL, '--answer', 'docs:adder/add@0.1.0.sub(1, 2) = 3');
  assert.equal(other.code, 1);
  assert.match(other.out, /stopped: --answer 1: the answer is for docs:adder\/add@0\.1\.0\.sub, but the guest called docs:adder\/add@0\.1\.0\.add\(1, 2\)/);
  const args = cli('call', CALC, EVAL, '--answer', 'docs:adder/add@0.1.0.add(2, 1) = 3');
  assert.equal(args.code, 1);
  assert.match(args.out, /the answer is for docs:adder\/add@0\.1\.0\.add\(2, 1\), but the guest called docs:adder\/add@0\.1\.0\.add\(1, 2\)/);
  const invalid = cli('call', CALC, EVAL, '--answer', 'docs:adder/add@0.1.0.add(1, 2) = "3"');
  assert.equal(invalid.code, 1);
  assert.match(invalid.out, /--answer 1: "3" is no u32/);
  const method = cli('call', CALC, EVAL, '--answer', '#borrow-y-1.get-a() = 3');
  assert.equal(method.code, 1);
  assert.match(method.err, /Write a method as resource\.method\(#borrow-x-1, …\)/);
  const none = cli('call', CALC, EVAL, '--answer', 'docs:adder/add@0.1.0.add(1, 2) = 3', '--answer', 'docs:adder/add@0.1.0.add(1, 2) = 4');
  assert.equal(none.code, 1);
  assert.match(none.out, /stopped: --answer 2: the guest made no call for this answer/);
});

test('template prints a module to implement an import with, for --imports', () => {
  const { code, out } = cli('template', RESOURCE, 'imports');
  assert.equal(code, 0);
  assert.match(out, /^export class Y \{$/m);
  assert.match(out, /^ {2}\/\/ get-a: func\(\) -> s32\n {2}getA\(\) \{$/m);
  const missing = cli('template', RESOURCE, 'nope');
  assert.equal(missing.code, 1);
  assert.match(missing.err, /Give a package to implement: imports/);
});

test('JavaScript that an argument\'s mock keeps from being called says so', () => {
  // The service the guest passes is a mock, which the JavaScript can't have made.
  const jwt = file('jwt.js', 'export function getSignedAuthHeader(service, mode) { return "Bearer js"; }');
  const { code, out } = cli('call', 'tests/fixtures/kv-store.wasm',
    'fastly:compute/http-incoming@0.1.0.handle(#req, #ready)',
    '--imports', `fastly:private/service-jwt=${jwt}`,
    '--no-wasi-shim',
    '--answer', 'wasi:random/insecure-seed@0.2.12.insecure-seed() = (1, 2)',
    '--answer', 'fastly:private/privileged-kv-store-service.get() = ok(#service-3)',
    '--answer', 'fastly:compute/compute-runtime@0.1.0.get-region() = "us-east"',
    '--answer', 'fastly:private/namespaces/service.open-backend(#borrow-service-3, "kiad700.storage-gateway.service.secretcdn.net") = ok(#backend-4)',
    '--answer', 'fastly:compute/backend/backend@0.1.0.get-name(#borrow-backend-4) = "kiad700.storage-gateway.service.secretcdn.net"');
  assert.equal(code, 2, out);
  assert.match(out, /↳ fastly:private\/service-jwt\.get-signed-auth-header\(#borrow-service-3, read\)\n {4}~ your JavaScript get-signed-auth-header wasn't called, as an argument is a mock/);
  assert.match(out, /warning: your JavaScript of fastly:private\/service-jwt\.get-signed-auth-header wasn't called where an argument was a mock/);
  // The stop says where the instances the call takes came from.
  assert.match(out, /^ {2}the call takes #service-3 \(from fastly:private\/privileged-kv-store-service\.get\(\); held by guest\)$/m);
});

test('resume a pending import, then verify the new recording without the original host', () => {
  const path = join(dir, 'pending.jsonl');
  const pending = cli('call', CALC, EVAL, '--trace', path);
  assert.equal(pending.code, 2);
  const original = readFileSync(path, 'utf8');
  assert.equal(observations(original)[1].answer, '?');
  assert.ok(pending.out.includes(path + ':2'));
  assert.match(pending.out, /expects u32/);
  assert.equal(cli('replay', CALC, path).code, 1);
  const missing = cli('replay', CALC, path, '--relaxed');
  assert.equal(missing.code, 2, missing.err);
  assert.match(missing.out, /No answer for docs:adder/);
  const branch = join(dir, 'relaxed.jsonl');
  const answered = cli('replay', CALC, path, '--relaxed', '--answer', 'docs:adder/add@0.1.0.add(1, 2) = 19', '--trace', branch);
  assert.equal(answered.code, 0, answered.err);
  assert.equal(observations(readFileSync(branch, 'utf8'), false).at(-1).ExportRet.ret, '19');
  assert.equal(readFileSync(path, 'utf8'), original);
  assert.equal(cli('call', CALC, '--resume', path).code, 2);
  const invalid = original.replace('"answer":"?"', '"answer":"oops"');
  writeFileSync(path, invalid);
  const bad = cli('call', CALC, '--resume', path);
  assert.equal(bad.code, 1);
  assert.match(bad.err, /JSONL:2/);
  assert.equal(readFileSync(path, 'utf8'), invalid);
  writeFileSync(path, original.replace('"answer":"?"', '"answer":"17"'));
  const resumed = cli('call', CALC, '--resume', path);
  assert.equal(resumed.code, 0, resumed.err);
  const complete = readFileSync(path, 'utf8');
  assert.equal(observations(complete).at(-1).ExportRet.ret, '17');
  assert.doesNotMatch(complete, /"answer":/);
  assert.equal(cli('replay', CALC, path).code, 0);
  assert.equal(readFileSync(path, 'utf8'), complete);
});

test('a filled resource hole advances to the next call with the current context', () => {
  const path = join(dir, 'step.jsonl');
  const first = cli('call', RESOURCE, 'exports.test-imports()', '--trace', path);
  assert.equal(first.code, 2);
  assert.ok(first.out.includes(path + ':4'));
  const input = readFileSync(path, 'utf8').replace('"answer":"?"', '"answer":"10"');
  writeFileSync(path, input);
  const next = cli('call', RESOURCE, '--resume', path);
  assert.equal(next.code, 2, next.err);
  assert.match(next.out, /exports.test-imports\(\)/);
  assert.match(next.out, /earlier lines/);
  assert.match(next.out, /10  \(JSONL:4\)/);
  assert.match(next.out, /set-a\(#borrow-y-1, 20\)/);
  assert.match(next.out, /expects s32/);
  assert.match(next.out, /the call takes #y-1 .*held by guest/);
  assert.ok(next.out.includes(path + ':8'));
  const events = observations(readFileSync(path, 'utf8'));
  assert.equal(events.filter(row => row.answer === '?').length, 1);
  assert.equal(events[4].Ret.ret, '10');
  assert.equal(events[7].answer, '?');
});

test('resume through a source line ignores later results and continues on the same instance', () => {
  const path = join(dir, 'add.jsonl');
  assert.equal(cli('call', CALC, EVAL, '--imports', ADD, '--trace', path).code, 0);
  assert.equal(cli('replay', CALC, path).code, 0);
  const original = readFileSync(path, 'utf8');
  const branch = join(dir, 'branch.jsonl');
  const pending = cli('call', CALC, '--resume', path, '--through', '2', '--trace', branch);
  assert.equal(pending.code, 2, pending.err);
  assert.ok(pending.out.includes(branch + ':2'));
  assert.equal(observations(readFileSync(branch, 'utf8')).at(-1).answer, '?');
  assert.equal(readFileSync(path, 'utf8'), original);
  const resumed = cli('call', CALC, '--resume', path, '--through', '2', '--answer', 'docs:adder/add@0.1.0.add(1, 2) = 9');
  assert.equal(resumed.code, 0, resumed.err);
  assert.match(resumed.out, /= 9/);
  assert.equal(observations(readFileSync(path, 'utf8')).at(-1).ExportRet.ret, '9');
  const read = cli('call', RESOURCE, '--resume', RECORDED.trace, '--through', '2', 'exports/x.get-a(#borrow-x-1)', '--trace', branch);
  assert.equal(read.code, 0, read.err);
  assert.match(read.out, /= 5/);
  assert.equal(readFileSync(RECORDED.trace, 'utf8'), RECORDED.entries);
  assert.equal(cli('replay', RESOURCE, branch).code, 0);
  assert.equal(cli('call', CALC, '--resume', path, '--through', '100').code, 1);
});

test('--trace records resource methods, results and drops and checks them on replay', () => {
  const { trace, entries: written } = RECORDED;
  const entries = observations(written);
  assert.deepEqual(entries.slice(0, 7), [
    { side: { Guest: '#task-1' }, Export: { method: 'new exports/x', args: ['5'] } },
    { side: { Host: '#task-1' }, effects: [{ Bind: '#x-1' }], ExportRet: { ret: '#x-1' } },
    { side: { Guest: '#task-2' }, effects: [{ Borrow: '#x-1' }], Export: { method: 'exports/x.get-a', args: ['#borrow-x-1'] } },
    { side: { Host: '#task-2' }, ExportRet: { ret: '5' } },
    { side: { Guest: '#task-3' }, Export: { method: 'exports.test-imports', args: [] } },
    { side: { Guest: '#task-3' }, Call: { subtask: '#subtask-1', method: 'new imports/y', args: ['10'] } },
    { side: { Guest: '#task-3' }, effects: [{ Bind: '#y-1' }], Ret: { subtask: '#subtask-1', ret: '#y-1' } },
  ]);
  assert.deepEqual(entries.slice(-2), [
    { side: { Host: '#task-3' }, ExportRet: { ret: 'ok' } },
    { side: { Guest: '#task-4' }, HostDrop: '#x-1' },
  ]);
  const setter = entries.find(e => e.Call?.method === 'imports/y.set-a').Call;
  assert.equal(entries.find(e => e.Ret?.subtask === setter.subtask).Ret.ret, null);
  assert.ok(entries.some(e => e.GuestDrop === '#y-2'));
  const checked = cli('replay', RESOURCE, trace);
  assert.equal(checked.code, 0, checked.err);
  assert.equal(checked.out, `Verified ${entries.length} observations\n`);
  const changed = file('changed.jsonl', written.replace('"args":["5"]', '"args":["9"]'));
  const mismatch = cli('replay', RESOURCE, changed);
  assert.equal(mismatch.code, 1);
  assert.match(mismatch.err, /ExportRet/);
  const relaxed = cli('replay', RESOURCE, changed, '--relaxed');
  assert.equal(relaxed.code, 0, relaxed.err);
  assert.match(relaxed.out, /Replayed \d+ observations/);
  assert.doesNotMatch(relaxed.out, /Verified/);
  for (const legacy of ['--answers', '--save']) assert.equal(cli('call', RESOURCE, legacy, trace).code, 1);
});

test('the same guest calls produce the resource observations recorded by proxy-component', () => {
  const base = 'tests/fixtures/proxy-run';
  for (const name of ['lend', 'record']) {
    const text = readFileSync(`${base}/${name}.trace`, 'utf8').replace(/, label: none/g, '');
    const run = cli('replay', `${base}/guest.wasm`, file(name + '.jsonl', text));
    assert.equal(run.code, 0, run.err);
  }
});

test('WASI calls recorded with the shim replay without it', () => {
  const saved = join(dir, 'printer.jsonl');
  const run = cli('call', PRINTER, 'greet("Ada")', '--trace', saved);
  assert.equal(run.code, 0, run.err);
  assert.match(readFileSync(saved, 'utf8'), /get-stdout/);
  const result = cli('replay', PRINTER, saved);
  assert.equal(result.code, 0, result.err);
  assert.match(cli('inspect', PRINTER, '--no-wasi-shim').out, /get-stdout/);
  assert.doesNotMatch(cli('inspect', PRINTER).out, /get-stdout/);
});

test('calls can drop the instances the UI holds, and pass new mocks under labels of their own', () => {
  const dropped = join(dir, 'dropped.jsonl');
  const drop = cli('call', RESOURCE, 'new exports/x(5)', 'drop #x-1', '--trace', dropped);
  assert.equal(drop.code, 0, drop.out);
  assert.equal(observations(readFileSync(dropped, 'utf8')).at(-1).HostDrop, '#x-1');
  assert.equal(cli('replay', RESOURCE, dropped).code, 0);
  assert.match(cli('call', RESOURCE, 'drop #x-9').err, /No instance #x-9/);
  // Only instances the UI holds can be dropped; the error says what happened to the others.
  const moved = cli('call', RESOURCE, 'new exports/x(5)', 'exports.consume(#x-1)', 'drop #x-1');
  assert.equal(moved.code, 1);
  assert.match(moved.err, /No instance #x-1 to drop: it was moved into exports\.consume\(#x-1\)/);
  assert.match(cli('call', RESOURCE, 'new exports/x(5)', 'drop #x-1', 'drop #x-1').err, /No instance #x-1 to drop: it was dropped$/m);
  // A label no instance has is a new mock, under that label, as the file writes it.
  const mocks = join(dir, 'mocks.jsonl');
  assert.equal(cli('call', 'tests/fixtures/kv-store.wasm', 'fastly:compute/http-incoming@0.1.0.handle(#req, #ready)', '--trace', mocks).code, 2);
  assert.deepEqual(observations(readFileSync(mocks, 'utf8'))[0].Export.args, ['#req', '#ready']);
  assert.equal(cli('call', 'tests/fixtures/kv-store.wasm', '--resume', mocks).code, 2);
  const twice = cli('call', 'tests/fixtures/kv-store.wasm', 'fastly:compute/http-incoming@0.1.0.handle(#req, #req)');
  assert.equal(twice.code, 1);
  assert.match(twice.err, /#req is passed twice/);
});

test('imports the guest can\'t wait in, as it is instantiated or in a destructor, take their answers', async () => {
  const component = join(dir, 'cannot-wait.wasm');
  writeFileSync(component, await parse(readFileSync('tests/node/fixtures/cannot-wait.wat', 'utf8')));
  const calls = ['test:cannot-wait/api.started()', 'new test:cannot-wait/api/r(5)', 'drop #r-1'];
  const started = ['--answer', 'test:cannot-wait/host.log(1) = 42'];
  const run = cli('call', component, ...calls, ...started, '--answer', 'test:cannot-wait/host.log(5) = 0', '--all');
  assert.equal(run.code, 0, run.out);
  assert.match(run.out, /^↳ test:cannot-wait\/host\.log\(1\)\n {2}= 42 {2}\(--answer 1\)\n› test:cannot-wait\/api\.started\(\)\n {2}= 42$/m);
  assert.match(run.out, /^› drop #r-1\n {2}↳ test:cannot-wait\/host\.log\(5\)\n {4}= 0 {2}\(--answer 2\)\n {2}= dropped$/m);
  // Without its answer, the component can't be instantiated.
  const unstarted = cli('call', component, ...calls, '--defaults', 'none');
  assert.equal(unstarted.code, 1);
  assert.match(unstarted.err, /No answer for test:cannot-wait\/host\.log\(1\), which the guest called while it was instantiated/);
  const undropped = cli('call', component, ...calls, ...started, '--defaults', 'none');
  assert.equal(undropped.code, 2, undropped.out);
  assert.match(undropped.out, /stopped: No answer for test:cannot-wait\/host\.log\(5\)/);
});

test('the HTTP response a handler sets on a mock outparam shows, once it is read', () => {
  const HTTP = 'public/wasi-http.wasm';
  const saved = join(dir, 'http.jsonl');
  const { code, out } = cli('call', HTTP, 'wasi:http/incoming-handler@0.2.3.handle(#incoming-request-1, #response-outparam-2)',
    '--all', '--trace', saved, ...[
    'wasi:http/types/incoming-request@0.2.3.headers(#borrow-incoming-request-1) = #fields-3',
    'wasi:http/types/fields@0.2.3.entries(#borrow-fields-3) = [("x-id", b"hi")]',
    'wasi:http/types/incoming-request@0.2.3.method(#borrow-incoming-request-1) = get',
    'wasi:http/types/incoming-request@0.2.3.scheme(#borrow-incoming-request-1) = none',
    'wasi:http/types/incoming-request@0.2.3.authority(#borrow-incoming-request-1) = none',
    'wasi:http/types/incoming-request@0.2.3.path-with-query(#borrow-incoming-request-1) = some("/")',
    'wasi:http/types/incoming-request@0.2.3.consume(#borrow-incoming-request-1) = ok(#incoming-body-4)',
    'wasi:http/types/incoming-body@0.2.3.stream(#borrow-incoming-body-4) = ok(#input-stream-5)',
    ].flatMap(value => ['--answer', value]));
  assert.equal(code, 0, out);
  // The run ends after the host has read the response, which the guest finishes after setting it.
  assert.match(out, /^ {2}↳ wasi:http\/types\/response-outparam@0\.2\.3\.set\(#response-outparam-2, ok\(#outgoing-response-1\)\)\n {4}= \(\)\n {4}\| HTTP 200\n {4}\| content-length: 30\n {4}\| \n {4}\| Hello, wasi:http\/proxy world!$/m);
  const text = readFileSync(saved, 'utf8');
  assert.ok(observations(text).some(row => row.Call?.method.endsWith('response-outparam@0.2.3.set')));
  assert.equal(observations(text).filter(row => row.Call?.method.endsWith('.entries')).length, 1);
  assert.equal(cli('replay', HTTP, saved).code, 0);
  // Setting it yourself shows the response too.
  const set = cli('call', HTTP, 'wasi:http/types/response-outparam@0.2.3.set(#outparam, err(internal-error(some("boom"))))');
  assert.equal(set.code, 0, set.out);
  assert.match(set.out, /^ {2}= \(\)\n {2}\| HTTP 500\n/m);
});

test('calls that the component doesn\'t have, or with invalid arguments, fail', () => {
  const missing = cli('call', CALC, 'docs:calculator/calculate.eval-expression(add, 1, 2)');
  assert.equal(missing.code, 1);
  assert.match(missing.err, /No export docs:calculator\/calculate\.eval-expression; did you mean docs:calculator\/calculate@0\.1\.0\.eval-expression\?/);
  const args = cli('call', CALC, 'docs:calculator/calculate@0.1.0.eval-expression(add, 1)');
  assert.equal(args.code, 1);
  const unborrowed = cli('call', RESOURCE, 'new exports/x(5)', 'exports/x.get-a(#x-1)');
  assert.equal(unborrowed.code, 1);
  assert.match(unborrowed.err, /Expected a handle like #borrow-x-1, got #x-1/);
  // The error lists the instances an argument could use.
  const owned = cli('call', RESOURCE, 'new exports/x(5)', 'exports.consume(#x-2)');
  assert.equal(owned.code, 1);
  assert.match(owned.err, /instances of x: #x-1 \(from new exports\/x\(5\); held by you\)/);
});
