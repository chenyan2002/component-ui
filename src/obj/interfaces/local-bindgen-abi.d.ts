/** @module Interface local:bindgen/abi **/
/**
 * @throws {Error & { payload: string }} The error of the result, as the `payload` of the thrown error.
 */
export function prepare(component: Uint8Array): Prepared;
export type CopyResult = import('./proxy-recorder-types.js').CopyResult;
export type ResourceType = import('./proxy-util-gamma-types.js').ResourceType;
export type Sender = import('./proxy-util-gamma-types.js').Sender;
export type Elaborated = import('./proxy-util-gamma-types.js').Elaborated;
export type EndKind = import('./proxy-util-gamma-types.js').EndKind;
export type EndPair = import('./proxy-util-gamma-types.js').EndPair;
export type Place = import('./proxy-util-gamma-types.js').Place;
export type Binding = import('./local-bindgen-gamma.js').Binding;
/**
 * # Variants
 *
 * ## `"canonical"`
 *
 * ## `"entry"`
 *
 * ## `"callback"`
 *
 * ## `"post-return"`
 */
export type SiteKind = "canonical" | "entry" | "callback" | "post-return";
export interface HookSite {
  offset: bigint,
  kind: SiteKind,
  op: string,
  functions: Array<string>,
  instance: number,
  definition: number,
}
export interface Prepared {
  component: Uint8Array,
  sites: Array<HookSite>,
}
export type SetChange = SetChangeCreated | SetChangeJoined | SetChangeDropped;
export interface SetChangeCreated {
  tag: 'created',
  val: string,
}
export interface SetChangeJoined {
  tag: 'joined',
  val: [string, string],
}
export interface SetChangeDropped {
  tag: 'dropped',
  val: string,
}
/**
 * # Variants
 *
 * ## `"live"`
 *
 * ## `"checking"`
 *
 * ## `"released"`
 */
export type ReplayMode = "live" | "checking" | "released";
export interface Delivery {
  set: string,
  source: string,
}
export interface Times {
  calledAt: bigint,
  returnedAt: bigint,
}

export class Session implements Disposable {
  /**
   * This type does not have a public constructor.
   */
  private constructor();
  /**
  * @throws {Error & { payload: string }} The error of the result, as the `payload` of the thrown error.
  */
  static recordRun(sites: Array<HookSite>, usePairs: boolean): Session;
  /**
  * @throws {Error & { payload: string }} The error of the result, as the `payload` of the thrown error.
  */
  static replay(sites: Array<HookSite>, usePairs: boolean, text: string): Session;
  /**
  * @throws {Error & { payload: string }} The error of the result, as the `payload` of the thrown error.
  */
  relate(ty: ResourceType, id: number, isBorrow: boolean, sender: Sender, expected: string | undefined, scope: string | undefined): string;
  /**
  * @throws {Error & { payload: string }} The error of the result, as the `payload` of the thrown error.
  */
  relateReader(label: string, sender: Sender): void;
  /**
  * @throws {Error & { payload: string }} The error of the result, as the `payload` of the thrown error.
  */
  elab(handle: string, ty: ResourceType, isBorrow: boolean, scope: string | undefined): Elaborated;
  /**
  * @throws {Error & { payload: string }} The error of the result, as the `payload` of the thrown error.
  */
  attach(label: string, ty: ResourceType, id: number): void;
  /**
  * @throws {Error & { payload: string }} The error of the result, as the `payload` of the thrown error.
  */
  take(handle: string): [ResourceType, number];
  labelOf(ty: ResourceType, id: number): string | undefined;
  choices(ty: ResourceType, isBorrow: boolean, used: Array<string>): Array<string>;
  bindings(): Array<Binding>;
  /**
  * @throws {Error & { payload: string }} The error of the result, as the `payload` of the thrown error.
  */
  checkFree(label: string): void;
  endScope(task: string): void;
  beginWork(): bigint;
  endWork(): bigint;
  /**
  * @throws {Error & { payload: string }} The error of the result, as the `payload` of the thrown error.
  */
  guestDrop(handle: string): void;
  /**
  * @throws {Error & { payload: string }} The error of the result, as the `payload` of the thrown error.
  */
  openExport(): string;
  /**
  * @throws {Error & { payload: string }} The error of the result, as the `payload` of the thrown error.
  */
  startExport(task: string, method: string, args: Array<string>): void;
  /**
  * @throws {Error & { payload: string }} The error of the result, as the `payload` of the thrown error.
  */
  exportRet(task: string, value: string | undefined): void;
  /**
  * @throws {Error & { payload: string }} The error of the result, as the `payload` of the thrown error.
  */
  before(site: number, thread: number, a: number, b: number, c: number): void;
  /**
  * @throws {Error & { payload: string }} The error of the result, as the `payload` of the thrown error.
  */
  after(site: number, thread: number, a: number, b: number, c: number, value: bigint): SetChange | undefined;
  /**
  * @throws {Error & { payload: string }} The error of the result, as the `payload` of the thrown error.
  */
  event(site: number, thread: number, set: number, code: number, payload: Array<[number, number]>): void;
  /**
  * @throws {Error & { payload: string }} The error of the result, as the `payload` of the thrown error.
  */
  call(method: string, args: Array<string>): string;
  /**
  * @throws {Error & { payload: string }} The error of the result, as the `payload` of the thrown error.
  */
  ret(subtask: string, value: string | undefined, timing: Times | undefined): void;
  /**
  * @throws {Error & { payload: string }} The error of the result, as the `payload` of the thrown error.
  */
  hostLabel(isStream: boolean, recorded: string | undefined): string;
  /**
  * @throws {Error & { payload: string }} The error of the result, as the `payload` of the thrown error.
  */
  openPair(id: bigint, isStream: boolean, label: string | undefined): string;
  pairBindings(): Array<[string, EndPair]>;
  /**
  * @throws {Error & { payload: string }} The error of the result, as the `payload` of the thrown error.
  */
  moveReader(label: string, to: Place): void;
  /**
  * @throws {Error & { payload: string }} The error of the result, as the `payload` of the thrown error.
  */
  dropEnd(label: string, end: EndKind): Place;
  /**
  * @throws {Error & { payload: string }} The error of the result, as the `payload` of the thrown error.
  */
  hostWrite(label: string, items: string): void;
  /**
  * @throws {Error & { payload: string }} The error of the result, as the `payload` of the thrown error.
  */
  hostRead(label: string, capacity: number): void;
  /**
  * @throws {Error & { payload: string }} The error of the result, as the `payload` of the thrown error.
  */
  hostDone(label: string, count: number, items: string | undefined, status: CopyResult): void;
  /**
  * @throws {Error & { payload: string }} The error of the result, as the `payload` of the thrown error.
  */
  startResourceDrop(handle: string): void;
  /**
  * @throws {Error & { payload: string }} The error of the result, as the `payload` of the thrown error.
  */
  endResourceDrop(): void;
  /**
  * @throws {Error & { payload: string }} The error of the result, as the `payload` of the thrown error.
  */
  hostEndDrop(label: string, end: EndKind): void;
  nextOnObject(label: string): number | undefined;
  /**
  * @throws {Error & { payload: string }} The error of the result, as the `payload` of the thrown error.
  */
  nextDelivery(): Delivery | undefined;
  /**
  * @throws {Error & { payload: string }} The error of the result, as the `payload` of the thrown error.
  */
  static replayPrefix(sites: Array<HookSite>, usePairs: boolean, text: string): Session;
  replayState(): ReplayMode;
  relaxReplay(): void;
  releaseSchedule(): void;
  /**
  * @throws {Error & { payload: string }} The error of the result, as the `payload` of the thrown error.
  */
  resume(): void;
  nextScheduled(): number | undefined;
  /**
  * @throws {Error & { payload: string }} The error of the result, as the `payload` of the thrown error.
  */
  guestProgress(): number;
  /**
  * @throws {Error & { payload: string }} The error of the result, as the `payload` of the thrown error.
  */
  pairLabel(instance: number, handle: number): string;
  omitTiming(): void;
  snapshot(): string;
  divergentEvent(): string | undefined;
  /**
  * @throws {Error & { payload: string }} The error of the result, as the `payload` of the thrown error.
  */
  finish(): string;
  [Symbol.dispose](): void;
}
