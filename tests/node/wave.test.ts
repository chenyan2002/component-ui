import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as WIT from '../../src/wit';
import { Giver, INVALID, MockFactory, parseArgs, parseDraft, TextDraft } from '../../src/draft';
import { ResourceRegistry } from '../../src/resources';
import { canonicalWave, formatValue, parseWave } from '../../src/wave';

// WAVE is written and read by crates/bindgen, with proxy-component's wasm-wave.

const registry = new ResourceRegistry();

function format(t: WIT.Type, value: any): string {
  return formatValue(registry, t, value);
}

// Reads the text as a value of the type, as the UI would take it from a form.
function parse(t: WIT.Type, text: string): any {
  const value = parseDraft(t, parseWave(t, text), registry);
  assert.notEqual(value, INVALID, `${text} is no valid ${t.name}`);
  return value;
}

const point = WIT.Record({ x: WIT.S32, label: WIT.Opt(WIT.String) });

test('values are written as proxy-component writes them, and read back as the same values', () => {
  const cases: Array<[WIT.Type, any, string]> = [
    // Fields that are `none` are left out.
    [point, { x: 1, label: 'a' }, '{x: 1, label: some("a")}'],
    [point, { x: 0, label: null }, '{x: 0}'],
    [point, { x: -5, label: 'a, b)' }, '{x: -5, label: some("a, b)")}'],
    [WIT.Record({ label: WIT.Opt(WIT.String) }), { label: null }, '{:}'],
    // Both quotes are escaped, and so are characters Rust doesn't print as they are.
    [WIT.String, `it's "q"\n`, String.raw`"it\'s \"q\"\n"`],
    [WIT.String, 'e\u0301\u200b', String.raw`"e\u{301}\u{200b}"`],
    [WIT.String, '\u{1F44B}é', '"\u{1F44B}é"'],
    [WIT.Char, '"', String.raw`'\"'`],
    // Floats have no exponent, and an `f32` its shortest digits.
    [WIT.F64, 1e21, '1000000000000000000000'],
    [WIT.F64, 1e-7, '0.0000001'],
    [WIT.F32, 0.1, '0.1'],
    [WIT.F64, NaN, 'nan'],
    [WIT.F64, Infinity, 'inf'],
    [WIT.F64, -Infinity, '-inf'],
    [WIT.F64, -0, '-0'],
    [WIT.U64, 2n ** 64n - 1n, '18446744073709551615'],
    [WIT.S64, -(2n ** 63n), '-9223372036854775808'],
    [WIT.Vec(WIT.U8), new Uint8Array([1, 2]), '[1, 2]'],
    [WIT.Vec(WIT.U8), new Uint8Array([0xff, 0]), '[255, 0]'],
    [WIT.Vec(WIT.U16), [77, 73], '[77, 73]'],
    [WIT.Opt(WIT.Opt(WIT.U32)), { tag: 'some', val: null }, 'some(none)'],
    [WIT.Opt(WIT.Opt(WIT.U32)), { tag: 'some', val: 7 }, 'some(some(7))'],
    [WIT.Result(WIT.Null, WIT.String), { tag: 'ok' }, 'ok'],
    [WIT.Result(WIT.Null, WIT.String), { tag: 'err', val: 'x' }, 'err("x")'],
    [WIT.Result(WIT.U8, WIT.String), { tag: 'err', val: 'bad' }, 'err("bad")'],
    // Cases that are keywords are escaped.
    [WIT.Variant({ none: WIT.Null, some: WIT.U8 }), { tag: 'some', val: 3 }, '%some(3)'],
    [WIT.Variant({ none: WIT.Null, some: WIT.U8 }), { tag: 'none', val: null }, '%none'],
    [WIT.Enum(['true', 'b']), 'true', '%true'],
    [WIT.Flags(['read', 'write']), { read: true, write: false }, '{read}'],
    [WIT.Tuple([WIT.Bool, WIT.Char]), [true, 'x'], "(true, 'x')"],
    [WIT.Vec(WIT.Tuple([WIT.Enum(['true', 'b']), WIT.Char])), [['true', "'"], ['b', '\\']], String.raw`[(%true, '\''), (b, '\\')]`],
  ];
  for (const [t, value, text] of cases) {
    assert.equal(format(t, value), text, t.name);
    assert.equal(format(t, parse(t, text)), text, `${t.name}: ${text}`);
  }
});

test('values that don\'t match their type are shown as invalid', () => {
  assert.equal(format(WIT.U32, 3.5), '<invalid u32>');
  assert.equal(format(WIT.U8, 256), '<invalid u8>');
  assert.equal(format(WIT.Bool, 'yes'), '<invalid bool>');
  assert.equal(format(WIT.Char, 'ab'), '<invalid char>');
  assert.equal(format(WIT.Enum(['a']), 'b'), '<invalid enum { a }>');
});

test('WAVE that only reads, e.g. with exponents or without the none fields', () => {
  assert.deepEqual(parse(point, '{x: 2}'), { x: 2, label: null });
  assert.deepEqual(parse(point, '{label: some("z"), x: 2}'), { x: 2, label: 'z' });
  assert.equal(parse(WIT.F64, '1.5e3'), 1500);
  assert.equal(parse(WIT.F64, 'inf'), Infinity);
  assert.equal(parse(WIT.String, '"\\u{1F44B}"'), '\u{1F44B}');
});

test('text that isn\'t WAVE of the type is rejected, e.g. fields the record doesn\'t have', () => {
  assert.throws(() => parseWave(WIT.U32, '"a"'), /invalid value type|expected/i);
  assert.throws(() => parseWave(WIT.U8, '300'));
  assert.throws(() => parseWave(WIT.Enum(['a']), 'b'));
  assert.throws(() => parseWave(point, '{x: 1, y: 2}'));
  // So a misspelled optional field doesn't quietly read as `none`.
  assert.throws(() => parseWave(point, '{x: 1, lable: some("a")}'));
});

test('streams, futures and error contexts use opaque WAVE handles', () => {
  const pair = WIT.Tuple([WIT.Stream(WIT.U32), WIT.Future(WIT.U32)]);
  assert.equal(canonicalWave(pair, '(#stream-2,#future-2)'), '(#stream-2, #future-2)');
  assert.equal(parseWave(pair, '(#stream-1, #future-1)').kind, 'fields');
  assert.equal(canonicalWave(WIT.ErrorContext, '#error-context-2'), '#error-context-2');
});

test('handles select instances by label, and a free label makes a new mock', () => {
  const rec = WIT.Rec();
  const y = WIT.Resource('Y', {}, 'imports');
  rec.fill(y);
  // A host object the UI holds gets a label of its own.
  const registry = new ResourceRegistry([WIT.Interface('imports', {}, { Y: rec })]);
  const mock: MockFactory = { canMock: () => true, create: () => ({}) };
  const format = (t: WIT.Type, value: any) => formatValue(registry, t, value);
  const parse = (t: WIT.Type, text: string, giver: Giver = 'ui') => parseDraft(t, parseWave(t, text), registry, mock, giver);
  const instance = registry.hold(y, {}, 'test');
  assert.equal(instance.id, 'y-1');
  assert.equal(format(WIT.Owned(rec), instance.obj), '#y-1');
  assert.equal(format(WIT.Borrow(rec), instance.obj), '#borrow-y-1');
  assert.equal(format(WIT.Owned(rec), {}), '#<y>');
  // The UI passes the host objects it holds.
  assert.equal(parse(WIT.Owned(rec), '#y-1'), instance.obj);
  assert.equal(parse(WIT.Borrow(rec), '#borrow-y-1'), instance.obj);
  // As in proxy-component, only a borrow has the prefix.
  for (const [t, text] of [[WIT.Borrow(rec), '#y-1'], [WIT.Owned(rec), '#borrow-y-1'], [WIT.Borrow(rec), '#borrowed-y-1']] as const) {
    assert.throws(() => parseWave(t, text), /Expected a handle like #(borrow-)?y-1/, text);
  }
  // Labels are opaque: any other is a new mock under it, which Γ binds as it crosses.
  for (const label of ['y-7', 'z-1', 'y', 'mock']) {
    assert.equal((parseWave(WIT.Owned(rec), `#${label}`) as TextDraft).text, label);
  }
  const made = parse(WIT.Owned(rec), '#y-7');
  assert.notEqual(made, instance.obj);
  assert.equal(registry.hold(y, made, 'test').id, 'y-7');
  // Not under a live instance's label, nor one the host can't mock, nor one label twice.
  assert.equal(parse(WIT.Owned(rec), '#y-1', 'host'), INVALID);
  assert.equal(parseDraft(WIT.Owned(rec), parseWave(WIT.Owned(rec), '#y-8'), registry), INVALID);
  assert.equal(parseArgs([WIT.Owned(rec), WIT.Owned(rec)], [parseWave(WIT.Owned(rec), '#a'), parseWave(WIT.Owned(rec), '#a')], registry, mock), undefined);
});

test('labels of resources whose names look like prefixes', () => {
  const borrow = WIT.Rec();
  borrow.fill(WIT.Resource('Borrow', {}, 'imports'));
  const hostY = WIT.Rec();
  hostY.fill(WIT.Resource('HostY', {}, 'imports'));
  const id = (t: WIT.Type, text: string) => (parseWave(t, text) as TextDraft).text;
  assert.equal(id(WIT.Borrow(borrow), '#borrow-borrow-1'), 'borrow-1');
  assert.throws(() => parseWave(WIT.Borrow(borrow), '#borrow'));
  assert.equal(id(WIT.Owned(hostY), '#host-y-1'), 'host-y-1');
});

test('a list<u8> of text shows as b"…", and reads back', () => {
  const bytes = WIT.Vec(WIT.U8);
  const encode = (text: string) => new TextEncoder().encode(text);
  // At least 90% text: printable ASCII, tabs, newlines and carriage returns. Other bytes are `\xNN`.
  assert.equal(format(bytes, encode('say "hi"\n')), String.raw`b"say \"hi\"\n"`);
  assert.equal(format(bytes, encode('cache MISS\0')), String.raw`b"cache MISS\x00"`);
  assert.equal(format(bytes, encode('temperature: 18.5 °')), String.raw`b"temperature: 18.5 \xc2\xb0"`);
  assert.equal(format(WIT.Tuple([bytes, WIT.Opt(WIT.U32)]), [encode('a'), null]), '(b"a", none)');
  // Anything else is a list: less text than that, and no bytes.
  assert.equal(format(bytes, encode('MISS\0')), '[77, 73, 83, 83, 0]');
  assert.equal(format(bytes, new Uint8Array([0xff, 0x41])), '[255, 65]');
  assert.equal(format(bytes, new Uint8Array([])), '[]');
  assert.deepEqual(parse(bytes, String.raw`b"MISS\x00"`), encode('MISS\0'));
  assert.deepEqual(parse(bytes, String.raw`b"MISS\u{0}"`), encode('MISS\0'));
  assert.deepEqual(parse(bytes, String.raw`b"\xc3\xa9"`), encode('é'));
  // Only ASCII: other characters are written as their bytes.
  assert.throws(() => parseWave(bytes, 'b"é"'));
  // `b"…"` is only bytes outside strings, and only for a list<u8>.
  assert.equal(parse(WIT.String, '"b\\"x"'), 'b"x');
  assert.deepEqual(parse(WIT.Tuple([bytes, WIT.String]), '(b"(", "b\\"")'), [encode('('), 'b"']);
  assert.throws(() => parseWave(WIT.String, 'b"x"'));
  assert.throws(() => parseWave(WIT.Vec(WIT.U16), 'b"x"'));
  assert.equal(canonicalWave(bytes, '[104, 105]'), 'b"hi"');
});
