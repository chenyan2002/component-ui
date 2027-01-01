/** @module Interface proxy:util/gamma-types **/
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
export type Elaborated = ElaboratedNew | ElaboratedExisting;
export interface ElaboratedNew {
  tag: 'new',
  val: string,
}
export interface ElaboratedExisting {
  tag: 'existing',
  val: number,
}
/**
 * # Variants
 *
 * ## `"readable"`
 *
 * ## `"writable"`
 */
export type EndKind = "readable" | "writable";
/**
 * # Variants
 *
 * ## `"guest"`
 *
 * ## `"out"`
 */
export type Place = "guest" | "out";
export interface EndPair {
  readable?: Place,
  writable?: Place,
}
