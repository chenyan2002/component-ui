import { generate } from '@bytecodealliance/jco/component';
import { filesystem, sockets } from '@bytecodealliance/preview2-shim';
import { WASIShim } from '@bytecodealliance/preview2-shim/instantiation';
import * as WIT from './wit';
import { importKey } from './call-record';
import { byImportName } from './import-observer';
import { hooksName, type AbiStore } from './abi-instrument';
import { linkRuntime, runtimePackage } from './abi-provider';
import type { HookSite } from './obj/interfaces/local-bindgen-abi';
import { generateAst, abi as instrument } from './bindgen';
import { Platform } from './platform';

type Transpiled = Awaited<ReturnType<typeof generate>>;

// jco types its output files as possibly SharedArrayBuffer-backed, but they are plain ArrayBuffers.
function fileBytes(transpiled: Transpiled, name: string): Uint8Array<ArrayBuffer> {
  const [_, bytes] = transpiled.files.find(([file]) => file === name)!;
  return bytes as Uint8Array<ArrayBuffer>;
}

const TRANSPILED_NAME = 'component';

// Interfaces implemented by the preview2 shim, keyed like jco's import specifiers (`wasi:cli/stdout`).
const WASI_INTERFACES = new Set(Object.keys(new WASIShim().getImportObject()));

// JS Promise Integration lets an import return a promise that the guest waits for, e.g. while
// the user answers the prompt of a missing import. The app requires it.
export const JSPI_SUPPORTED = typeof (WebAssembly as any).Suspending === 'function' && typeof (WebAssembly as any).promising === 'function';

// jco refers to functions as `iface#name`, or `name` at the root, e.g. `wasi:io/poll#[method]pollable.block`.
function jcoNames(iface: WIT.InterfaceClass): string[] {
  const resourceFuncs = iface.get_resources().flatMap((resource) => Object.values(resource._fields));
  // Native async WIT functions already have a jco lowering. Forcing manual
  // JSPI on them makes a blocking lowering resume before its promise settles.
  return [...Object.values(iface._fields), ...resourceFuncs]
    .filter(func => !func.isAsync)
    .map((func) => (iface.isRoot ? func._witName : `${iface._name}#${func._witName}`));
}

export interface LoadedComponent {
  transpiled: Transpiled;
  sites: HookSite[];
  interfaces: WIT.InterfaceClass[];
  // The imported interfaces, named like jco's import specifiers, possibly with a version.
  imports: WIT.InterfaceClass[];
  // Preview 3 interfaces stay available to the host or mock editor even
  // when the Preview 2 shim handles older versions of the same interface.
  wasiShim: boolean;
  // Imports the WASI shim doesn't provide; the user supplies them as JS source.
  customImports: string[];
}

// Receives the text the component writes to stdout and stderr, as it is written.
interface ComponentOutput {
  stdout(text: string): void;
  stderr(text: string): void;
}

// An output stream handler that decodes UTF-8, keeping multi-byte characters split across writes intact.
function textStream(onText: (text: string) => void) {
  const decoder = new TextDecoder();
  const emit = (text: string) => {
    if (text) {
      onText(text);
    }
  };
  const flush = () => emit(decoder.decode());
  return {
    write: (contents: Uint8Array) => emit(decoder.decode(contents, { stream: true })),
    flush,
    blockingFlush: flush,
  };
}

// The WASI imports for one component instance, with the shim's opt-in capabilities enabled.
function wasiImports(output: ComponentOutput): Record<string, unknown> {
  return new WASIShim({
    stdout: textStream(output.stdout),
    stderr: textStream(output.stderr),
    // An ephemeral filesystem with an empty root directory.
    browserFilesystem: {
      adapter: new filesystem.InMemoryFilesystemAdapter(),
      preopens: { '/': { dir: {} } },
    },
    // These in-memory sockets only connect within this page.
    tcpSockets: new sockets.InMemoryTcpSockets(),
    udpSockets: new sockets.InMemoryUdpSockets(),
  }).getImportObject();
}

export async function loadComponent(platform: Platform, component: Uint8Array, wasiShim = true): Promise<LoadedComponent> {
  const binding = await platform.importModule(generateAst(component));
  const { exports: interfaces, imports }: Record<'exports' | 'imports', WIT.InterfaceClass[]> = binding.Factory({ IDL: WIT });
  if (imports.some(iface => importKey(iface._name) === hooksName)) {
    throw new Error(`${hooksName} is reserved for instrumentation. Load the original component.`);
  }
  const { component: rewritten, sites } = instrument.prepare(component);
  // jco normally merges different versions into a single import. Explicit
  // identity mappings retain the qualified names of newer WASI interfaces.
  const map: Array<[string, string]> = [];
  for (const iface of imports) {
    const name = iface._name;
    if (name.startsWith('wasi:') && importKey(name) === name && name.includes('@')) map.push([name, name]);
  }
  const transpiled = await generate(rewritten, {
    map,
    cmRuntimeEsModule: runtimePackage,
    name: TRANSPILED_NAME,
    noNodejsCompat: true,
    noTypescript: true,
    base64Cutoff: 1000000,
    instantiation: { tag: 'async' },
    // Any import may wait for the user: missing ones are mocked, waiting for their results, and
    // so are the methods of mock host resources, which the UI can hand to exports. The exports
    // that can call them must be async too.
    asyncMode: { tag: 'jspi', val: { imports: imports.flatMap(jcoNames), exports: interfaces.flatMap(jcoNames) } },
  });
  const grouped = byImportName(imports);
  for (const pkg of transpiled.imports) {
    if ((grouped.get(importKey(pkg))?.length ?? 0) > 1) throw new Error(`Ambiguous ABI import ${pkg}`);
  }
  if (sites.length && !transpiled.imports.includes(hooksName)) throw new Error('Missing ABI hook import');
  transpiled.imports = transpiled.imports.filter(pkg => pkg !== hooksName);
  return withWasiShim({ transpiled, sites, interfaces, imports, wasiShim, customImports: [] }, wasiShim);
}

// The component with WASI from the shim, or without it, which needs no new transpilation.
export function withWasiShim(component: LoadedComponent, wasiShim: boolean): LoadedComponent {
  const customImports = component.transpiled.imports.filter((pkg) => !wasiShim || !WASI_INTERFACES.has(importKey(pkg)));
  return { ...component, wasiShim, customImports };
}

// jco checks at instantiation that every imported function exists. Stub the ones the user
// didn't provide, so the component still instantiates and only fails if it calls them.
export function stubMissingImports(pkg: string, mod: object): object {
  return new Proxy(mod, {
    get(target, key, receiver) {
      // `then` is excluded so the module isn't mistaken for a promise.
      if (typeof key !== 'string' || key === 'then' || key in target) {
        return Reflect.get(target, key, receiver);
      }
      // A plain function, so it also works where a resource class is expected.
      return function missingImport() {
        throw new Error(`Import ${pkg}.${WIT.kebabName(key)} is not implemented`);
      };
    },
  });
}

interface ImportHooks {
  // Completes the module for `pkg`: the user's, or for `wasi` the shim's.
  complete(pkg: string, mod: object, wasi: boolean): object;
  // Wraps the import object for `pkg`, e.g. to observe the resources it hands out.
  wrap(pkg: string, mod: object, wasi: boolean): object;
}

export async function instantiate(
  platform: Platform,
  { transpiled, customImports }: LoadedComponent,
  customImportCode: Record<string, string>,
  output: ComponentOutput,
  { complete, wrap }: ImportHooks,
  abi: AbiStore,
) {
  try {
    const js = fileBytes(transpiled, `${TRANSPILED_NAME}.js`);
    const mod = await platform.importModule(linkRuntime(js));
    const wasi = wasiImports(output);
    const imports: Record<string, unknown> = { [hooksName]: abi.hooks };
    for (const pkg of transpiled.imports) {
      const key = importKey(pkg);
      const shim = !customImports.includes(pkg);
      const host = shim ? wasi[key] as object : await platform.importModule(customImportCode[pkg] ?? '');
      imports[pkg] = wrap(pkg, complete(pkg, host, shim), shim);
    }
    const load = (core: string) => WebAssembly.compile(fileBytes(transpiled, core));
    const exports = await mod.link(abi.modules)(load, imports);
    abi.ready(exports);
    return exports;
  } catch (err) {
    abi.dispose();
    throw err;
  }
}
