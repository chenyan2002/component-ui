/** @module Interface local:bindgen/gamma **/
/**
 * @throws {Error & { payload: string }} The error of the result, as the `payload` of the thrown error.
 */
export function ruleOf(ty: ResourceType, isBorrow: boolean, sender: Sender): Rule;
export type ResourceType = import('./proxy-util-gamma-types.js').ResourceType;
export type Sender = import('./proxy-util-gamma-types.js').Sender;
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
export interface Binding {
  label: string,
  ty: ResourceType,
  id: number,
  scope?: string,
}
