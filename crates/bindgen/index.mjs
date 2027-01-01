import { WASIShim } from '@bytecodealliance/preview2-shim/instantiation';
import { instantiate } from '../../src/obj/bindgen.js';

// Each execution binds the live handle tables of its own jco instance.
export async function createBindgen({ pairId = () => undefined, getCoreModule } = {}) {
  const wasi = new WASIShim().getImportObject();
  return instantiate(getCoreModule, { ...wasi, 'local:bindgen/pairs': { pairId } });
}

export async function compileCore(url) {
  if (url.protocol === 'file:') {
    const { readFile } = await import('node:fs/promises');
    return WebAssembly.compile(await readFile(url));
  }
  return WebAssembly.compileStreaming(fetch(url));
}
