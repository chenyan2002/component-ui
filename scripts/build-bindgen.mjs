// Regenerate the browser and CLI bindings with Rust's wasm32-wasip2 target.
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const cwd = fileURLToPath(new URL('../crates/bindgen/', import.meta.url));
const target = 'wasm32-wasip2';
const obj = resolve(cwd, '../../src/obj');

// Sync the WIT from the checkout Cargo resolved for the Rust types. Keep
// wit/deps in the repository so cargo build also works on a clean checkout.
const { packages } = JSON.parse(execFileSync('cargo', [
  'metadata', '--locked', '--format-version', '1', '--filter-platform', target,
], { cwd, encoding: 'utf8' }));
const trace = packages.find(pkg => pkg.name === 'trace');
const deps = resolve(cwd, 'wit/deps');
mkdirSync(deps, { recursive: true });
for (const file of ['util.wit', 'recorder.wit']) {
  const source = resolve(dirname(trace.manifest_path), '../../assets', file);
  const dest = resolve(deps, file);
  if (!existsSync(dest) || !readFileSync(dest).equals(readFileSync(source))) copyFileSync(source, dest);
}

execFileSync('cargo', ['build', '--locked', '--release', '--lib', '--target', target], { cwd, stdio: 'inherit' });
execFileSync('jco', [
  'transpile', `target/${target}/release/bindgen.wasm`, '--instantiation', 'async', '--out-dir', obj,
], { cwd, stdio: 'inherit' });

// Clean up whitespace emitted by jco in doc comments and declarations.
for (const name of readdirSync(obj, { recursive: true })) {
  if (!name.endsWith('.d.ts')) continue;
  const file = resolve(obj, name);
  const raw = readFileSync(file, 'utf8');
  const clean = raw.replace(/[ \t]+$/gm, '').trimEnd() + '\n';
  if (raw !== clean) writeFileSync(file, clean);
}
