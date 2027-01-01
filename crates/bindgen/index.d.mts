/// <reference lib="esnext.disposable" />

import type { Root } from '../../src/obj/bindgen.js';

export function createBindgen(options?: {
  pairId?: (instance: number, handle: number) => bigint | undefined;
  getCoreModule?: (name: string) => WebAssembly.Module | Promise<WebAssembly.Module>;
}): Promise<Root>;

export function compileCore(url: URL): Promise<WebAssembly.Module>;
