import * as WIT from './wit';
import { gamma } from './obj/bindgen';
import type { ResourceType, Sender } from './obj/interfaces/local-bindgen-gamma';

export type InstanceState = 'live' | 'moved' | 'dropped';

export interface Instance {
  // The label Γ bound the instance to when it first crossed into the guest or out of it, e.g.
  // `x-1`: the resource's WIT name and a number. A host object the UI made, e.g. a mock, gets
  // its label as it is made. The console shows it as `#x-1`.
  id: string;
  resource: WIT.ResourceClass;
  obj: object;
  // Whether the host implements the resource; otherwise the guest does.
  host: boolean;
  // The instance's identity in Γ.
  identity: number;
  state: InstanceState;
  // The call that produced the instance, e.g. `new X(5)`.
  origin: string;
  // What happened to it once it is no longer live, e.g. `moved into consume(#x-1)`.
  fate?: string;
  // Who holds a host object: whether the UI does, e.g. as an export returned it, and the number
  // of handles the guest has on it, its bindings in Γ.
  ui: boolean;
  guest: number;
  // Bumped whenever the instance changes, so the table can highlight its row.
  version: number;
}

export const dispose: symbol = (Symbol as any).dispose ?? Symbol.for('dispose');

// Whether the UI can call the instance's methods: it isn't a host object only the guest holds.
export function callable(instance: Instance): boolean {
  return !instance.host || instance.ui;
}

// Why the UI has no instance to drop, if it hasn't: it is no longer live, e.g. as it moved into a
// call, or it is a host object only the guest holds, whose handles are the guest's to drop. The
// log already shows what happened to it, e.g. the call it moved into.
export function undroppable(instance: Instance): string | undefined {
  if (instance.state !== 'live') {
    return `it was ${instance.fate ?? instance.state}`;
  }
  return callable(instance) ? undefined : 'only the guest holds it';
}

function isWorldLevel(iface: string): boolean {
  return iface === '' || iface === WIT.ROOT_INTERFACE;
}

// The resource instances of one component instance, as Γ (see docs/gamma.md) labels them. Γ
// binds a label to each resource the guest holds of the host's, and to each the host holds of
// the guest's; the rules apply where values cross between the UI or the host and the guest.
// Emits `change` events.
export class ResourceRegistry extends EventTarget {
  // Called for each new host-implemented instance, to observe what the guest does with it.
  public onHostInstance?: (instance: Instance) => void;
  // Called for each new instance, guest- or host-implemented.
  public onInstance?: (instance: Instance) => void;

  private readonly gamma = new gamma.Context();
  // The resources the host implements: those the imports define.
  private readonly imported: Set<WIT.ResourceClass>;
  private readonly types = new Map<WIT.ResourceClass, ResourceType>();
  // Identities of the objects that have crossed, distinct among all of them.
  private readonly identities = new WeakMap<object, number>();
  private lastIdentity = 0;
  // Instances in creation order.
  private instances: Instance[] = [];
  private readonly byId = new Map<string, Instance>();
  private readonly byObj = new Map<object, Instance>();
  // The object whose destructor `drop` is running, which isn't the guest dropping it.
  private dropping?: object;

  constructor(imports: WIT.InterfaceClass[] = []) {
    super();
    this.imported = new Set(imports.flatMap((iface) => iface.get_resources()));
  }

  // τ, the resource's type in Γ: whose it is, and its qualified WIT name, e.g.
  // `wasi:io/streams@0.2.3.output-stream`.
  private ty(resource: WIT.ResourceClass): ResourceType {
    let ty = this.types.get(resource);
    if (!ty) {
      const iface = resource._interface;
      const name = isWorldLevel(iface) ? resource.witName : `${iface}.${resource.witName}`;
      ty = { owner: this.imported.has(resource) ? 'host' : 'guest', name };
      this.types.set(resource, ty);
    }
    return ty;
  }

  private identity(obj: object): number {
    let id = this.identities.get(obj);
    if (id === undefined) {
      id = ++this.lastIdentity;
      this.identities.set(obj, id);
    }
    return id;
  }

  // Applies Γ's rule to a handle on `obj` that `sender` sends, own or a borrow, and returns its
  // instance, made with `origin` if it is new. Bind and Lend keep the instance's label while Γ
  // hasn't bound it, e.g. a host object that comes back to the guest; a fresh one otherwise.
  // Throws if the rule's premises don't hold, e.g. an instance that already moved.
  private relate(resource: WIT.ResourceClass, obj: object, borrow: boolean, sender: Sender, origin: string): Instance {
    const ty = this.ty(resource);
    const identity = this.identity(obj);
    let instance = this.byObj.get(obj);
    const rule = gamma.ruleOf(ty, borrow, sender);
    let handle: string | undefined;
    if (instance && (rule === 'bind' || rule === 'lend')) {
      try {
        handle = this.gamma.relate(ty, identity, borrow, sender, `${borrow ? 'borrow-' : ''}${instance.id}`);
      } catch {
        // The label is bound, e.g. as the guest already holds a handle on the object.
      }
    }
    handle ??= this.gamma.relate(ty, identity, borrow, sender, undefined);
    instance ??= this.create(resource, obj, origin, handle.replace(/^borrow-/, ''), identity, false);
    return instance;
  }

  // The UI calls an export with `handles` among its arguments, including a method's `self`:
  // owned host objects are the guest's now, and owned guest resources move back to it.
  public sent(handles: Array<[WIT.ResourceClass, object, boolean]>, fate: string) {
    for (const [resource, obj, borrow] of handles) {
      const instance = this.relate(resource, obj, borrow, 'host', 'new mock');
      if (!borrow) {
        instance.ui = false;
        this.update(instance, ['moved', fate]);
      }
    }
  }

  // An export returned `owned` to the UI, or threw them in an `err`: the guest's resources are
  // new instances, and host objects are the UI's now.
  public returned(owned: Array<[WIT.ResourceClass, object]>, origin: string) {
    for (const [resource, obj] of owned) {
      if (this.imported.has(resource) && !this.byObj.has(obj)) {
        // A host object the guest got where the registry didn't see it.
        this.hold(resource, obj, origin);
        continue;
      }
      const instance = this.relate(resource, obj, false, 'guest', origin);
      instance.ui = instance.host;
      this.update(instance);
    }
  }

  // The guest called an import with `owned` among its arguments, which it gives up.
  public moved(owned: Array<[WIT.ResourceClass, object]>, fate: string) {
    for (const [resource, obj] of owned) {
      // Not a host object the guest got where the registry didn't see it.
      if (this.byObj.has(obj)) {
        this.update(this.relate(resource, obj, false, 'guest', ''), ['moved', fate]);
      }
    }
  }

  // An import returned `owned` to the guest, or threw them in an `err`, e.g. the stream
  // `get-stdout` returns. One the UI held is the guest's now.
  public acquired(owned: Array<[WIT.ResourceClass, object]>, origin: string) {
    for (const [resource, obj] of owned) {
      const instance = this.relate(resource, obj, false, 'host', origin);
      instance.ui = false;
      this.update(instance);
    }
  }

  // The guest dropped a handle on a host object. Returns its instance, if the guest held it;
  // not when the UI drops it.
  public guestDropped(obj: object): Instance | undefined {
    const instance = this.byObj.get(obj);
    if (!instance?.host || obj === this.dropping || instance.guest === 0) {
      return undefined;
    }
    this.update(this.relate(instance.resource, obj, false, 'guest', ''), ['dropped', 'dropped by the guest']);
    return instance;
  }

  // Ends the export call: the guest's borrows of the host objects it was lent end with it.
  public endScope() {
    this.gamma.endScope();
  }

  // Registers a host object the UI holds without the guest, e.g. a mock it is about to pass, or
  // one the host returned when the UI called it directly. A new one gets a label of its own.
  public hold(resource: WIT.ResourceClass, obj: object, origin: string): Instance {
    let instance = this.byObj.get(obj);
    if (!instance) {
      const [label] = this.gamma.choices(this.ty(resource), false, []);
      instance = this.create(resource, obj, origin, label, this.identity(obj), true);
    }
    instance.ui = true;
    this.update(instance);
    return instance;
  }

  // The UI passed `owned` host objects to the host directly, which takes them.
  public gaveHost(owned: object[], fate: string) {
    for (const obj of owned) {
      const instance = this.byObj.get(obj);
      if (instance?.host && instance.state === 'live') {
        instance.ui = false;
        this.update(instance, ['moved', fate]);
      }
    }
  }

  private create(
    resource: WIT.ResourceClass, obj: object, origin: string, id: string, identity: number, ui: boolean,
  ): Instance {
    const host = this.imported.has(resource);
    const instance: Instance = { id, resource, obj, host, identity, state: 'live', origin, ui, guest: 0, version: 0 };
    this.instances.push(instance);
    this.byId.set(id, instance);
    this.byObj.set(obj, instance);
    if (host) {
      this.onHostInstance?.(instance);
    }
    this.onInstance?.(instance);
    this.changed();
    return instance;
  }

  // The number of handles the guest has on a host object: its bindings in Γ, but not those lent
  // for an export call.
  private guestHandles(instance: Instance): number {
    const { name } = this.ty(instance.resource);
    return this.gamma.bindings()
      .filter((b) => b.ty.name === name && b.ty.owner === 'host' && b.id === instance.identity && !b.scoped).length;
  }

  // Whether the instance is still held: a guest resource the UI holds, as Γ binds it, or a host
  // object the UI or the guest holds.
  private held(instance: Instance): boolean {
    if (instance.host) {
      return instance.ui || instance.guest > 0;
    }
    return this.gamma.labelOf(this.ty(instance.resource), instance.identity) !== undefined;
  }

  // Updates the instance once it changed hands: live while anyone holds it, else `ending`.
  private update(instance: Instance, ending?: [InstanceState, string]) {
    if (instance.host) {
      instance.guest = this.guestHandles(instance);
    }
    if (this.held(instance)) {
      instance.state = 'live';
      instance.fate = undefined;
    } else if (ending) {
      [instance.state, instance.fate] = ending;
    }
    this.touch(instance);
  }

  public get(id: string): Instance | undefined {
    return this.byId.get(id);
  }

  public instanceOf(obj: unknown): Instance | undefined {
    return typeof obj === 'object' && obj !== null ? this.byObj.get(obj) : undefined;
  }

  // The label of an object's handle: the one Γ binds it to, or the instance's.
  public idOf(obj: unknown): string | undefined {
    const instance = this.instanceOf(obj);
    return instance && (this.gamma.labelOf(this.ty(instance.resource), instance.identity) ?? instance.id);
  }

  // The ids of all the instances there have been.
  public ids(): Set<string> {
    return new Set(this.instances.map((instance) => instance.id));
  }

  public instance(id: string): Instance | undefined {
    return this.byId.get(id);
  }

  // Table rows, in creation order.
  public rows(): Instance[] {
    return this.instances;
  }

  // Live instances the UI holds, which it can pass to calls. Not host objects only the guest
  // holds, which aren't the UI's to give, even if the UI passed them to the guest before.
  public uiOwned(resource: WIT.ResourceClass): Instance[] {
    return this.instances.filter((i) => i.resource === resource && i.state === 'live' && callable(i));
  }

  // Host objects the host owns, which it can return to the guest from an import: those the UI
  // holds, and those moved into the host. Not those the guest holds, which aren't the host's.
  public hostOwned(resource: WIT.ResourceClass): Instance[] {
    return this.instances.filter((i) => i.resource === resource && i.host && i.state !== 'dropped' && i.guest === 0);
  }

  // Resources the UI has held instances of, whose methods it can call. Host resources only
  // the guest holds are just observed.
  public resources(): WIT.ResourceClass[] {
    return [...new Set(this.instances.filter(callable).map((i) => i.resource))];
  }

  // Drops the instance, running the resource's destructor. The UI's drop of a guest resource
  // is a Move in Γ.
  public drop(id: string) {
    const instance = this.byId.get(id)!;
    const destructor = (instance.obj as any)[dispose];
    if (typeof destructor !== 'function') {
      throw new Error(`${id} can't be dropped`);
    }
    if (!instance.host) {
      this.gamma.take(this.idOf(instance.obj)!);
    }
    this.dropping = instance.obj;
    try {
      destructor.call(instance.obj);
    } finally {
      this.dropping = undefined;
    }
    instance.ui = false;
    this.update(instance, ['dropped', 'dropped']);
  }

  // Forgets the row of an instance that is no longer live.
  public dismiss(id: string) {
    const instance = this.byId.get(id);
    if (instance && instance.state !== 'live') {
      this.remove([instance]);
    }
  }

  // Forgets every row whose instance is no longer live.
  public dismissFreed() {
    this.remove(this.instances.filter((instance) => instance.state !== 'live'));
  }

  private remove(dead: Instance[]) {
    if (dead.length === 0) {
      return;
    }
    for (const instance of dead) {
      this.byId.delete(instance.id);
      this.byObj.delete(instance.obj);
    }
    this.instances = this.instances.filter((instance) => !dead.includes(instance));
    this.changed();
  }

  private touch(instance: Instance) {
    instance.version++;
    this.changed();
  }

  private changed() {
    this.dispatchEvent(new Event('change'));
  }
}

// Who holds a live host-implemented instance, e.g. `held by you, guest ×2`; undefined for other
// instances.
export function holdersText(instance: Instance): string | undefined {
  if (!instance.host || instance.state !== 'live') {
    return undefined;
  }
  const guest = instance.guest > 1 ? `guest ×${instance.guest}` : instance.guest === 1 ? 'guest' : undefined;
  const names = [instance.ui ? 'you' : undefined, guest].filter((name) => name !== undefined);
  return `held by ${names.join(', ')}`;
}

// An instance with where it came from, where it went if it moved or was dropped, and who holds
// it, e.g. `#y-1 (from new imports/y(10); moved into imports/y.add(#y-1, 10))`.
export function describeInstance(instance: Instance): string {
  const parts = [`from ${instance.origin}`, instance.fate, holdersText(instance)].filter((part) => part !== undefined);
  return `#${instance.id} (${parts.join('; ')})`;
}


// Whether a value of the type can contain resource handles.
class HasResource extends WIT.Visitor<Set<WIT.RecClass>, boolean> {
  public visitType<T>(_t: WIT.Type<T>, _seen: Set<WIT.RecClass>): boolean {
    return false;
  }
  public visitResource(_t: WIT.ResourceClass, _seen: Set<WIT.RecClass>): boolean {
    return true;
  }
  public visitOpt(_t: WIT.OptClass, ty: WIT.Type, seen: Set<WIT.RecClass>): boolean {
    return ty.accept(this, seen);
  }
  public visitVec(_t: WIT.VecClass, ty: WIT.Type, seen: Set<WIT.RecClass>): boolean {
    return ty.accept(this, seen);
  }
  public visitRecord(_t: WIT.RecordClass, fields: Record<string, WIT.Type>, seen: Set<WIT.RecClass>): boolean {
    return Object.values(fields).some((ty) => ty.accept(this, seen));
  }
  public visitTuple(_t: WIT.TupleClass, components: WIT.Type[], seen: Set<WIT.RecClass>): boolean {
    return components.some((ty) => ty.accept(this, seen));
  }
  public visitVariant(_t: WIT.VariantClass, fields: Record<string, WIT.Type>, seen: Set<WIT.RecClass>): boolean {
    return Object.values(fields).some((ty) => ty.accept(this, seen));
  }
  public visitRec(t: WIT.RecClass, ty: WIT.Type, seen: Set<WIT.RecClass>): boolean {
    if (seen.has(t)) {
      return false;
    }
    seen.add(t);
    return ty.accept(this, seen);
  }
}

const hasResource = new HasResource();

// The resources whose handles a value of the type can contain, e.g. `x` for `option<borrow<x>>`.
class ResourcesOf extends WIT.Visitor<Set<WIT.Type>, WIT.ResourceClass[]> {
  public visitType<T>(_t: WIT.Type<T>, _seen: Set<WIT.Type>): WIT.ResourceClass[] {
    return [];
  }
  public visitResource(t: WIT.ResourceClass, _seen: Set<WIT.Type>): WIT.ResourceClass[] {
    return [t];
  }
  public visitOpt(_t: WIT.OptClass, ty: WIT.Type, seen: Set<WIT.Type>): WIT.ResourceClass[] {
    return ty.accept(this, seen);
  }
  public visitVec(_t: WIT.VecClass, ty: WIT.Type, seen: Set<WIT.Type>): WIT.ResourceClass[] {
    return ty.accept(this, seen);
  }
  public visitRecord(_t: WIT.RecordClass, fields: Record<string, WIT.Type>, seen: Set<WIT.Type>): WIT.ResourceClass[] {
    return Object.values(fields).flatMap((ty) => ty.accept(this, seen));
  }
  public visitTuple(_t: WIT.TupleClass, components: WIT.Type[], seen: Set<WIT.Type>): WIT.ResourceClass[] {
    return components.flatMap((ty) => ty.accept(this, seen));
  }
  public visitVariant(_t: WIT.VariantClass, fields: Record<string, WIT.Type>, seen: Set<WIT.Type>): WIT.ResourceClass[] {
    return Object.values(fields).flatMap((ty) => ty.accept(this, seen));
  }
  public visitRec(t: WIT.RecClass, ty: WIT.Type, seen: Set<WIT.Type>): WIT.ResourceClass[] {
    if (seen.has(t)) {
      return [];
    }
    seen.add(t);
    return ty.accept(this, seen);
  }
}

export function resourcesOf(types: WIT.Type[]): WIT.ResourceClass[] {
  const visitor = new ResourcesOf();
  const seen = new Set<WIT.Type>();
  return [...new Set(types.flatMap((ty) => ty.accept(visitor, seen)))];
}

// The resources an interface defines. Those it `use`s, under its own name or another, e.g.
// `pollable as body`, are defined elsewhere: by another export, or by an import.
export function definedResources(iface: WIT.InterfaceClass): WIT.ResourceClass[] {
  return [...new Set(iface.get_resources().filter((r) => r._interface === iface._name))];
}

// Whether calling the function can pass resource handles either way.
export function involvesResources(func: WIT.FuncClass): boolean {
  return func.callKind === 'constructor'
    || [...func._args.map(([_, ty]) => ty), ...func._ret].some((ty) => ty.accept(hasResource, new Set()));
}

// Whether the interfaces involve resource instances.
export function usesResources(interfaces: WIT.InterfaceClass[]): boolean {
  return interfaces.some((iface) => iface.get_resources().length > 0
    || Object.values(iface._fields).some(involvesResources));
}

// The `ok` and `err` types of a function returning a `result`; jco returns the `ok` payload
// and throws on `err`.
function resultTypes(func: WIT.FuncClass): { ok?: WIT.Type; err?: WIT.Type } | undefined {
  const [ret] = func._ret;
  const inner = ret instanceof WIT.RecClass ? ret.get_type() : ret;
  return inner instanceof WIT.ResultClass ? inner._fields : undefined;
}

// The type of the JS value a call returns.
export function returnedType(func: WIT.FuncClass): WIT.Type | undefined {
  const result = resultTypes(func);
  return result ? result.ok : func._ret[0];
}

// The type of the error payload a call throws, if it returns a `result`.
export function thrownType(func: WIT.FuncClass): WIT.Type | undefined {
  return resultTypes(func)?.err;
}

function isHandle(value: unknown): value is object {
  return typeof value === 'object' && value !== null;
}

// Collects the owned handles, and optionally the borrowed ones, inside a JS value of the given type.
class Handles extends WIT.Visitor<any, void> {
  // Each handle's resource and object, and whether it is a borrow.
  public readonly found: Array<[WIT.ResourceClass, object, boolean]> = [];

  constructor(private readonly borrows: boolean) {
    super();
  }

  public visitType<T>(_t: WIT.Type<T>, _v: any): void {}
  public visitOwned(t: WIT.OwnedClass, _ty: WIT.Type, v: any): void {
    if (isHandle(v)) {
      this.found.push([t.resource, v, false]);
    }
  }
  public visitBorrow(t: WIT.BorrowClass, _ty: WIT.Type, v: any): void {
    if (this.borrows && isHandle(v)) {
      this.found.push([t._ty.get_type() as WIT.ResourceClass, v, true]);
    }
  }
  public visitOpt(t: WIT.OptClass, ty: WIT.Type, v: any): void {
    if (t.maybe_null()) {
      if (v?.tag === 'some') {
        ty.accept(this, v.val);
      }
    } else if (v !== null && v !== undefined) {
      ty.accept(this, v);
    }
  }
  public visitVec(_t: WIT.VecClass, ty: WIT.Type, v: any): void {
    if (Array.isArray(v)) {
      v.forEach((item) => ty.accept(this, item));
    }
  }
  public visitRecord(_t: WIT.RecordClass, fields: Record<string, WIT.Type>, v: any): void {
    if (isHandle(v)) {
      Object.entries(fields).forEach(([key, ty]) => ty.accept(this, (v as any)[WIT.jsFieldName(key)]));
    }
  }
  public visitTuple(_t: WIT.TupleClass, components: WIT.Type[], v: any): void {
    if (Array.isArray(v)) {
      components.forEach((ty, i) => ty.accept(this, v[i]));
    }
  }
  public visitVariant(_t: WIT.VariantClass, fields: Record<string, WIT.Type>, v: any): void {
    const ty = isHandle(v) ? fields[(v as any).tag] : undefined;
    if (ty) {
      ty.accept(this, (v as any).val);
    }
  }
  public visitRec(_t: WIT.RecClass, ty: WIT.Type, v: any): void {
    ty.accept(this, v);
  }
}

export function ownedHandles(t: WIT.Type, value: any): Array<[WIT.ResourceClass, object]> {
  const visitor = new Handles(false);
  t.accept(visitor, value);
  return visitor.found.map(([resource, obj]) => [resource, obj]);
}

// The owned and borrowed handles in the arguments of a call, and whether each is a borrow.
export function argHandles(func: WIT.FuncClass, args: any[]): Array<[WIT.ResourceClass, object, boolean]> {
  const visitor = new Handles(true);
  func._args.forEach(([_, type], i) => type.accept(visitor, args[i]));
  return visitor.found;
}
