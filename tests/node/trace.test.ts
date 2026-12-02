import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isTrace, parseTrace } from '../../src/trace';

// The start of proxy-component's tests/fixtures/proxy-run/lend.trace.
const LEND = [
  '{"ExportArgs":{"method":"test:guest/api@0.1.0.run","args":["{x: 2, y: 0, label: none}","#borrow-c"]}}',
  '{"ImportArgs":{"method":"test:host/types/counter@0.1.0.add","args":["#borrow-c","2"]}}',
  '{"ImportRet":{"method":"test:host/types/counter@0.1.0.add","ret":null}}',
  '{"ImportArgs":{"method":"test:host/types@0.1.0.open","args":["\\"tmp\\""]}}',
  '{"ImportRet":{"method":"test:host/types@0.1.0.open","ret":"ok(#t)"}}',
  '{"ImportDrop":{"handle":"#t"}}',
  '{"ImportArgs":{"method":"test:host/types/counter@0.1.0.get","args":["#borrow-c"]}}',
  '{"ImportRet":{"method":"test:host/types/counter@0.1.0.get","ret":"7"}}',
  '{"ExportRet":{"method":"test:guest/api@0.1.0.run","ret":"[7, 0, 0, 0]"}}',
  '{"ExportDrop":{"handle":"#c"}}',
].join('\n');

// A line as the answers file writes it, to compare lines by.
function written(line: ReturnType<typeof parseTrace>[number]): string {
  switch (line.kind) {
    case 'call':
      return `${line.source} > ${line.call}${line.result === undefined ? '' : ` = ${line.result}`}`;
    case 'drop':
      return `${line.source} drop #${line.label}`;
    case 'answer':
      return `${line.source} ${line.callee}(${line.args})${line.none ? '' : ` = ${line.value ?? '!trap'}`}`;
  }
}

test('a trace reads as the lines of an answers file', () => {
  assert.ok(isTrace(`\n${LEND}`));
  assert.ok(!isTrace('//! component-ui call x.wasm\n> f()'));
  assert.deepEqual(parseTrace(LEND, 'lend.trace').map(written), [
    'lend.trace:1 > test:guest/api@0.1.0.run({x: 2, y: 0, label: none}, #borrow-c) = [7, 0, 0, 0]',
    'lend.trace:2 test:host/types/counter@0.1.0.add(#borrow-c, 2)',
    'lend.trace:4 test:host/types@0.1.0.open("tmp") = ok(#t)',
    'lend.trace:6 drop #t',
    'lend.trace:7 test:host/types/counter@0.1.0.get(#borrow-c) = 7',
    'lend.trace:10 > drop #c',
  ]);
});

test('a trace\'s calls without a return: an export not checked, an import that traps', () => {
  const lines = parseTrace([
    'output the run printed',
    '{"ExportArgs":{"method":"f","args":[]}}',
    '{"ImportArgs":{"method":"wasi:cli/exit@0.2.6.exit","args":["err"]}}',
    '{"ExportArgs":{"method":"g","args":["1"]}}',
    '{"ExportRet":{"method":"g","ret":null}}',
  ].join('\n'), 't.jsonl');
  assert.deepEqual(lines.map(written), ['t.jsonl:2 > f()', 't.jsonl:3 wasi:cli/exit@0.2.6.exit(err) = !trap', 't.jsonl:4 > g(1) = ()']);
});

test('a trace whose entries don\'t follow each other is rejected', () => {
  assert.throws(() => parseTrace('{"ImportRet":{"method":"m","ret":"1"}}', 't'), /^Error: t:1: a return without a call/);
  assert.throws(() => parseTrace('{"ExportArgs":{"method":"f","args":[]}}\n{"ExportRet":{"method":"g","ret":null}}', 't'),
    /^Error: t:2: the return of g, but the call is to f/);
  assert.throws(() => parseTrace('{"ImportArgs":{"args":[]}}', 't'), /^Error: t:1: the trace doesn't name the import/);
  assert.throws(() => parseTrace('{"ImportDrop":{"handle":"t"}}', 't'), /^Error: t:1: expected a handle, e.g. #y-3, got t/);
  assert.throws(() => parseTrace('{"Call":{}}', 't'), /^Error: t:1: expected one of ExportArgs/);
  assert.throws(() => parseTrace('{"ExportArgs":{"method":"f"}}', 't'), /^Error: t:1: invalid ExportArgs/);
});
