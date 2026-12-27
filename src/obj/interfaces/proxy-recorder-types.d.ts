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
