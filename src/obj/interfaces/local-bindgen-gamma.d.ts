/** @module Interface local:bindgen/gamma **/
export function ruleOf(ty: ResourceType, isBorrow: boolean, sender: Sender): Rule;
/**
 * # Variants
 * 
 * ## `"host"`
 * 
 * ## `"guest"`
 */
export type Owner = "host" | "guest";
export interface ResourceType {
  owner: Owner,
  name: string,
}
/**
 * # Variants
 * 
 * ## `"host"`
 * 
 * ## `"guest"`
 */
export type Sender = "host" | "guest";
/**
 * # Variants
 * 
 * ## `"bind"`
 * 
 * ## `"lend"`
 * 
 * ## `"move"`
 * 
 * ## `"borrow"`
 */
export type Rule = "bind" | "lend" | "move" | "borrow";
export interface Pending {
  label: string,
  scoped: boolean,
}
export type Elaborated = ElaboratedNew | ElaboratedExisting;
export interface ElaboratedNew {
  tag: 'new',
  val: Pending,
}
export interface ElaboratedExisting {
  tag: 'existing',
  val: number,
}
export interface Binding {
  label: string,
  ty: ResourceType,
  id: number,
  scoped: boolean,
}

export class Context implements Disposable {
  constructor()
  relate(ty: ResourceType, id: number, isBorrow: boolean, sender: Sender, expected: string | undefined): string;
  elab(handle: string, ty: ResourceType, isBorrow: boolean): Elaborated;
  bind(label: string, ty: ResourceType, id: number, scoped: boolean): void;
  take(handle: string): [ResourceType, number];
  endScope(): void;
  labelOf(ty: ResourceType, id: number): string | undefined;
  choices(ty: ResourceType, isBorrow: boolean, used: Array<string>): Array<string>;
  bindings(): Array<Binding>;
  [Symbol.dispose](): void;
}
