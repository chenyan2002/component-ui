import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { loadGuest } from './guests';

// Resolve the fixtures from the pinned checkout before test timers start.
const metadata = JSON.parse(execFileSync('cargo', [
  'metadata', '--manifest-path', 'crates/bindgen/Cargo.toml', '--format-version', '1',
  '--locked', '--filter-platform', 'wasm32-wasip2',
], { encoding: 'utf8' }));
const trace = metadata.packages.find((pkg: { name: string }) => pkg.name === 'trace');
const samples = new URL('samples/', pathToFileURL(trace.manifest_path));
const fixtures = new URL('../../../tests/fixtures/', samples);

export const sampleNames = readdirSync(samples).filter(name => name.endsWith('.trace'));
export const sample = (name: string) => readFileSync(new URL(name, samples), 'utf8');
export const proxyFixture = (path: string) => readFileSync(new URL(path, fixtures), 'utf8');
export const proxyGuest = (name: string) => loadGuest(new URL(name + '/guest.wat', fixtures));
