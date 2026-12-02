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
    '  add the answer to the answers, e.g.:',
    '    docs:adder/add@0.1.0.add(1, 2) = <u32>',
    '',
  ].join('\n'));
});

test('a run printed from its first import has no note on earlier lines', () => {
  const { code, out } = cli('call', CALC, EVAL, '--answer', 'docs:adder/add@0.1.0.add(1, 2) = 3');
  assert.equal(code, 0);
  assert.equal(out, `› ${EVAL}\n  ↳ docs:adder/add@0.1.0.add(1, 2)\n    = 3  (--answer 1)\n  = 3\n`);
});

test('answers are used in order, and show where they came from', () => {
  const { code, out } = cli('call', CALC, EVAL, EVAL, '--all', '--answer', 'docs:adder/add@0.1.0.add = 3', '--answer', 'docs:adder/add@0.1.0.add(1, 2) = 4');
  assert.equal(code, 0);
  assert.deepEqual(out.split('\n').filter((line) => line.includes('=')), [
    '    = 3  (--answer 1)', '  = 3', '    = 4  (--answer 2)', '  = 4',
  ]);
});

test('an answer for another import, or other arguments, stops the run, saying where to restart', () => {
  const other = cli('call', CALC, EVAL, '--answer', 'docs:adder/add@0.1.0.sub = 3');
  assert.equal(other.code, 1);
  assert.match(other.out, /stopped: --answer 1: the answer is for docs:adder\/add@0\.1\.0\.sub, but the guest called docs:adder\/add@0\.1\.0\.add\(1, 2\)\. The guest's calls changed here, .*remove this line and the ones after it/);
  const args = cli('call', CALC, EVAL, '--answer', 'docs:adder/add@0.1.0.add(2, 1) = 3');
  assert.equal(args.code, 1);
  assert.match(args.out, /the answer is for docs:adder\/add@0\.1\.0\.add\(2, 1\).*if these arguments vary between runs, remove them from the line instead/);
  const invalid = cli('call', CALC, EVAL, '--answer', 'docs:adder/add@0.1.0.add = "3"');
  assert.equal(invalid.code, 1);
  assert.match(invalid.out, /--answer 1: "3" is no u32/);
  const method = cli('call', CALC, EVAL, '--answer', '#borrow-y-1.get-a = 3');
  assert.equal(method.code, 1);
  assert.match(method.err, /Write a method as resource\.method\(#borrow-x-1, …\)/);
});

test('an answer that the guest made no call for means the guest\'s calls changed', () => {
  const { code, out } = cli('call', CALC, EVAL, '--answer', 'docs:adder/add@0.1.0.add = 3', '--answer', 'docs:adder/add@0.1.0.add = 4');
  assert.equal(code, 1);
  assert.match(out, /stopped: --answer 2: the guest made no call for this answer\. The guest's calls changed here/);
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
  const answers = file('kv.txt', [
    '> fastly:compute/http-req/request@0.1.0.new()',
    'fastly:compute/http-req/request@0.1.0.new() = ok(#request-1)',
    '> fastly:compute/async-io/pollable@0.1.0.new-ready()',
    'fastly:compute/async-io/pollable@0.1.0.new-ready() = #pollable-2',
    '> fastly:compute/http-incoming@0.1.0.handle(#request-1, #pollable-2)',
    // The shim's calls are lines too, whose answers the guest gets.
    'wasi:random/insecure-seed@0.2.12.insecure-seed() = (1, 2)',
    'fastly:private/privileged-kv-store-service.get() = ok(#service-3)',
    'fastly:compute/compute-runtime@0.1.0.get-region() = "us-east"',
    'fastly:private/namespaces/service.open-backend(#borrow-service-3, "kiad700.storage-gateway.service.secretcdn.net") = ok(#backend-4)',
    'fastly:compute/backend/backend@0.1.0.get-name(#borrow-backend-4) = "kiad700.storage-gateway.service.secretcdn.net"',
    '',
  ].join('\n'));
  const { code, out } = cli('call', 'tests/fixtures/kv-store.wasm', '--answers', answers, '--imports', `fastly:private/service-jwt=${jwt}`);
  assert.equal(code, 2, out);
  assert.match(out, /↳ fastly:private\/service-jwt\.get-signed-auth-header\(#borrow-service-3, read\)\n {4}~ your JavaScript get-signed-auth-header wasn't called, as an argument is a mock/);
  assert.match(out, /warning: your JavaScript of fastly:private\/service-jwt\.get-signed-auth-header wasn't called where an argument was a mock/);
  // The stop says where the instances the call takes came from.
  assert.match(out, /^ {2}the call takes #service-3 \(from fastly:private\/privileged-kv-store-service\.get\(\); held by guest\)$/m);
});

test('imports implemented in JavaScript are recorded, and replay without it', () => {
  const add = file('add.js', 'export function add(a, b) { return a + b; }');
  const saved = join(dir, 'add.txt');
  const { code, out } = cli('call', CALC, EVAL, '--imports', `docs:adder/add=${add}`, '--save', saved);
  assert.equal(code, 0);
  assert.equal(out, `› ${EVAL}\n  ↳ docs:adder/add@0.1.0.add(1, 2)\n    = 3  (javascript)\n  = 3\n`);
  const text = readFileSync(saved, 'utf8');
  assert.match(text, /^\/\/! imports implemented in JavaScript: docs:adder\/add$/m);
  assert.match(text, /^docs:adder\/add@0\.1\.0\.add\(1, 2\) = 3$/m);
  // The recording answers the import; with --imports again, the JavaScript does.
  assert.match(cli('call', CALC, '--answers', saved).out, /= 3 {2}\(.*add\.txt:4\)$/m);
  assert.match(cli('call', CALC, '--answers', saved, '--imports', `docs:adder/add=${add}`).out, /= 3 {2}\(javascript\)$/m);
  // A template, all comments, implements nothing.
  const template = file('template.js', cli('template', CALC, 'docs:adder/add').out);
  cli('call', CALC, EVAL, '--imports', `docs:adder/add=${template}`, '--save', saved);
  assert.match(readFileSync(saved, 'utf8'), /^\/\/! imports implemented in JavaScript: none$/m);
});

test('a replay reads every label from the file: results, constructors, and the JavaScript\'s objects', () => {
  const y = file('y.js', [
    'export class Y {',
    '  constructor(a) { this.a = a; }',
    '  getA() { return this.a; }',
    '  setA(a) { this.a = a; }',
    '  static add(y, a) { return new Y(y.a + a); }',
    '}',
  ].join('\n'));
  const saved = join(dir, 'labels.txt');
  const calls = ['new exports/x(5)', 'exports/x.get-a(#borrow-x-1)', 'exports.test-imports()'];
  const run = cli('call', RESOURCE, ...calls, '--imports', `imports=${y}`, '--save', saved);
  assert.equal(run.code, 0, run.out);
  const text = readFileSync(saved, 'utf8');
  assert.match(text, /^> new exports\/x\(5\) = #x-1\n> exports\/x\.get-a\(#borrow-x-1\) = 5\n> exports\.test-imports\(\) = ok$/m);
  assert.match(text, /^new imports\/y\(10\) = #y-2$/m);
  assert.match(text, /^imports\/y\.add\(#y-2, 10\) = #y-3$/m);
  // The labels are the file's: renamed, they name the same instances, whether the JavaScript runs
  // again or mocks stand in for its objects.
  const renamed = file('renamed.txt', text.replace(/x-1/g, 'obj').replace(/y-3\b/g, 'sum'));
  for (const imports of [[], ['--imports', `imports=${y}`]]) {
    const replay = cli('call', RESOURCE, '--answers', renamed, '--all', ...imports);
    assert.equal(replay.code, 0, replay.out);
    assert.match(replay.out, /^› exports\/x\.get-a\(#borrow-obj\)$/m);
    assert.match(replay.out, /^ {2}↳ imports\/y\.add\(#y-2, 10\)\n {4}= #sum {2}\((javascript|.*renamed\.txt:\d+)\)$/m);
    assert.match(replay.out, /^ {2}↳ imports\/y\.get-a\(#borrow-sum\)$/m);
  }
  // A result that differs from the file's stops the run at its call.
  const differs = cli('call', RESOURCE, '--answers', file('differs.txt', text.replace('#borrow-x-1) = 5', '#borrow-x-1) = 6')));
  assert.equal(differs.code, 1, differs.out);
  assert.match(differs.out, /^stopped: .*differs\.txt:4: it returned 5, not 6\. If the guest changed, remove the result from the line/m);
  assert.doesNotMatch(differs.out, /exports\.test-imports/);
  const malformed = cli('call', RESOURCE, '--answers', file('malformed.txt', text.replace('#borrow-x-1) = 5', '#borrow-x-1) 5')));
  assert.match(malformed.err, /malformed\.txt:4: Expected `> call` or `> call = result`/);
  // A call line without a result isn't checked.
  assert.equal(cli('call', RESOURCE, '--answers', file('unchecked.txt', text.replace('#borrow-x-1) = 5', '#borrow-x-1)'))).code, 0);
  // A mock the guest constructs needs its answer, in order, as other imports do.
  const unanswered = cli('call', RESOURCE, '--answers', file('constructs.txt', text.replace(/^new imports\/y\(10\) = #y-2\n/m, '')));
  assert.equal(unanswered.code, 1, unanswered.out);
  assert.match(unanswered.out, /^stopped: .*constructs\.txt:6: the answer is for imports\/y\.get-a, but the guest called new imports\/y\(10\)/m);
});

test('every import the guest calls and every drop of its is a line, which a replay checks in order', () => {
  const saved = join(dir, 'checked.txt');
  const y = file('y-checked.js', [
    'export class Y {',
    '  constructor(a) { this.a = a; }',
    '  getA() { return this.a; }',
    '  setA(a) { this.a = a; }',
    '  static add(y, a) { return new Y(y.a + a); }',
    '}',
  ].join('\n'));
  assert.equal(cli('call', RESOURCE, 'exports.test-imports()', '--imports', `imports=${y}`, '--save', saved).code, 0);
  const text = readFileSync(saved, 'utf8');
  // A call that returns nothing has no `= …`; the guest's drops are lines of their own.
  assert.match(text, /^imports\/y\.get-a\(#borrow-y-1\) = 10\nimports\/y\.set-a\(#borrow-y-1, 20\)$/m);
  assert.match(text, /^imports\/y\.get-a\(#borrow-y-2\) = 30\ndrop #y-2$/m);
  assert.doesNotMatch(text, /^\/\/! (?!component-ui|imports implemented|WASI)/m);
  // The file replays as it is, with the JavaScript or with mocks in its place.
  assert.equal(cli('call', RESOURCE, '--answers', saved).code, 0);
  assert.equal(cli('call', RESOURCE, '--answers', saved, '--imports', `imports=${y}`).code, 0);
  // A line the guest doesn't get to, or a call or drop the file lacks, stops the run.
  const noSet = cli('call', RESOURCE, '--answers', file('no-set.txt', text.replace(/^imports\/y\.set-a\(#borrow-y-1, 20\)\n/m, '')));
  assert.equal(noSet.code, 1, noSet.out);
  assert.match(noSet.out, /^stopped: .*no-set\.txt:\d+: the answer is for imports\/y\.get-a, but the guest called imports\/y\.set-a\(#borrow-y-1, 20\)/m);
  const noDrop = cli('call', RESOURCE, '--answers', file('no-drop.txt', text.replace(/^drop #y-2\n/m, '')));
  assert.equal(noDrop.code, 1, noDrop.out);
  assert.match(noDrop.out, /^stopped: .*no-drop\.txt:\d+: the guest dropped #y-2, but the file has the answer for new imports\/y here/m);
  const extra = cli('call', RESOURCE, '--answers', file('extra.txt', text.replace(/^(drop #y-2\n)/m, '$1drop #y-1\n')));
  assert.equal(extra.code, 1, extra.out);
  assert.match(extra.out, /^stopped: .*extra\.txt:\d+: the guest called new imports\/y\(1\), but the file has it drop #y-1 here/m);
  // A call that returns nothing has no value to give.
  const valued = cli('call', RESOURCE, '--answers', file('valued.txt', text.replace('set-a(#borrow-y-1, 20)', 'set-a(#borrow-y-1, 20) = 5')));
  assert.equal(valued.code, 1, valued.out);
  assert.match(valued.out, /imports\/y\.set-a returns nothing; write the line without = 5/);
});

test('--trace writes the run as proxy-component\'s JSON Lines, which replays as its answers file does', () => {
  const y = file('y-trace.js', [
    'export class Y {',
    '  constructor(a) { this.a = a; }',
    '  getA() { return this.a; }',
    '  setA(a) { this.a = a; }',
    '  static add(y, a) { return new Y(y.a + a); }',
    '}',
  ].join('\n'));
  const [saved, trace, again] = ['traced.txt', 'run.jsonl', 'again.jsonl'].map((name) => join(dir, name));
  const calls = ['new exports/x(5)', 'exports.test-imports()', 'exports/x.get-a(#borrow-x-1)', 'drop #x-1'];
  assert.equal(cli('call', RESOURCE, ...calls, '--imports', `imports=${y}`, '--save', saved, '--trace', trace).code, 0);
  const entries = readFileSync(trace, 'utf8').trimEnd().split('\n').map((line) => JSON.parse(line));
  assert.deepEqual(entries.slice(0, 5), [
    { ExportArgs: { method: 'new exports/x', args: ['5'] } },
    { ExportRet: { method: 'new exports/x', ret: '#x-1' } },
    { ExportArgs: { method: 'exports.test-imports', args: [] } },
    { ImportArgs: { method: 'new imports/y', args: ['10'] } },
    { ImportRet: { method: 'new imports/y', ret: '#y-2' } },
  ]);
  assert.deepEqual(entries.slice(-4), [
    { ExportRet: { method: 'exports.test-imports', ret: 'ok' } },
    { ExportArgs: { method: 'exports/x.get-a', args: ['#borrow-x-1'] } },
    { ExportRet: { method: 'exports/x.get-a', ret: '5' } },
    { ExportDrop: { handle: '#x-1' } },
  ]);
  assert.ok(entries.some((e) => JSON.stringify(e) === '{"ImportRet":{"method":"imports/y.set-a","ret":null}}'));
  assert.ok(entries.some((e) => JSON.stringify(e) === '{"ImportDrop":{"handle":"#y-3"}}'));
  // The trace replays with mocks, or with the JavaScript, and writes itself again; its answers
  // file is the one the run saved.
  for (const options of [[], ['--imports', `imports=${y}`], ['--no-wasi-shim']]) {
    const replay = cli('call', RESOURCE, '--answers', trace, ...options, '--trace', again, '--save', join(dir, 'from-trace.txt'));
    assert.equal(replay.code, 0, replay.out);
    assert.equal(readFileSync(again, 'utf8'), readFileSync(trace, 'utf8'));
  }
  assert.equal(readFileSync(join(dir, 'from-trace.txt'), 'utf8').replace(/^\/\/!.*\n/gm, ''), readFileSync(saved, 'utf8').replace(/^\/\/!.*\n/gm, '').replace(/$/gm, ''));
  // It is checked as strictly: a result, an import's arguments, a drop.
  const edited = (name: string, from: string, to: string) => file(name, readFileSync(trace, 'utf8').replace(from, to));
  const result = cli('call', RESOURCE, '--answers', edited('result.jsonl', '"ret":"5"', '"ret":"6"'));
  assert.equal(result.code, 1, result.out);
  assert.match(result.out, /^stopped: .*result\.jsonl:\d+: it returned 5, not 6\./m);
  const args = cli('call', RESOURCE, '--answers', edited('args.jsonl', '"args":["#borrow-y-2","20"]', '"args":["#borrow-y-2","21"]'));
  assert.equal(args.code, 1, args.out);
  assert.match(args.out, /^stopped: .*args\.jsonl:\d+: the answer is for imports\/y\.set-a\(#borrow-y-2, 21\), but the guest called imports\/y\.set-a\(#borrow-y-2, 20\)/m);
  const drop = cli('call', RESOURCE, '--answers', edited('drop.jsonl', '{"ImportDrop":{"handle":"#y-3"}}\n', ''));
  assert.equal(drop.code, 1, drop.out);
  assert.match(drop.out, /^stopped: .*drop\.jsonl:\d+: the guest dropped #y-3, but the file has the answer for new imports\/y here/m);
});

test('the shim\'s WASI is recorded, and a replay gives the guest the same answers', () => {
  const saved = join(dir, 'shim.txt');
  const { code, out } = cli('call', 'public/printer.wasm', 'greet("Ada")', '--save', saved);
  assert.equal(code, 0, out);
  assert.match(out, /^ {2}↳ wasi:io\/streams\/output-stream@0\.2\.9\.write\(#borrow-output-stream-1, b"Hello, Ada!\\n"\)\n {4}= ok {2}\(wasi\)$/m);
  const text = readFileSync(saved, 'utf8');
  assert.match(text, /^wasi:cli\/stdout@0\.2\.9\.get-stdout\(\) = #output-stream-1$/m);
  // With the shim, the guest gets the recorded answers in place of the shim's, e.g. another
  // `check-write`; the stream is the shim's own, with the id the file says.
  const replayed = file('shim-4k.txt', text.replace(/ok\(\d+\)/g, 'ok(4096)'));
  const replay = cli('call', 'public/printer.wasm', '--answers', replayed, '--all', '--save', replayed);
  assert.equal(replay.code, 0, replay.out);
  assert.match(replay.out, /get-stdout\(\)\n {4}= #output-stream-1 {2}\(.*shim-4k\.txt:4\)$/m);
  assert.match(replay.out, /check-write\(#borrow-output-stream-1\)\n {4}= ok\(4096\) {2}\(.*shim-4k\.txt:5\)$/m);
  assert.match(replay.out, /^ {2}\[stdout\] Hello, Ada!$/m);
  assert.match(readFileSync(replayed, 'utf8'), /^wasi:io\/streams\/output-stream@0\.2\.9\.check-write\(#borrow-output-stream-1\) = ok\(4096\)$/m);
  // Without the shim, the file answers WASI as any other import.
  assert.equal(cli('call', 'public/printer.wasm', '--answers', saved, '--no-wasi-shim').code, 0);
  // A guest whose WASI calls differ stops where they do.
  const bob = file('shim-bob.txt', text.replace('greet("Ada")', 'greet("Bob")'));
  const changed = cli('call', 'public/printer.wasm', '--answers', bob);
  assert.equal(changed.code, 1, changed.out);
  assert.match(changed.out, /^stopped: .*shim-bob\.txt:6: the answer is for wasi:io\/streams\/output-stream@0\.2\.9\.write\(#borrow-output-stream-1, b"Hello, Ada!\\n"\), but the guest called .*b"Hello, Bob!\\n"\)/m);
});

test('methods take their instance first, and answers cover the run up to their end', () => {
  // As tests/e2e/dialog.spec.ts answers them in the UI. Answers apply in order until they run
  // out, so these include those of the happy path, as --save writes them.
  const answers = file('resource.txt', `// exports.test-imports()
new imports/y(10) = #y-2
imports/y.get-a(#borrow-y-2) = 10
imports/y.set-a(#borrow-y-2, 20)
imports/y.get-a(#borrow-y-2) = 20
imports/y.add(#y-2, 10) = #y-3  // default
imports/y.get-a(#borrow-y-3) = 30
drop #y-3
new imports/y(1) = #y-4
new imports/y(2) = #y-5
imports/y.get-a(#borrow-y-4) = 1
imports/y.get-a(#borrow-y-5) = 2
imports/y.set-a(#borrow-y-4, 10)
imports/y.set-a(#borrow-y-5, 20)
imports/y.get-a = 10
imports/y.get-a = 20
imports/y.add(#y-4, 20) = #y-6  // default
imports/y.add(#y-5, 30) = #y-7  // default
imports/y.get-a(#borrow-y-6) = 30
imports/y.get-a(#borrow-y-7) = 50
drop #y-6
drop #y-7
`);
  const { code, out } = cli('call', RESOURCE, 'new exports/x(5)', 'exports/x.get-a(#borrow-x-1)', 'exports.test-imports()', '--answers', answers, '--all');
  assert.equal(code, 0, out);
  const lines = out.split('\n');
  assert.deepEqual(lines.slice(0, 4), ['› new exports/x(5)', '  = #x-1', '› exports/x.get-a(#borrow-x-1)', '  = 5']);
  assert.ok(lines.includes('  ↳ imports/y.add(#y-2, 10)'));
  // A free label is a new mock, under that label.
  assert.ok(lines.includes(`    = #y-3  (${answers}:6)`));
  assert.ok(lines.includes(`    = 30  (${answers}:7)`));
  assert.equal(lines.at(-2), '  = ok');
});

// Replaces the first `?` of the answers file with the value.
function fill(path: string, value: string) {
  writeFileSync(path, readFileSync(path, 'utf8').replace(/ = \?  \/\/ expects .*$/m, ` = ${value}`));
}

test('--save writes a file that reproduces the run, with a ? where it stopped', () => {
  const saved = join(dir, 'saved.txt');
  const first = cli('call', RESOURCE, 'new exports/x(5)', 'exports.test-imports()', 'exports/x.get-a(#borrow-x-1)', '--save', saved);
  assert.equal(first.code, 2);
  assert.match(first.out, new RegExp(`replace the \\? at ${saved}:6 with the answer, and run again`));
  assert.equal(readFileSync(saved, 'utf8'), [
    '//! component-ui call public/resource.wasm --defaults eager',
    '//! imports implemented in JavaScript: none',
    // A call's result is data, which a replay checks.
    '> new exports/x(5) = #x-1',
    // A call that hasn't returned has none.
    '> exports.test-imports()',
    // A mock's constructor is answered with the label the mock takes.
    'new imports/y(10) = #y-2',
    'imports/y.get-a(#borrow-y-2) = ?  // expects s32',
    // The calls the run didn't get to.
    '> exports/x.get-a(#borrow-x-1)',
    '',
  ].join('\n'));
  // The calls come from the file now; filling in each ? runs on to the next one.
  for (const value of ['10', '20', '30', '1', '2', '10', '20', '30']) {
    fill(saved, value);
    assert.equal(cli('call', RESOURCE, '--answers', saved, '--save', saved).code, 2);
  }
  fill(saved, '50');
  const last = cli('call', RESOURCE, '--answers', saved, '--save', saved);
  assert.equal(last.code, 0, last.out);
  const text = readFileSync(saved, 'utf8');
  // New mocks show by the labels the run gave them.
  assert.match(text, /^imports\/y\.add\(#y-2, 10\) = #y-3 {2}\/\/ default$/m);
  assert.match(text, /^imports\/y\.get-a\(#borrow-y-3\) = 30$/m);
  assert.match(text, /^> exports\.test-imports\(\) = ok$/m);
  // Imports that return nothing have lines too, which a replay checks, e.g. the set-a that makes
  // the next get-a's answer differ.
  assert.match(text, /^imports\/y\.get-a\(#borrow-y-2\) = 10\nimports\/y\.set-a\(#borrow-y-2, 20\)\nimports\/y\.get-a\(#borrow-y-2\) = 20$/m);
  assert.match(text, /^new imports\/y\(2\) = #y-5$/m);
  // The guest's drops of host instances show too, though they call no import.
  assert.match(text, /^imports\/y\.get-a\(#borrow-y-3\) = 30\ndrop #y-3$/m);
  // The file reproduces the run, and saves as it is.
  assert.equal(cli('call', RESOURCE, '--answers', saved, '--save', saved).code, 0);
  assert.equal(readFileSync(saved, 'utf8'), text);
  // A new mock takes the label its answer gives it, which the lines after it then refer to.
  const edited = file('edited.txt', text.replace('= #y-3  // default', '= #y-10'));
  const mock = cli('call', RESOURCE, '--answers', edited);
  assert.equal(mock.code, 1);
  assert.match(mock.out, /edited\.txt:\d+: the answer is for imports\/y\.get-a\(#borrow-y-3\), but the guest called imports\/y\.get-a\(#borrow-y-10\)/);
  // An answer the guest's checks fail on changes its calls: it reports the failure through WASI,
  // which the file doesn't have there, so the run stops at that call.
  const trap = cli('call', RESOURCE, '--answers', file('trap.txt', text.replace('#borrow-y-2) = 20', '#borrow-y-2) = 21')));
  assert.equal(trap.code, 1, trap.out);
  assert.match(trap.out, /^stopped: .*trap\.txt:\d+: the answer is for imports\/y\.add, but the guest called wasi:cli\/stdin@0\.2\.0\.get-stdin\(\)/m);
  // A call that traps where the file ends exits with 3.
  const end = cli('call', RESOURCE, 'exports.test-imports()', '--answer', 'new imports/y(10) = #y-1', '--answer', 'imports/y.get-a(#borrow-y-1) = !trap');
  assert.equal(end.code, 3, end.out);
  // Calls given on the command line must be the file's.
  const calls = cli('call', RESOURCE, 'exports.consume(#x-1)', '--answers', saved);
  assert.equal(calls.code, 1);
  assert.match(calls.err, /The calls differ from those of the answers/);
});

test('--defaults careful answers with new mocks, needs the arguments of each answer, and none answers nothing', () => {
  const answers = file('careful.txt', '> exports.test-imports()\nnew imports/y(10) = #y-1\nimports/y.get-a(#borrow-y-1) = 10\nimports/y.set-a(#borrow-y-1, 20)\nimports/y.get-a(#borrow-y-1) = 20\n');
  const careful = cli('call', RESOURCE, '--answers', answers, '--defaults', 'careful');
  assert.equal(careful.code, 2);
  // An import's result can't send an instance back, so a new mock is the only choice.
  assert.match(careful.out, /↳ imports\/y\.add\(#y-1, 10\)\n {4}= #y-2 {2}\(default\)\n/);
  assert.match(careful.out, /stopped: No answer for imports\/y\.get-a\(#borrow-y-2\)\n {2}expects s32\n {2}the call takes #y-2 \(from imports\/y\.add\(#y-1, 10\); held by guest\)\n/);
  // Answers must give their arguments.
  const unpinned = cli('call', RESOURCE, '--answers', file('unpinned.txt', '> exports.test-imports()\nimports/y.get-a = 10\n'), '--defaults', 'careful');
  assert.equal(unpinned.code, 1);
  assert.match(unpinned.err, /unpinned\.txt:2: --defaults careful needs the arguments of each answer/);
  const none = cli('call', CALC, EVAL, '--defaults', 'none', '--imports', `docs:adder/add=${file('add2.js', 'export function add(a, b) { return a + b; }')}`);
  assert.equal(none.code, 0);
  const host = cli('call', 'tests/fixtures/kv-store.wasm', 'fastly:compute/http-req/request@0.1.0.new()', '--defaults', 'none');
  assert.equal(host.code, 2);
  assert.match(host.out, /stopped: No answer for fastly:compute\/http-req\/request@0\.1\.0\.new\(\)/);
});

test('calls can drop instances, and pass new mocks under labels of their own', () => {
  const dropped = join(dir, 'dropped.txt');
  const drop = cli('call', RESOURCE, 'new exports/x(5)', 'drop #x-1', '--save', dropped);
  assert.equal(drop.code, 0, drop.out);
  // A drop has no result, unless it failed.
  assert.match(readFileSync(dropped, 'utf8'), /^> new exports\/x\(5\) = #x-1\n> drop #x-1$/m);
  assert.equal(cli('call', RESOURCE, '--answers', dropped).code, 0);
  assert.match(cli('call', RESOURCE, 'drop #x-9').err, /No instance #x-9/);
  // A label no instance has is a new mock, under that label, as the file writes it.
  const mocks = join(dir, 'mocks.txt');
  assert.equal(cli('call', 'tests/fixtures/kv-store.wasm', 'fastly:compute/http-incoming@0.1.0.handle(#req, #ready)', '--save', mocks).code, 2);
  assert.match(readFileSync(mocks, 'utf8'), /^> fastly:compute\/http-incoming@0\.1\.0\.handle\(#req, #ready\)$/m);
  // The shim's WASI answers are in the file, which a replay without the shim uses.
  assert.equal(cli('call', 'tests/fixtures/kv-store.wasm', '--answers', mocks, '--no-wasi-shim').code, 2);
  // One label is one resource.
  const twice = cli('call', 'tests/fixtures/kv-store.wasm', 'fastly:compute/http-incoming@0.1.0.handle(#req, #req)');
  assert.equal(twice.code, 1);
  assert.match(twice.err, /#req is passed twice/);
});

test('only instances the UI holds can be dropped; the log shows what happened to the others', () => {
  const moved = cli('call', RESOURCE, 'new exports/x(5)', 'exports.consume(#x-1)', 'drop #x-1');
  assert.equal(moved.code, 1);
  assert.match(moved.err, /No instance #x-1 to drop: it was moved into exports\.consume\(#x-1\)/);
  assert.match(cli('call', RESOURCE, 'new exports/x(5)', 'drop #x-1', 'drop #x-1').err, /No instance #x-1 to drop: it was dropped$/m);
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
  // A destructor's import stops the run like any other, with a ? to fill in.
  const saved = join(dir, 'cannot-wait.txt');
  const undropped = cli('call', component, ...calls, ...started, '--defaults', 'none', '--save', saved);
  assert.equal(undropped.code, 2, undropped.out);
  assert.match(undropped.out, /stopped: No answer for test:cannot-wait\/host\.log\(5\)/);
  assert.match(readFileSync(saved, 'utf8'), /^test:cannot-wait\/host\.log\(5\) = \? /m);
});

test('instances an answer or an argument could use are listed', () => {
  const owned = cli('call', RESOURCE, 'new exports/x(5)', 'exports.consume(#x-2)');
  assert.equal(owned.code, 1);
  assert.match(owned.err, /instances of x: #x-1 \(from new exports\/x\(5\); held by you\)/);
});

test('--no-wasi-shim answers WASI like any other import, and records it', () => {
  const PRINTER = 'public/printer.wasm';
  // WASI imports are mocked, and can be implemented in JavaScript.
  const inspected = cli('inspect', PRINTER, '--no-wasi-shim').out;
  assert.match(inspected, /^ {2}wasi:cli\/stdout@0\.2\.9\.get-stdout\(\) -> output-stream$/m);
  assert.match(inspected, /^Packages to implement with --imports: .*wasi:cli\/stdout/m);
  assert.doesNotMatch(cli('inspect', PRINTER).out, /get-stdout/);
  const saved = join(dir, 'wasi.txt');
  const first = cli('call', PRINTER, 'greet("Ada")', '--no-wasi-shim', '--save', saved);
  assert.equal(first.code, 2);
  // The writes to stdout are calls, not output.
  assert.doesNotMatch(first.out, /\[stdout\]/);
  for (let i = 0; i < 2; i++) {
    fill(saved, 'ok(4096)');
    assert.equal(cli('call', PRINTER, '--answers', saved, '--save', saved, '--no-wasi-shim').code, i === 0 ? 2 : 0);
  }
  assert.equal(readFileSync(saved, 'utf8'), [
    '//! component-ui call public/printer.wasm --defaults eager --no-wasi-shim',
    '//! imports implemented in JavaScript: none',
    '> greet("Ada") = "greeted Ada"',
    'wasi:cli/stdout@0.2.9.get-stdout() = #output-stream-1  // default',
    'wasi:io/streams/output-stream@0.2.9.check-write(#borrow-output-stream-1) = ok(4096)',
    'wasi:io/streams/output-stream@0.2.9.write(#borrow-output-stream-1, b"Hello, Ada!\\n") = ok  // default',
    'wasi:io/streams/output-stream@0.2.9.blocking-flush(#borrow-output-stream-1) = ok  // default',
    'wasi:io/streams/output-stream@0.2.9.check-write(#borrow-output-stream-1) = ok(4096)',
    'wasi:io/streams/output-stream@0.2.9.write(#borrow-output-stream-1, b"second line\\n") = ok  // default',
    'wasi:io/streams/output-stream@0.2.9.blocking-flush(#borrow-output-stream-1) = ok  // default',
    '',
  ].join('\n'));
  // The file means the same with the shim: the shim runs, and its calls are checked against the
  // file, whose answers the guest gets.
  const shim = cli('call', PRINTER, '--answers', saved, '--save', saved, '--all');
  assert.equal(shim.code, 0, shim.out);
  assert.match(shim.out, /\[stdout\] Hello, Ada!/);
  assert.match(readFileSync(saved, 'utf8'), /^wasi:io\/streams\/output-stream@0\.2\.9\.check-write\(#borrow-output-stream-1\) = ok\(4096\)$/m);
});

test('the HTTP response a handler sets on a mock outparam shows, once it is read', () => {
  const HTTP = 'public/wasi-http.wasm';
  const answers = file('http.txt', [
    '> wasi:http/incoming-handler@0.2.3.handle(#incoming-request-1, #response-outparam-2)',
    'wasi:http/types/incoming-request@0.2.3.headers(#borrow-incoming-request-1) = #fields-3',
    'wasi:http/types/fields@0.2.3.entries(#borrow-fields-3) = [("x-id", b"hi")]',
    'drop #fields-3',
    'wasi:http/types/incoming-request@0.2.3.method(#borrow-incoming-request-1) = get',
    'wasi:http/types/incoming-request@0.2.3.scheme(#borrow-incoming-request-1) = none',
    'wasi:http/types/incoming-request@0.2.3.authority(#borrow-incoming-request-1) = none',
    'wasi:http/types/incoming-request@0.2.3.path-with-query(#borrow-incoming-request-1) = some("/")',
    'wasi:http/types/incoming-request@0.2.3.consume(#borrow-incoming-request-1) = ok(#incoming-body-4)',
    'wasi:http/types/incoming-body@0.2.3.stream(#borrow-incoming-body-4) = ok(#input-stream-5)',
    '',
  ].join('\n'));
  const saved = join(dir, 'http-saved.txt');
  const { code, out } = cli('call', HTTP, '--answers', answers, '--all', '--save', saved);
  assert.equal(code, 0, out);
  // The run ends after the host has read the response, which the guest finishes after setting it.
  assert.match(out, /^ {2}↳ wasi:http\/types\/response-outparam@0\.2\.3\.set\(#response-outparam-2, ok\(#outgoing-response-7\)\)\n {4}= \(\)\n {4}\| HTTP 200\n {4}\| content-length: 30\n {4}\| \n {4}\| Hello, wasi:http\/proxy world!$/m);
  const text = readFileSync(saved, 'utf8');
  assert.match(text, /^wasi:http\/types\/response-outparam@0\.2\.3\.set\(#response-outparam-2, ok\(#outgoing-response-7\)\)$/m);
  // Reading the response isn't the guest's call, so the file doesn't have it, and replays.
  assert.doesNotMatch(text, /fields@0\.2\.3\.entries\(#borrow-fields-6\)/);
  assert.equal(cli('call', HTTP, '--answers', saved, '--no-wasi-shim').code, 0);
  // Setting it yourself shows the response too.
  const set = cli('call', HTTP, 'wasi:http/types/response-outparam@0.2.3.set(#outparam, err(internal-error(some("boom"))))');
  assert.equal(set.code, 0, set.out);
  assert.match(set.out, /^ {2}= \(\)\n {2}\| HTTP 500\n/m);
});

test('a list<u8> of text shows as b"…", and answers may use it', () => {
  const { out } = cli('call', 'tests/fixtures/kv-store.wasm', 'fastly:compute/http-req/request@0.1.0.new()',
    'fastly:compute/http-req/request@0.1.0.insert-header(#borrow-request-1, "x", b"cache MISS\\x00")',
    'fastly:compute/http-req/request@0.1.0.insert-header(#borrow-request-1, "y", b"MISS\\x00")');
  assert.match(out, /insert-header\(#borrow-request-1, "x", b"cache MISS\\x00"\)/);
  // Less than 90% text shows as the list.
  assert.match(out, /insert-header\(#borrow-request-1, "y", \[77, 73, 83, 83, 0\]\)/);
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
});
