import { createBindgen, compileCore } from '../crates/bindgen/index.mjs';

// Vite fingerprints the Wasm assets. The Node build copies them next to the bundle.
function compile(name: string) {
  const base = name.replace(/\.wasm$/, '');
  const url = import.meta.url.startsWith('file:')
    ? new URL(name, import.meta.url)
    : new URL(`./obj/${base}.wasm`, import.meta.url);
  return compileCore(url);
}

const modules = new Map<string, Promise<WebAssembly.Module>>();
function getCoreModule(name: string) {
  let module = modules.get(name);
  if (!module) {
    module = compile(name);
    modules.set(name, module);
  }
  return module;
}

// Stateless operations share one instance. Each guest gets separate memory,
// labels and pair lookup, backed by the very same compiled modules.
export function bindgenForGuest(pairId?: (instance: number, handle: number) => bigint | undefined) {
  return createBindgen({ getCoreModule, pairId });
}

export const { generateAst, demangle, wave, gamma, trace, abi } = await bindgenForGuest();
