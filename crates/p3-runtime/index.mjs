import { WASIShim } from '@bytecodealliance/preview2-shim/instantiation';
import { instantiate } from './target/js/p3-runtime.js';

// Pass a loader when bundling the core modules at a different location.
// Each instantiation owns its pair lookup, Wasm memory and resource tables.
export async function createRuntime({ pairId = () => undefined, getCoreModule } = {}) {
  const imports = new WASIShim().getImportObject();
  const { api } = await instantiate(getCoreModule, { ...imports, 'local:p3/pairs': { pairId } });
  return api;
}
