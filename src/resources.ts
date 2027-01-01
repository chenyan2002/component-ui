import * as WIT from './wit';
import type { MockEnds } from './mock-ends';
import { qualified } from './call-record';
import { abi, gamma } from './bindgen';
import type { Session } from './obj/interfaces/local-bindgen-abi';
import type { Binding, ResourceType, Rule, Sender } from './obj/interfaces/local-bindgen-gamma';

type InstanceState = 'live' | 'moved' | 'dropped';

// What the table shows of an instance, from Γ: bound, its label held by the UI (a guest
// resource) or by the guest (a host object); lent to the guest for the current export call;
// held, a host object the UI holds that Γ hasn't bound, e.g. a mock it made; or ended, as it
// moved or was dropped.
export type Status = 'bound' | 'lent' | 'held' | 'moved' | 'dropped';

// Who holds an instance: its status, whether the UI holds it, the guest's handles on a host
// object, not lent, and the call it is lent to, if it is. All but the UI's holding of a host
// object come from Γ's bindings.
export interface Holding {
  status: Status;
  you: boolean;
  guest: number;
  lent?: string;
}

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
  // What happened to it since it was made, before its fate, e.g. `lent to exports.f(#borrow-y-1)`.
  history: string[];
  // Whether the UI holds a host object, e.g. as an export returned it. Γ doesn't bind it then:
  // the guest's handles on it are its bindings.
  ui: boolean;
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

export type OwnedHandle = [WIT.ResourceClass | WIT.StreamClass | WIT.FutureClass, object];
type ArgumentHandle = [...OwnedHandle, boolean];

// The resource instances of one component instance, as Γ labels them. Γ
// binds a label to each resource the guest holds of the host's, and to each the host holds of
// the guest's; the rules apply where values cross between the UI or the host and the guest.
// Emits `change` events.
export class ResourceRegistry extends EventTarget {
  // Called for each new instance, guest- or host-implemented.
  public onInstance?: (instance: Instance) => void;

  public mockEnds?: MockEnds;
  public asyncHandleId?: (type: WIT.AsyncHandle, value: object | number) => string;
  // Each borrow is tied to the export task that received it.
  private readonly lends = new Map<string, { call: string; instances: Set<Instance> }>();
  // The resources the host implements: those the imports define.
  private readonly imported: Set<WIT.ResourceClass>;

  // Whether the host implements the resource, i.e. an import defines it.
  public isImported(resource: WIT.ResourceClass): boolean {
    return this.imported.has(resource);
  }
  private readonly types = new Map<WIT.ResourceClass, ResourceType>();
  // Identities of the objects that have crossed, distinct among all of them.
  private readonly identities = new WeakMap<object, number>();
  private lastIdentity = 0;
  // Instances in creation order.
  private instances: Instance[] = [];
  // By label; a label a recording gives again, once its instance is gone, is the newest's.
  private readonly byId = new Map<string, Instance>();
  private readonly byObj = new Map<object, Instance>();
  private readonly byIdentity = new Map<number, Instance>();
  // The labels recordings give new host objects, e.g. `#y-3` for a new mock, or the label a
  // replay gives the shim's stream, which Γ binds as they cross.
  private readonly names = new WeakMap<object, string>();
  // The labels instances have had, which `fresh` doesn't give again. Γ counts past those it binds,
  // but not those of host objects the UI holds that never crossed, e.g. a direct host call's,
  // which a replay names as its file says.
  private readonly given = new Set<string>();
  // The object whose destructor `drop` is running, which isn't the guest dropping it.
  private dropping?: object;
  // Γ's bindings since it last changed.
  private snapshot?: Binding[];

  constructor(imports: WIT.InterfaceClass[] = [], private readonly gamma: Session = abi.Session.recordRun([], false)) {
    super();
    this.imported = new Set(imports.flatMap((iface) => iface.get_resources()));
  }

  // τ, the resource's type in Γ: whose it is, and its qualified WIT name, e.g.
  // `wasi:io/streams@0.2.3.output-stream`.
  private ty(resource: WIT.ResourceClass): ResourceType {
    let ty = this.types.get(resource);
    if (!ty) {
      ty = { owner: this.imported.has(resource) ? 'host' : 'guest', name: qualified(resource._interface, resource.witName) };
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
  // instance, made with `origin` if it is new. With `expected`, the label a recording has
  // for it, this is Check: Bind takes that label, and Move requires it. Otherwise Bind and Lend
  // take the label the object was named, which must be free; or keep the instance's label while
  // Γ hasn't bound it, e.g. a host object that comes back to the guest; or take a fresh one.
  // Throws if the rule's premises don't hold, e.g. an instance that already moved.
  private relate(
    resource: WIT.ResourceClass, obj: object, borrow: boolean, sender: Sender, origin: string, expected?: string, scope?: string,
  ): Instance {
    const ty = this.ty(resource);
    const identity = this.identity(obj);
    let instance = this.byObj.get(obj);
    const rule = gamma.ruleOf(ty, borrow, sender);
    this.snapshot = undefined;
    const prefix = borrow ? 'borrow-' : '';
    const binds = rule === 'bind' || rule === 'lend';
    let handle: string | undefined;
    const relate = (label?: string) => this.gamma.relate(ty, identity, borrow, sender,
      label === undefined ? undefined : prefix + label, scope);
    const named = this.names.get(obj);
    if (expected !== undefined) {
      handle = relate(expected);
    } else if (named !== undefined && binds) {
      this.names.delete(obj);
      handle = relate(named);
    } else if (instance && binds) {
      try {
        handle = relate(instance.id);
      } catch {
        // The label is bound, e.g. as the guest already holds a handle on the object.
      }
    }
    // A fresh label is the registry's, which no instance has had (see `fresh`).
    handle ??= relate(binds ? this.fresh(resource) : undefined);
    instance ??= this.create(resource, obj, origin, handle.replace(/^borrow-/, ''), identity, false);
    return instance;
  }

  // Relate readers and resources in WIT order. A reader can be lifted or
  // lowered at a different time, or simply displayed without being sent.
  private *resourceHandles(handles: (ArgumentHandle | OwnedHandle)[], sender: Sender) {
    for (const [index, [type, obj, borrow = false]] of handles.entries()) {
      if (type instanceof WIT.ResourceClass) {
        yield [type, obj, borrow, index] as const;
      } else {
        const label = this.asyncHandleId?.(type, obj);
        if (!label) throw new Error(`Unbound ${type.name}`);
        this.gamma.relateReader('#' + label, sender);
      }
    }
  }

  // The UI calls an export, `call`, with `handles` among its arguments, including a method's
  // `self`: owned host objects are the guest's now, and owned guest resources move back to it.
  // Borrowed host objects are lent to the guest until the call returns.
  public sent(handles: ArgumentHandle[], call: string, task: string) {
    for (const [resource, obj, borrow] of this.resourceHandles(handles, 'host')) {
      const instance = this.relate(resource, obj, borrow, 'host', 'new mock', undefined, task);
      if (!borrow) {
        instance.ui = false;
        this.update(instance, ['moved', `moved into ${call}`]);
      } else if (instance.host) {
        let scope = this.lends.get(task);
        if (!scope) this.lends.set(task, scope = { call, instances: new Set() });
        scope.instances.add(instance);
        instance.history.push(`lent to ${call}`);
        this.update(instance);
      }
    }
  }

  // An export returned `owned` to the UI, or threw them in an `err`: the guest's resources are
  // new instances, and host objects are the UI's now. With `labels`, those a recording has
  // for them, in order, Γ checks them (see `relate`).
  public returned(owned: OwnedHandle[], origin: string, labels?: string[]) {
    for (const [resource, obj, , i] of this.resourceHandles(owned, 'guest')) {
      const expected = labels?.[i];
      const known = this.byObj.has(obj);
      if (this.imported.has(resource) && !known) {
        // A host object the guest got where the registry didn't see it.
        if (expected !== undefined) {
          this.name(obj, expected);
        }
        this.hold(resource, obj, origin);
        continue;
      }
      const instance = this.relate(resource, obj, false, 'guest', origin, expected);
      instance.ui = instance.host;
      if (known && instance.host) {
        instance.history.push(`returned by ${origin}`);
      }
      this.update(instance);
    }
  }

  // Import arguments can include borrows, including a method's receiver.
  public moved(handles: ArgumentHandle[], fate: string) {
    for (const [resource, obj, borrow] of this.resourceHandles(handles, 'guest')) {
      if (!this.byObj.has(obj)) continue;
      const instance = this.relate(resource, obj, borrow, 'guest', '');
      if (!borrow) this.update(instance, ['moved', fate]);
    }
  }

  // An import returned `owned` to the guest, or threw them in an `err`, e.g. the stream
  // `get-stdout` returns. One the UI held is the guest's now.
  public acquired(owned: OwnedHandle[], origin: string) {
    for (const [resource, obj] of this.resourceHandles(owned, 'host')) {
      const known = this.byObj.has(obj);
      const instance = this.relate(resource, obj, false, 'host', origin);
      if (known) {
        instance.history.push(`given to the guest by ${origin}`);
      }
      instance.ui = false;
      this.update(instance);
    }
  }

  // The guest dropped a handle on a host object. Returns its instance, if the guest held it;
  // not when the UI drops it.
  public guestDropped(obj: object): Instance | undefined {
    const instance = this.byObj.get(obj);
    if (!instance?.host || obj === this.dropping || this.holding(instance).guest === 0) {
      return undefined;
    }
    this.update(this.relate(instance.resource, obj, false, 'guest', ''), ['dropped', 'dropped by the guest']);
    return instance;
  }

  // Ends the export call: the guest's borrows of the host objects it was lent end with it.
  public endScope(task: string) {
    const scope = this.lends.get(task);
    if (!scope) return;
    this.lends.delete(task);
    // export-ret normally releases these in Γ. Also clean up after a trap.
    this.gamma.endScope(task);
    this.snapshot = undefined;
    scope.instances.forEach(instance => this.update(instance));
  }

  // Registers a host object the UI holds without the guest, e.g. a mock it is about to pass, or
  // one the host returned when the UI called it directly. A new one gets the label it was
  // named, or a fresh one, which Γ binds once it crosses.
  public hold(resource: WIT.ResourceClass, obj: object, origin: string): Instance {
    let instance = this.byObj.get(obj);
    if (!instance) {
      const label = this.names.get(obj) ?? this.fresh(resource);
      this.names.delete(obj);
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
    const instance: Instance = { id, resource, obj, host, identity, state: 'live', origin, history: [], ui, version: 0 };
    this.instances.push(instance);
    this.byId.set(id, instance);
    this.given.add(id);
    this.byObj.set(obj, instance);
    this.byIdentity.set(identity, instance);
    this.onInstance?.(instance);
    this.changed();
    return instance;
  }

  private bindings(): Binding[] {
    return (this.snapshot ??= this.gamma.bindings());
  }

  // Γ's bindings of the instance: the guest's handles on a host object, lent ones included, or
  // the UI's of a guest resource.
  private bindingsOf(instance: Instance): Binding[] {
    const { owner, name } = this.ty(instance.resource);
    return this.bindings().filter((b) => b.id === instance.identity && b.ty.owner === owner && b.ty.name === name);
  }

  // Who holds the instance, from Γ (see `Holding`).
  public holding(instance: Instance): Holding {
    if (instance.state !== 'live') {
      return { status: instance.state, you: false, guest: 0 };
    }
    const bindings = this.bindingsOf(instance);
    if (!instance.host) {
      return { status: 'bound', you: bindings.length > 0, guest: 0 };
    }
    const guest = bindings.filter((b) => b.scope === undefined).length;
    const task = bindings.find(b => b.scope !== undefined)?.scope;
    const lent = task === undefined ? undefined : this.lends.get(task)?.call ?? task;
    const status = lent !== undefined ? 'lent' : guest > 0 ? 'bound' : 'held';
    return { status, you: instance.ui, guest, lent };
  }

  // Whether the instance is still held: by the UI, or by the guest, not lent.
  private held(instance: Instance): boolean {
    const bindings = this.bindingsOf(instance);
    return instance.host ? instance.ui || bindings.some((b) => b.scope === undefined) : bindings.length > 0;
  }

  // Updates the instance once it changed hands: live while anyone holds it, else `ending`. An
  // instance that comes back, e.g. a host object the guest gives back to the UI, keeps how it
  // ended in its history.
  private update(instance: Instance, ending?: [InstanceState, string]) {
    if (this.held(instance)) {
      if (instance.fate !== undefined) {
        instance.history.push(instance.fate);
      }
      instance.state = 'live';
      instance.fate = undefined;
    } else if (ending) {
      [instance.state, instance.fate] = ending;
    }
    this.touch(instance);
  }

  // The number of instances of each status, e.g. for the table's header.
  public counts(): Record<Status, number> {
    const counts: Record<Status, number> = { bound: 0, lent: 0, held: 0, moved: 0, dropped: 0 };
    this.instances.forEach((instance) => counts[this.holding(instance).status]++);
    return counts;
  }

  // τ's qualified name, e.g. `wasi:io/streams@0.2.3.output-stream`.
  public typeName(resource: WIT.ResourceClass): string {
    return this.ty(resource).name;
  }

  // The rule for a handle the host sends, own or a borrow: from the UI to an export, or from an
  // import to the guest.
  public hostRule(resource: WIT.ResourceClass, borrow: boolean): Rule {
    return gamma.ruleOf(this.ty(resource), borrow, 'host');
  }

  // A label neither Γ nor an instance has had, e.g. `y-5`, for a new resource. Takes the number.
  public fresh(resource: WIT.ResourceClass): string {
    // A host object the host sends is a Bind, whose only choice is a fresh label; Γ names it
    // by the type's name alone, whoever's it is.
    const ty: ResourceType = { owner: 'host', name: this.ty(resource).name };
    for (;;) {
      const [label] = this.gamma.choices(ty, false, []);
      if (!this.given.has(label)) {
        return label;
      }
    }
  }

  // Names a new host object with the label a recording gave it, e.g. a mock's, which Γ
  // binds once it crosses.
  public name(obj: object, label: string) {
    this.names.set(obj, label);
  }

  // The instance bound to the label at the resource's type, which the host can send back to
  // the guest (Move or Borrow).
  public boundTo(resource: WIT.ResourceClass, label: string): Instance | undefined {
    const { owner, name } = this.ty(resource);
    const binding = this.bindings().find((b) => b.label === label && b.ty.owner === owner && b.ty.name === name);
    return binding && this.byIdentity.get(binding.id);
  }

  // The instances the host can send back at a Move or Borrow: Γ's bindings at the resource's
  // type, not lent.
  public bound(resource: WIT.ResourceClass, borrow: boolean): Instance[] {
    return this.gamma.choices(this.ty(resource), borrow, [])
      .flatMap((handle) => this.boundTo(resource, handle.replace(/^borrow-/, '')) ?? []);
  }

  // Host objects the UI holds, which it can pass to an export (Bind or Lend).
  public uiHeld(resource: WIT.ResourceClass): Instance[] {
    return this.instances.filter((i) => i.resource === resource && i.host && i.ui && i.state === 'live');
  }

  // Throws unless a new resource can take the label at a Bind or Lend: Γ hasn't bound it, and no
  // live instance has it.
  public checkFree(label: string) {
    if (this.byId.get(label)?.state === 'live') {
      throw new Error(`#${label} is live; a new mock needs a label of its own`);
    }
    this.gamma.checkFree(label);
  }

  public instanceOf(obj: unknown): Instance | undefined {
    return typeof obj === 'object' && obj !== null ? this.byObj.get(obj) : undefined;
  }

  // The label of an object's handle: the one Γ binds it to, or the instance's.
  public idOf(obj: unknown): string | undefined {
    const instance = this.instanceOf(obj);
    return instance && (this.gamma.labelOf(this.ty(instance.resource), instance.identity) ?? instance.id);
  }

  public instance(id: string): Instance | undefined {
    return this.byId.get(id);
  }

  // Table rows, in creation order.
  public rows(): Instance[] {
    return this.instances;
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
      this.snapshot = undefined;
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

  // Forgets every row whose instance ended.
  public dismissEnded() {
    this.remove(this.instances.filter((instance) => instance.state !== 'live'));
  }

  private remove(dead: Instance[]) {
    if (dead.length === 0) {
      return;
    }
    for (const instance of dead) {
      if (this.byId.get(instance.id) === instance) {
        this.byId.delete(instance.id);
      }
      this.byObj.delete(instance.obj);
      this.byIdentity.delete(instance.identity);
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

// Who holds a live instance, e.g. `held by you, guest ×2`, or `lent to the guest for
// exports.f(#borrow-y-1)`; undefined for one that ended.
export function holdersText(holding: Holding): string | undefined {
  const guest = holding.guest > 1 ? `guest ×${holding.guest}` : holding.guest === 1 ? 'guest' : undefined;
  const names = [holding.you ? 'you' : undefined, guest].filter((name) => name !== undefined);
  const parts = [
    names.length > 0 ? `held by ${names.join(', ')}` : undefined,
    holding.lent !== undefined ? `lent to the guest for ${holding.lent}` : undefined,
  ].filter((part) => part !== undefined);
  return parts.length > 0 ? parts.join('; ') : undefined;
}

// An instance with where it came from, where it went if it moved or was dropped, and who holds
// it, e.g. `#y-1 (from new imports/y(10); moved into imports/y.add(#y-1, 10))`, as the table
// shows it.
export function describeInstance(registry: ResourceRegistry, instance: Instance): string {
  const parts = [`from ${instance.origin}`, instance.fate, holdersText(registry.holding(instance))].filter((part) => part !== undefined);
  return `#${instance.id} (${parts.join('; ')})`;
}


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
  return func.callKind === 'constructor' || resourcesOf([...func._args.map(([_, ty]) => ty), ...(func.ret ? [func.ret] : [])]).length > 0;
}

// The `ok` and `err` types of a function returning a `result`; jco returns the `ok` payload
// and throws on `err`.
function resultTypes(func: WIT.FuncClass): { ok?: WIT.Type; err?: WIT.Type } | undefined {
  const { ret } = func;
  const inner = ret instanceof WIT.RecClass ? ret.get_type() : ret;
  return inner instanceof WIT.ResultClass ? inner._fields : undefined;
}

// The type of the JS value a call returns.
export function returnedType(func: WIT.FuncClass): WIT.Type | undefined {
  const result = resultTypes(func);
  return result ? result.ok : func.ret;
}

// The type of the error payload a call throws, if it returns a `result`.
export function thrownType(func: WIT.FuncClass): WIT.Type | undefined {
  return resultTypes(func)?.err;
}

// What jco passes as the `err` of a `result` when a call throws: a `ComponentError`'s payload,
// or anything thrown that isn't an `Error`. Undefined for an `Error`, which traps.
export function thrownPayload(err: unknown): { value: unknown } | undefined {
  if (typeof err === 'object' && err !== null && Object.prototype.hasOwnProperty.call(err, 'payload')) {
    return { value: (err as { payload: unknown }).payload };
  }
  return err instanceof Error ? undefined : { value: err };
}

function isHandle(value: unknown): value is object {
  return typeof value === 'object' && value !== null;
}

// Collects the owned handles, and optionally the borrowed ones, inside a JS value of the given type.
class Handles extends WIT.Visitor<any, void> {
  // Preserve the position of every reader, including those mixed with resources.
  public readonly found: ArgumentHandle[] = [];

  constructor(private readonly borrows: boolean) {
    super();
  }

  public visitType<T>(_t: WIT.Type<T>, _v: any): void {}
  public visitAsyncHandle(t: WIT.AsyncHandle, v: any): void {
    if (t.kind !== 'error-context' && isHandle(v)) this.found.push([t, v, false]);
  }
  public visitOwned(t: WIT.OwnedClass, _ty: WIT.Type, v: any): void {
    if (isHandle(v)) {
      this.found.push([t.resource, v, false]);
    }
  }
  public visitBorrow(t: WIT.BorrowClass, _ty: WIT.Type, v: any): void {
    if (this.borrows && isHandle(v)) {
      this.found.push([t.resource, v, true]);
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

export function ownedHandles(t: WIT.Type, value: any): OwnedHandle[] {
  const visitor = new Handles(false);
  t.accept(visitor, value);
  return visitor.found.map(([resource, obj]) => [resource, obj]);
}

// The owned and borrowed handles in the arguments of a call, and whether each is a borrow.
export function argHandles(func: WIT.FuncClass, args: any[]): ArgumentHandle[] {
  const visitor = new Handles(true);
  func._args.forEach(([_, type], i) => type.accept(visitor, args[i]));
  return visitor.found;
}
