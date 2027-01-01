/** @module Interface local:bindgen/trace **/
/**
 * @throws {Error & { payload: string }} The error of the result, as the `payload` of the thrown error.
 */
export function inspect(text: string): Document;
export type Side = import('./proxy-recorder-types.js').Side;
export type Effect = import('./proxy-recorder-types.js').Effect;
export interface Observation {
  number: number,
  sourceLine: number,
  raw: string,
  display: string,
  side: Side,
  returnValue?: string,
  effects: Array<Effect>,
  pair?: string,
  handoffs: Array<string>,
  pairs: Array<string>,
  causal: Uint32Array,
  stability: Uint32Array,
  at?: bigint,
  overhead?: bigint,
  calledAt?: bigint,
  returnedAt?: bigint,
}
export interface Diagnostic {
  sourceLine: number,
  message: string,
}
export interface Document {
  observations: Array<Observation>,
  skipped: Array<Diagnostic>,
}

export class Cursor implements Disposable {
  /**
   * This type does not have a public constructor.
   */
  private constructor();
  /**
  * @throws {Error & { payload: string }} The error of the result, as the `payload` of the thrown error.
  */
  static parse(text: string): Cursor;
  next(): string | undefined;
  nextOf(owner: Side): string | undefined;
  pending(): string | undefined;
  /**
  * @throws {Error & { payload: string }} The error of the result, as the `payload` of the thrown error.
  */
  push(json: string): void;
  /**
  * @throws {Error & { payload: string }} The error of the result, as the `payload` of the thrown error.
  */
  finish(): void;
  [Symbol.dispose](): void;
}
