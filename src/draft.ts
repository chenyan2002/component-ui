import * as IDL from './wit';
import { Instance, ResourceRegistry } from './resources';

// A draft is the editable state of an argument form, shaped after its WIT type.
interface DraftBase {
  error?: string;
  // Set when Random filled this value, so the next Random may replace it.
  auto?: boolean;
}
interface NullDraft extends DraftBase { kind: 'null' }
// Strings, numbers and resource ids are edited as text.
export interface TextDraft extends DraftBase { kind: 'text'; text: string }
export interface BoolDraft extends DraftBase { kind: 'bool'; checked: boolean }
export interface OptDraft extends DraftBase { kind: 'opt'; some: boolean; inner?: Draft }
export interface ListDraft extends DraftBase { kind: 'list'; length: string; items: Draft[] }
// Records and tuples, in declaration order.
export interface FieldsDraft extends DraftBase { kind: 'fields'; fields: Draft[] }
// Variants and enums; `index` is -1 until a case is selected.
export interface CaseDraft extends DraftBase { kind: 'case'; index: number; payload?: Draft }
// A `list<u8>`, edited as text encoded as UTF-8, or as hex.
export type ByteEncoding = 'text' | 'hex';
export interface BytesDraft extends DraftBase { kind: 'bytes'; text: string; encoding: ByteEncoding }
export type Draft = NullDraft | TextDraft | BoolDraft | OptDraft | ListDraft | FieldsDraft | CaseDraft | BytesDraft;

export const INVALID = Symbol('invalid');

// The resource draft selecting a new mock, which gets a fresh label as it crosses; no label can
// be this.
export const NEW_MOCK = '+mock';

// Mock instances of resources the host implements, offered for the results of imports.
export interface MockFactory {
  canMock(t: IDL.ResourceClass): boolean;
  create(t: IDL.ResourceClass): object;
}

// Who hands over the instances a resource draft selects: the UI, passing arguments, or the host,
// returning the result of an import to the guest.
export type Giver = 'ui' | 'host';

// The instances a resource draft can select, own or a `borrow`, as Γ's rule for the host
// sending it allows: at a Move or Borrow, the guest's resources the host holds; at a Bind or
// Lend, the host objects the UI holds, when it passes them to an export. A host object an import
// returns to the guest is always a new one, a mock.
export function instanceChoices(t: IDL.ResourceClass, registry: ResourceRegistry, giver: Giver, borrow = false): Instance[] {
  const rule = registry.hostRule(t, borrow);
  if (rule === 'move' || rule === 'borrow') {
    return registry.bound(t, borrow);
  }
  return giver === 'ui' ? registry.uiHeld(t) : [];
}

// The label a resource draft selects. With nothing selected, a new mock if that is the only
// choice, i.e. there is no instance to pick.
export function selectedInstance(
  t: IDL.ResourceClass, d: TextDraft, registry: ResourceRegistry, mock?: MockFactory, giver: Giver = 'ui', borrow = false,
): string {
  return d.text === '' && instanceChoices(t, registry, giver, borrow).length === 0 && mock?.canMock(t) ? NEW_MOCK : d.text;
}

export const MAX_LIST_LENGTH = 100;

export function isBytes(ty: IDL.Type): boolean {
  return ty instanceof IDL.FixedNatClass && ty._bits === 8;
}

export function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join(' ');
}

// Hex bytes, optionally separated by spaces or commas and prefixed with `0x`, e.g. `48 69`.
function parseHex(text: string): Uint8Array {
  const digits = text.replace(/0x/gi, '').replace(/[\s,]/g, '');
  if (!/^[0-9a-f]*$/i.test(digits) || digits.length % 2 !== 0) {
    throw new Error('Expected hex bytes, e.g. "48 69"');
  }
  return Uint8Array.from(digits.match(/../g) ?? [], (b) => parseInt(b, 16));
}

// The bytes of a draft; throws if they are invalid hex.
export function bytesOf(d: BytesDraft): Uint8Array {
  return d.encoding === 'text' ? new TextEncoder().encode(d.text) : parseHex(d.text);
}

// The draft of bytes, as the user would enter them: as text if they are UTF-8, else hex.
export function bytesDraft(bytes: Uint8Array): BytesDraft {
  try {
    return { kind: 'bytes', text: new TextDecoder('utf-8', { fatal: true }).decode(bytes), encoding: 'text' };
  } catch {
    return { kind: 'bytes', text: toHex(bytes), encoding: 'hex' };
  }
}

// Converts the text to the other encoding, keeping the bytes. Bytes that aren't UTF-8 stay hex.
export function setEncoding(d: BytesDraft, encoding: ByteEncoding) {
  if (encoding === d.encoding) {
    return;
  }
  try {
    const bytes = bytesOf(d);
    d.text = encoding === 'hex' ? toHex(bytes) : new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    d.encoding = encoding;
    d.error = undefined;
  } catch (err) {
    d.error = err instanceof TypeError ? 'These bytes aren\'t valid UTF-8 text' : (err as Error).message;
  }
}

class Init extends IDL.Visitor<null, Draft> {
  public visitType<T>(_t: IDL.Type<T>, _d: null): Draft {
    return { kind: 'text', text: '' };
  }
  public visitNull(_t: IDL.NullClass, _d: null): Draft {
    return { kind: 'null' };
  }
  public visitBool(_t: IDL.BoolClass, _d: null): Draft {
    return { kind: 'bool', checked: false };
  }
  // Options, lists and variants create their children lazily, which keeps recursive types finite.
  public visitOpt(_t: IDL.OptClass, _ty: IDL.Type, _d: null): Draft {
    return { kind: 'opt', some: false };
  }
  public visitVec(_t: IDL.VecClass, ty: IDL.Type, _d: null): Draft {
    return isBytes(ty) ? { kind: 'bytes', text: '', encoding: 'text' } : { kind: 'list', length: '', items: [] };
  }
  public visitRecord(_t: IDL.RecordClass, fields: Record<string, IDL.Type>, _d: null): Draft {
    return { kind: 'fields', fields: Object.values(fields).map(initDraft) };
  }
  public visitTuple(_t: IDL.TupleClass, components: IDL.Type[], _d: null): Draft {
    return { kind: 'fields', fields: components.map(initDraft) };
  }
  public visitVariant(_t: IDL.VariantClass, _fields: Record<string, IDL.Type>, _d: null): Draft {
    return { kind: 'case', index: -1 };
  }
  public visitEnum(_t: IDL.EnumClass, _tags: Array<string>, _d: null): Draft {
    return { kind: 'case', index: -1 };
  }
  public visitRec(_t: IDL.RecClass, ty: IDL.Type, d: null): Draft {
    return ty.accept(this, d);
  }
}

export function initDraft(t: IDL.Type): Draft {
  return t.accept(new Init(), null);
}

export function setSome(d: OptDraft, ty: IDL.Type, some: boolean) {
  d.some = some;
  // Keep the inner value around so unchecking and rechecking doesn't lose input.
  if (some && !d.inner) {
    d.inner = initDraft(ty);
  }
}

export function resizeList(d: ListDraft, ty: IDL.Type, length: string) {
  const n = Math.min(Math.max(Math.floor(Number(length)) || 0, 0), MAX_LIST_LENGTH);
  d.length = length === '' ? '' : `${n}`;
  d.items = Array.from({ length: n }, (_, i) => d.items[i] ?? initDraft(ty));
}

export function removeItem(d: ListDraft, index: number) {
  d.items.splice(index, 1);
  d.length = `${d.items.length}`;
}

// Replaces the items of a list edited as tags, e.g. a list of numbers.
export function setTextItems(d: ListDraft, texts: string[]) {
  d.items = texts.slice(0, MAX_LIST_LENGTH).map((text) => ({ kind: 'text', text }));
  d.length = `${d.items.length}`;
}

// `ty` is the payload type of the selected case; enums have none.
export function selectCase(d: CaseDraft, index: number, ty?: IDL.Type) {
  d.index = index;
  d.payload = ty ? initDraft(ty) : undefined;
  d.error = undefined;
}

function randomInt(max: number): number {
  return Math.floor(Math.random() * max);
}

function randomString(): string {
  return Math.random().toString(36).substring(6);
}

function randomNumber(signed: boolean): number {
  const num = randomInt(100);
  return signed && Math.random() < 0.5 ? -num : num;
}

// Fills empty (or previously randomized) values in place, leaving user input alone.
class Randomize extends IDL.Visitor<Draft, void> {
  constructor(private readonly registry: ResourceRegistry, private readonly mock?: MockFactory, private readonly giver: Giver = 'ui') {
    super();
  }
  public visitType<T>(_t: IDL.Type<T>, _d: Draft): void {}
  public visitString(_t: IDL.StringClass, d: Draft): void {
    this.fillText(d as TextDraft, randomString);
  }
  public visitChar(_t: IDL.CharClass, d: Draft): void {
    this.fillText(d as TextDraft, () => String.fromCharCode(97 + randomInt(26)));
  }
  public visitFixedNat(_t: IDL.FixedNatClass, d: Draft): void {
    this.fillText(d as TextDraft, () => `${randomNumber(false)}`);
  }
  public visitFixedInt(_t: IDL.FixedIntClass, d: Draft): void {
    this.fillText(d as TextDraft, () => `${randomNumber(true)}`);
  }
  public visitFixedFloat(_t: IDL.FixedFloatClass, d: Draft): void {
    this.fillText(d as TextDraft, () => `${Math.random() * 100}`);
  }
  public visitBool(_t: IDL.BoolClass, d: Draft): void {
    (d as BoolDraft).checked = Math.random() < 0.5;
  }
  public visitResource(t: IDL.ResourceClass, d: Draft): void {
    this.handle(t, d, false);
  }
  public visitBorrow(t: IDL.BorrowClass, _ty: IDL.Type, d: Draft): void {
    this.handle(t.resource, d, true);
  }
  private handle(t: IDL.ResourceClass, d: Draft, borrow: boolean): void {
    const text = d as TextDraft;
    // A new mock only when there is no instance to pick.
    const choices = instanceChoices(t, this.registry, this.giver, borrow).map((i) => i.id);
    if (choices.length === 0 && this.mock?.canMock(t)) {
      choices.push(NEW_MOCK);
    }
    // Also replace a selection that is no longer a choice, e.g. after it was moved.
    const selected = text.text === NEW_MOCK || choices.includes(text.text);
    if (choices.length > 0 && (text.text === '' || text.auto || !selected)) {
      text.text = choices[randomInt(choices.length)];
      text.auto = true;
      text.error = undefined;
    }
  }
  public visitOpt(_t: IDL.OptClass, ty: IDL.Type, d: Draft): void {
    const opt = d as OptDraft;
    if (opt.some) {
      ty.accept(this, opt.inner!);
    }
  }
  public visitVec(_t: IDL.VecClass, ty: IDL.Type, d: Draft): void {
    if (d.kind === 'bytes') {
      this.fillText(d, () => d.encoding === 'text'
        ? randomString()
        : toHex(Uint8Array.from({ length: 1 + randomInt(8) }, () => randomInt(256))));
      return;
    }
    const list = d as ListDraft;
    if (list.length === '' || list.auto) {
      resizeList(list, ty, `${randomInt(4)}`);
      list.auto = true;
    }
    list.items.forEach((item) => ty.accept(this, item));
  }
  public visitRecord(_t: IDL.RecordClass, fields: Record<string, IDL.Type>, d: Draft): void {
    Object.values(fields).forEach((ty, i) => ty.accept(this, (d as FieldsDraft).fields[i]));
  }
  public visitTuple(_t: IDL.TupleClass, components: IDL.Type[], d: Draft): void {
    components.forEach((ty, i) => ty.accept(this, (d as FieldsDraft).fields[i]));
  }
  public visitVariant(_t: IDL.VariantClass, fields: Record<string, IDL.Type>, d: Draft): void {
    const cases = Object.values(fields);
    const variant = d as CaseDraft;
    if (variant.index < 0 || variant.auto) {
      const index = randomInt(cases.length);
      selectCase(variant, index, cases[index]);
      variant.auto = true;
    }
    cases[variant.index].accept(this, variant.payload!);
  }
  public visitEnum(_t: IDL.EnumClass, tags: Array<string>, d: Draft): void {
    const enumDraft = d as CaseDraft;
    if (enumDraft.index < 0 || enumDraft.auto) {
      selectCase(enumDraft, randomInt(tags.length));
      enumDraft.auto = true;
    }
  }
  public visitRec(_t: IDL.RecClass, ty: IDL.Type, d: Draft): void {
    ty.accept(this, d);
  }
  private fillText(d: TextDraft | BytesDraft, generate: () => string) {
    if (d.text === '' || d.auto) {
      d.text = generate();
      d.auto = true;
      d.error = undefined;
    }
  }
}

export function randomize(t: IDL.Type, d: Draft, registry: ResourceRegistry, mock?: MockFactory, giver: Giver = 'ui') {
  t.accept(new Randomize(registry, mock, giver), d);
}

// Converts to the JS representation jco expects: `number` up to 32 bits, `bigint` above.
export function toInteger(bits: number, signed: boolean, value: bigint): number | bigint {
  const min = signed ? -(1n << BigInt(bits - 1)) : 0n;
  const max = signed ? (1n << BigInt(bits - 1)) - 1n : (1n << BigInt(bits)) - 1n;
  if (value < min || value > max) {
    throw new Error(`Out of range for ${signed ? 's' : 'u'}${bits}: [${min}, ${max}]`);
  }
  return bits <= 32 ? Number(value) : value;
}

function parseInteger(bits: number, signed: boolean, text: string): number | bigint {
  const trimmed = text.trim();
  if (!/^[-+]?\d+$/.test(trimmed)) {
    throw new Error(`Expected an integer, got "${text}"`);
  }
  return toInteger(bits, signed, BigInt(trimmed));
}

// Floats that are no numbers, as WAVE writes them.
export const SPECIAL_FLOATS = new Map([['nan', NaN], ['inf', Infinity], ['-inf', -Infinity]]);

// Converts a draft into the JS value jco expects. Invalid drafts get an `error`
// and yield INVALID; every field is visited so all errors show at once.
class Parse extends IDL.Visitor<Draft, any> {
  // The labels the value uses so far, and whether one moves.
  private readonly used = new Map<string, boolean>();

  constructor(private readonly registry: ResourceRegistry, private readonly mock?: MockFactory, private readonly giver: Giver = 'ui') {
    super();
  }
  public visitType<T>(t: IDL.Type<T>, d: Draft): any {
    return this.leaf(d, () => {
      throw new Error(`Unsupported type ${t.name}`);
    });
  }
  public visitNull(_t: IDL.NullClass, _d: Draft): null {
    return null;
  }
  public visitBool(_t: IDL.BoolClass, d: Draft): boolean {
    return (d as BoolDraft).checked;
  }
  public visitString(_t: IDL.StringClass, d: Draft): any {
    return (d as TextDraft).text;
  }
  public visitChar(_t: IDL.CharClass, d: Draft): any {
    return this.leaf(d, () => {
      const text = (d as TextDraft).text;
      if ([...text].length !== 1) {
        throw new Error(`Expected a single character, got "${text}"`);
      }
      return text;
    });
  }
  public visitFixedNat(t: IDL.FixedNatClass, d: Draft): any {
    return this.leaf(d, () => parseInteger(t._bits, false, (d as TextDraft).text));
  }
  public visitFixedInt(t: IDL.FixedIntClass, d: Draft): any {
    return this.leaf(d, () => parseInteger(t._bits, true, (d as TextDraft).text));
  }
  public visitFixedFloat(_t: IDL.FixedFloatClass, d: Draft): any {
    return this.leaf(d, () => {
      const text = (d as TextDraft).text.trim();
      const special = SPECIAL_FLOATS.get(text);
      if (special !== undefined) {
        return special;
      }
      const value = Number(text);
      if (text === '' || Number.isNaN(value)) {
        throw new Error(`Expected a number, got "${text}"`);
      }
      return value;
    });
  }
  public visitAsyncHandle(t: IDL.AsyncHandle, d: Draft): any {
    if (t.kind === 'error-context') return this.visitType(t, d);
    return this.leaf(d, () => {
      const label = (d as TextDraft).text.replace(/^#/, '');
      const ends = this.registry.mockEnds;
      if (ends && (!label || label === NEW_MOCK)) return ends.placeholder(t);
      const value = ends?.reader(t, '#' + label);
      if (!value) throw new Error(`Expected a live ${t.name} reader`);
      this.use(label, false);
      return value;
    });
  }
  public visitResource(t: IDL.ResourceClass, d: Draft): any {
    return this.handle(t, d, false);
  }
  public visitBorrow(t: IDL.BorrowClass, _ty: IDL.Type, d: Draft): any {
    return this.handle(t.resource, d, true);
  }
  // Elab of the handle the draft selects, own or a `borrow`, by Γ's rule for the host sending
  // it. Γ applies the rule once the value crosses; this finds the object to send, or makes it.
  private handle(t: IDL.ResourceClass, d: Draft, borrow: boolean): any {
    return this.leaf(d, () => {
      const label = selectedInstance(t, d as TextDraft, this.registry, this.mock, this.giver, borrow);
      if (label === '') {
        throw new Error(instanceChoices(t, this.registry, this.giver, borrow).length > 0 ? 'Select an instance' : `No ${t.witName} instances yet`);
      }
      const rule = this.registry.hostRule(t, borrow);
      if (rule === 'bind' || rule === 'lend') {
        return this.make(t, label, borrow);
      }
      this.use(label, borrow);
      const instance = this.registry.boundTo(t, label);
      if (!instance) {
        const known = this.registry.instance(label);
        throw new Error(known && known.state !== 'live' ? `#${label} was ${known.fate}` : `#${label} is not bound`);
      }
      return instance.obj;
    });
  }
  // A Bind or Lend: a host object the UI holds, which it passes to an export; or a new mock,
  // under the label given, which must be free, or a fresh one.
  private make(t: IDL.ResourceClass, label: string, borrow: boolean): object {
    if (label !== NEW_MOCK) {
      this.use(label, borrow);
      const instance = this.registry.instance(label);
      if (this.giver === 'ui' && instance && this.registry.uiHeld(t).includes(instance)) {
        return instance.obj;
      }
      this.registry.checkFree(label);
    }
    if (!this.mock?.canMock(t)) {
      throw new Error(`${t.witName} can't be mocked`);
    }
    const mock = this.mock.create(t);
    if (label !== NEW_MOCK) {
      this.registry.name(mock, label);
    }
    return mock;
  }
  // Notes a label the value uses: one handle may be borrowed more than once, but not also moved.
  private use(label: string, borrow: boolean) {
    const moved = this.used.get(label);
    if (moved !== undefined && (moved || !borrow)) {
      throw new Error(`#${label} is passed twice`);
    }
    this.used.set(label, !borrow);
  }
  public visitOpt(t: IDL.OptClass, ty: IDL.Type, d: Draft): any {
    const opt = d as OptDraft;
    // Only `option<option<T>>` needs the tagged representation to tell the layers apart.
    const tagged = t.maybe_null();
    if (!opt.some) {
      return tagged ? { tag: 'none' } : null;
    }
    const val = ty.accept(this, opt.inner!);
    if (val === INVALID) {
      return INVALID;
    }
    return tagged ? { tag: 'some', val } : val;
  }
  public visitVec(_t: IDL.VecClass, ty: IDL.Type, d: Draft): any {
    if (d.kind === 'bytes') {
      // As jco represents a `list<u8>`.
      return this.leaf(d, () => bytesOf(d));
    }
    return this.all((d as ListDraft).items.map((item) => ty.accept(this, item)));
  }
  public visitRecord(_t: IDL.RecordClass, fields: Record<string, IDL.Type>, d: Draft): any {
    const entries = Object.entries(fields);
    const values = this.all(entries.map(([_, ty], i) => ty.accept(this, (d as FieldsDraft).fields[i])));
    return values === INVALID ? INVALID : Object.fromEntries(entries.map(([key], i) => [IDL.jsFieldName(key), values[i]]));
  }
  public visitTuple(_t: IDL.TupleClass, components: IDL.Type[], d: Draft): any {
    return this.all(components.map((ty, i) => ty.accept(this, (d as FieldsDraft).fields[i])));
  }
  public visitVariant(_t: IDL.VariantClass, fields: Record<string, IDL.Type>, d: Draft): any {
    const variant = d as CaseDraft;
    return this.selected(variant, () => {
      const [tag, ty] = Object.entries(fields)[variant.index];
      const val = ty.accept(this, variant.payload!);
      return val === INVALID ? INVALID : { tag, val };
    });
  }
  public visitEnum(_t: IDL.EnumClass, tags: Array<string>, d: Draft): any {
    const enumDraft = d as CaseDraft;
    return this.selected(enumDraft, () => tags[enumDraft.index]);
  }
  public visitRec(_t: IDL.RecClass, ty: IDL.Type, d: Draft): any {
    return ty.accept(this, d);
  }

  private leaf(d: Draft, parse: () => any): any {
    try {
      const value = parse();
      d.error = undefined;
      return value;
    } catch (err) {
      d.error = (err as Error).message;
      return INVALID;
    }
  }
  private all(values: any[]): any[] | typeof INVALID {
    return values.includes(INVALID) ? INVALID : values;
  }
  private selected(d: CaseDraft, parse: () => any): any {
    if (d.index < 0) {
      d.error = 'Select a case';
      return INVALID;
    }
    d.error = undefined;
    return parse();
  }
}

// Parses a single value, recording errors on the draft. Returns INVALID on failure.
export function parseDraft(t: IDL.Type, d: Draft, registry: ResourceRegistry, mock?: MockFactory, giver: Giver = 'ui'): any {
  return t.accept(new Parse(registry, mock, giver), d);
}

// The errors `parseDraft` left on a draft and the drafts it contains.
export function draftErrors(d: Draft | undefined): string[] {
  if (!d) {
    return [];
  }
  const own = d.error ? [d.error] : [];
  switch (d.kind) {
    case 'opt':
      return own.concat(d.some ? draftErrors(d.inner) : []);
    case 'list':
      return own.concat(d.items.flatMap(draftErrors));
    case 'fields':
      return own.concat(d.fields.flatMap(draftErrors));
    case 'case':
      return own.concat(draftErrors(d.payload));
    default:
      return own;
  }
}

// Parses all arguments, or returns undefined if any of them is invalid.
export function parseArgs(types: IDL.Type[], drafts: Draft[], registry: ResourceRegistry, mock?: MockFactory): any[] | undefined {
  // One value, whose handles are checked together.
  const parse = new Parse(registry, mock);
  const values = types.map((t, i) => t.accept(parse, drafts[i]));
  return values.includes(INVALID) ? undefined : values;
}
