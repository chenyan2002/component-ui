/// <reference lib="esnext.disposable" />

import type { Root } from './target/js/p3-runtime.js';
export type * from './target/js/interfaces/local-p3-api.js';

export function createRuntime(options?: {
  pairId?: (instance: number, handle: number) => bigint | undefined;
  getCoreModule?: (name: string) => WebAssembly.Module | Promise<WebAssembly.Module>;
}): Promise<Root['api']>;
