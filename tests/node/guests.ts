import { readFile } from 'node:fs/promises';
import type { TestContext } from 'node:test';
import { parse } from '@bytecodealliance/jco';
import { CallLog } from '../../src/call-log';
import { Driver, type DriverOptions } from '../../src/driver';
import { loadComponent, type LoadedComponent } from '../../src/loader';
import { nodePlatform } from '../../src/platform-node';

// Share transpilation within a test file. Each run still gets a fresh
// component instance, call log, resource registry and ABI session.
const loaded = new Map<string, Promise<LoadedComponent>>();

export function loadGuest(path: string | URL) {
  const key = String(path);
  let component = loaded.get(key);
  if (!component) {
    component = readFile(path).then(async bytes =>
      loadComponent(nodePlatform, key.endsWith('.wat') ? await parse(bytes.toString()) : bytes));
    loaded.set(key, component);
  }
  return component;
}

export async function startDriver(t: TestContext, component: LoadedComponent, options: Partial<DriverOptions> = {}) {
  const driver = await Driver.create(nodePlatform, component, new CallLog(), {
    answers: { answer: () => undefined }, ...options,
  });
  t.after(() => driver.abi.dispose());
  return driver;
}
