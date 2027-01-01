/** @module Interface proxy:recorder/types@0.1.0 **/
export type Side = SideHost | SideGuest;
export interface SideHost {
  tag: 'host',
  val: string,
}
export interface SideGuest {
  tag: 'guest',
  val: string,
}
export type Effect = EffectBind | EffectLend | EffectMove | EffectBorrow | EffectReadable | EffectWritable;
export interface EffectBind {
  tag: 'bind',
  val: string,
}
export interface EffectLend {
  tag: 'lend',
  val: string,
}
export interface EffectMove {
  tag: 'move',
  val: string,
}
export interface EffectBorrow {
  tag: 'borrow',
  val: string,
}
export interface EffectReadable {
  tag: 'readable',
  val: string,
}
export interface EffectWritable {
  tag: 'writable',
  val: string,
}
/**
 * # Variants
 *
 * ## `"completed"`
 *
 * ## `"dropped"`
 *
 * ## `"cancelled"`
 */
export type CopyResult = "completed" | "dropped" | "cancelled";
