import { observations } from '../recording';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Locator } from '@playwright/test';
import type { ConsolePanel } from '../../src/console';
import {
  answerImport, applyImports, arg, call, callEntries, callEntry, choices, choose, download, expectCall, funcCard, importPrompt, loadExample,
  openHostResources, openImports, picker, resource, row, setDefaults, streamEntries, strictReplay, uploadFixture,
} from './helpers';

const PUBLIC_DIR = path.join(import.meta.dirname, '..', '..', 'public');

async function expectTimelineHeight(view: Locator) {
  // The sticky axis and up to three lanes, including overlapping spans.
  const height = await view.locator('.activity-row').evaluateAll(rows =>
    rows.slice(0, 4).reduce((sum, row) => sum + row.getBoundingClientRect().height, 0));
  await expect.poll(() => view.evaluate(el => el.clientHeight)).toBe(height);
}

test('shows the welcome screen before a component is loaded', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'Explore a WebAssembly component' })).toBeVisible();
  await expect(page.locator('#workspace')).toHaveCount(0);
});

test.describe('dark mode', () => {
  test.use({ colorScheme: 'dark' });

  test('follows the system color scheme', async ({ page }) => {
    await page.goto('./');
    await expect(page.locator('html')).toHaveClass(/\bwa-dark\b/);
  });
});

test('a browser without JSPI gets a message instead of the app', async ({ page }) => {
  await page.addInitScript(() => {
    delete (WebAssembly as any).Suspending;
  });
  await page.goto('./');
  await expect(page.locator('#unsupported')).toContainText("This browser isn't supported");
  await expect(page.locator('#preselectedWasmFile')).toHaveCount(0);
});

test('calculator: imports are answered in the console, or implemented in JavaScript', async ({ page }) => {
  // It instantiates right away, with no imports in JavaScript yet.
  await loadExample(page, 'calculator.wasm');
  const implemented = page.locator('#editImportsButton wa-badge.implemented');
  await expect(page.locator('#importsDialog')).not.toHaveAttribute('open');
  await expect(implemented).toHaveCount(0);
  const add = async () => {
    const card = funcCard(page, 'eval-expression');
    await choose(picker(arg(card, 0)), 'add');
    await arg(card, 1).locator('input').fill('2');
    await arg(card, 2).locator('input').fill('3');
    await call(card);
  };
  await add();
  await answerImport(page, 'docs:adder/add@0.1.0.add(2, 3)', (prompt) => prompt.locator('input').fill('5'));
  await expectCall(page, 'docs:calculator/calculate@0.1.0.eval-expression(add, 2, 3)', 'ok', '5');

  // The dialog shows example code, which takes effect once applied.
  const dialog = await openImports(page);
  const stub = dialog.locator('wa-textarea[label="docs:adder/add"]');
  await expect(stub).toHaveJSProperty('value', 'export function add(a, b) { return a + b }');
  await expect(dialog.locator('.imports-pending')).toHaveText('Not applied yet');
  await dialog.locator('#applyImportsButton').click();
  await expect(dialog).not.toHaveAttribute('open');
  await expect(implemented).toHaveText('1');
  await expect(dialog.locator('.imports-pending')).toHaveCount(0);
  await add();
  // The JavaScript answers the import, which the console shows as its answer, as Save records it.
  const js = callEntries(page).last().locator('.log-import');
  await expect(js.locator('.log-call > code')).toHaveText('#task-1: #subtask-1 = docs:adder/add@0.1.0.add(2, 3)');
  await expect(js.locator('.log-import-output code')).toHaveText('#task-1: #subtask-1 -> 5');
  await expect(js.locator('.log-default')).toHaveText('// javascript');
  await expectCall(page, 'docs:calculator/calculate@0.1.0.eval-expression(add, 2, 3)', 'ok', '5');
  // Nothing involves resources, so the resource table stays collapsed.
  await expect(page.locator('.resource-pane')).toBeHidden();
});

test('calculator: imports that fail to apply keep the dialog open, with the error', async ({ page }) => {
  await loadExample(page, 'calculator.wasm');
  const dialog = await openImports(page);
  const stub = dialog.locator('wa-textarea[label="docs:adder/add"] textarea');
  await stub.fill('export function add(a, b) {');
  await dialog.locator('#applyImportsButton').click();
  await expect(dialog.locator('wa-callout[variant="danger"]')).toContainText('Instantiation failed');
  await expect(dialog).toHaveAttribute('open');
  // Fixing the code and applying again closes it.
  await stub.fill('export function add(a, b) { return a + b }');
  await dialog.locator('#applyImportsButton').click();
  await expect(dialog).not.toHaveAttribute('open');
  await expect(funcCard(page, 'eval-expression')).toBeVisible();
});

test('a stale instantiation failure leaves the newer instance ready', async ({ page }) => {
  await loadExample(page, 'calculator.wasm');
  await page.evaluate(async () => {
    const app = document.querySelector('component-app') as unknown as {
      session: unknown;
      instantiate(session: unknown, code: Record<string, string>): Promise<void>;
    };
    const gate = new EventTarget();
    Object.assign(window, { instantiationTestGate: gate });
    const started = new Promise<void>((resolve) => gate.addEventListener('started', () => resolve(), { once: true }));
    const stale = app.instantiate(app.session, {
      'docs:adder/add': `
        const gate = window.instantiationTestGate;
        await new Promise((_, reject) => {
          gate.addEventListener('fail', () => reject(new Error('stale failure')), { once: true });
          gate.dispatchEvent(new Event('started'));
        });
      `,
    });
    await started;
    await app.instantiate(app.session, {});
    gate.dispatchEvent(new Event('fail'));
    await stale;
  });
  await expect(funcCard(page, 'eval-expression')).toBeVisible();
  await expect(page.getByText('Instantiation failed', { exact: true })).toHaveCount(0);
});

test('kv-store: instantiates with its Fastly imports answered in the console', async ({ page }) => {
  await uploadFixture(page, 'kv-store.wasm');
  await expect(page.locator('#editImportsButton')).toHaveAttribute('title', /^Implement the 21 imported interfaces /);
  // The exports start in view, with the host resources they use.
  await expect(page.locator('wa-details.interface').first()).toBeInViewport();
  await expect(page.locator('wa-details.resource', { hasText: 'request' })).not.toHaveAttribute('open');
  await expect(page.locator('.section-summary code', { hasText: 'fastly:compute/http-incoming@0.1.0' })).toBeVisible();
  // `body` is `pollable` renamed by a `use` in http-body, then used again by http-incoming.
  await expect(arg(funcCard(page, 'handle'), 1).locator('.field-type')).toHaveText('pollable');
  // Every card renders its signature; a type that failed to resolve leaves one blank.
  const cards = page.locator('func-card');
  await expect(cards.locator('.sig-name')).toHaveCount(await cards.count());
});

test('record-imports: instantiates with the Fastly interfaces it wraps', async ({ page }) => {
  await uploadFixture(page, 'record_imports.wasm');
  await expect(page.locator('#editImportsButton')).toHaveAttribute('title', /^Implement the 7 imported interfaces /);
  await expect(page.locator('.section-summary code', { hasText: 'wrapped-fastly:compute/http-req@0.1.0' })).toBeVisible();
  // Every card renders its signature; a type that failed to resolve leaves one blank.
  const cards = page.locator('func-card');
  await expect(cards.locator('.sig-name')).toHaveCount(await cards.count());
});

test('kv-store: host resources created in the UI are passed to handle', async ({ page }) => {
  await uploadFixture(page, 'kv-store.wasm');
  await setDefaults(page, 'none');
  await applyImports(page, {
    'fastly:compute/http-req': [
      'export class Request {',
      "  #method = 'GET';",
      '  static new() { return new Request() }',
      '  getMethod() { return this.#method }',
      '  setMethod(method) { this.#method = method }',
      '}',
    ].join('\n'),
    'fastly:compute/async-io': 'export class Pollable { static newReady() { return new Pollable() } }',
  });

  // `Request` and `Pollable` (as `body`) are imported, so their functions run on the stubs. They
  // show together, each named with the interface that defines it.
  // They show first, collapsed. Names too long to fit show in full on hover.
  const hostResources = await openHostResources(page);
  await expect(hostResources.locator('wa-details.resource .section-summary code'))
    .toHaveText(['fastly:compute/async-io/pollable@0.1.0', 'fastly:compute/http-req/request@0.1.0']);
  await expect(hostResources.locator('wa-details.resource .section-summary code').first())
    .toHaveAttribute('title', 'fastly:compute/async-io/pollable@0.1.0');
  const request = resource(page, 'fastly:compute/http-req/request@0.1.0');
  // The card says they are the host's, so each is tagged just as a resource.
  await expect(request.locator('.section-summary wa-tag')).toHaveText('resource');
  await request.locator('.section-summary').click();
  await call(funcCard(request, 'new'));
  // The stub's JavaScript answers the call, which the console marks.
  await expectCall(page, 'fastly:compute/http-req/request@0.1.0.new()', 'ok', 'ok(#request-1)// javascript');
  await expect(row(page, 'request-1').locator('.instance-holders')).toHaveText('held by you');
  const pollable = resource(page, 'fastly:compute/async-io/pollable@0.1.0');
  await pollable.locator('.section-summary').click();
  await call(funcCard(pollable, 'new-ready'));
  await expectCall(page, 'fastly:compute/async-io/pollable@0.1.0.new-ready()', 'ok', '#pollable-1// javascript');

  const setMethod = funcCard(request, 'set-method');
  await choose(picker(arg(setMethod, 0)), 'request-1');
  await arg(setMethod, 1).locator('input').fill('POST');
  await call(setMethod);
  const getMethod = funcCard(request, 'get-method');
  await choose(picker(arg(getMethod, 0)), 'request-1');
  await arg(getMethod, 1).locator('input').fill('10');
  await call(getMethod);
  // A `u64` is a `bigint`, shown as a number.
  await expectCall(page, 'fastly:compute/http-req/request@0.1.0.get-method(#borrow-request-1, 10)', 'ok', 'ok("POST")// javascript');

  // The guest accepts them; imports the stubs leave out are mocked.
  const handle = funcCard(page, 'handle');
  await choose(picker(arg(handle, 0)), 'request-1');
  await choose(picker(arg(handle, 1)), 'pollable-1');
  await call(handle);
  await answerImport(page, 'fastly:private/privileged-kv-store-service.get()', async (prompt) => {
    await choose(picker(prompt), 'ok');
    await choose(picker(prompt, 1), { label: 'New mock service' });
  });
  await expect(row(page, 'service-1').locator('.instance-type')).toHaveText('service · mock');
  // The guest goes on to the next import; failing it fails the call.
  await expect(importPrompt(page)).toBeVisible();
  await importPrompt(page).locator('wa-button', { hasText: 'Trap' }).click();
  await expectCall(page, 'fastly:compute/http-incoming@0.1.0.handle(#request-1, #pollable-1)', 'error', /^Trapped at /);
});

test('kv-store: a host resource function the UI calls prompts in the call entry, not again under it', async ({ page }) => {
  await uploadFixture(page, 'kv-store.wasm');
  await setDefaults(page, 'none');
  await openHostResources(page);
  const pollable = resource(page, 'fastly:compute/async-io/pollable@0.1.0');
  await pollable.locator('.section-summary').click();
  // Without a stub for `Pollable`, `new-ready` is mocked.
  await call(funcCard(pollable, 'new-ready'));
  const entry = callEntry(page, 'fastly:compute/async-io/pollable@0.1.0.new-ready()');
  await expect(entry.locator('.import-prompt')).toBeVisible();
  await expect(entry.locator('.log-call')).toHaveCount(1);
  await entry.locator('.import-prompt wa-button', { hasText: 'Return' }).click();
  await expectCall(page, 'fastly:compute/async-io/pollable@0.1.0.new-ready()', 'ok', '#pollable-1');
  await expect(entry.locator('.log-import')).toHaveCount(0);
});

test('calculator: rejects invalid numbers without calling', async ({ page }) => {
  await loadExample(page, 'calculator.wasm');
  const card = funcCard(page, 'eval-expression');
  await choose(picker(arg(card, 0)), 'add');
  await arg(card, 1).locator('input').fill('1.5');
  await arg(card, 2).locator('input').fill('4294967296');
  await call(card);
  await expect(card.locator('.field-error')).toHaveText([
    'Expected an integer, got "1.5"',
    'Out of range for u32: [0, 4294967295]',
  ]);
  await expect(callEntries(page)).toHaveCount(0);

  await arg(card, 1).locator('input').fill('40');
  await arg(card, 2).locator('input').fill('2');
  await call(card);
  await answerImport(page, 'docs:adder/add@0.1.0.add(40, 2)', (prompt) => prompt.locator('input').fill('42'));
  await expectCall(page, 'docs:calculator/calculate@0.1.0.eval-expression(add, 40, 2)', 'ok', '42');
});

test('calculator: Random fills empty fields and keeps typed ones', async ({ page }) => {
  await loadExample(page, 'calculator.wasm');
  const card = funcCard(page, 'eval-expression');
  await arg(card, 1).locator('input').fill('5');
  for (let i = 0; i < 2; i++) {
    await call(card, 'Random');
    await answerImport(page, (await page.locator('.log-import').last().locator('.log-call code').first().textContent())!,
      (prompt) => prompt.locator('wa-button', { hasText: 'Random' }).click());
  }
  await expect(callEntries(page)).toHaveCount(2);
  await expect(callEntries(page).locator(':scope > .log-call code'))
    .toHaveText([/^#task-\d+: docs:calculator\/calculate@0\.1\.0\.eval-expression\(add, 5, \d+\)$/, /^#task-\d+: docs:calculator\/calculate@0\.1\.0\.eval-expression\(add, 5, \d+\)$/]);
  // The generated values are shown in the form, marked as generated.
  await expect(arg(card, 2).locator('wa-number-input')).toHaveClass(/\bauto\b/);
  await expect(arg(card, 2).locator('input')).not.toHaveValue('');
});

test.describe('variants', () => {
  test.beforeEach(async ({ page }) => {
    await loadExample(page, 'variants.wasm');
  });

  test('Timeline grows with the first three lanes and scrolls to the fourth', async ({ page }) => {
    const view = page.locator('.activity-scroll');
    const lanes = view.locator('.activity-row:not(.activity-axis)');
    for (let n = 1; n <= 4; n++) {
      await call(funcCard(page, 'invert-bool'));
      await expect(lanes).toHaveCount(n);
      await expectTimelineHeight(view);
      await expect(lanes.last().locator('.lane-mark.chosen')).toBeInViewport();
    }
    await expect.poll(() => view.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
  });

  test('manual Timeline height survives new lanes and tab switches', async ({ page }) => {
    const card = funcCard(page, 'invert-bool');
    await call(card);
    const view = page.locator('.activity-scroll');
    await expect(view).toBeVisible();
    await expectTimelineHeight(view);
    const height = () => view.evaluate(el => el.clientHeight);
    const initial = await height();
    await page.locator('.console-split').getByRole('separator').press('Shift+ArrowUp');
    await expect.poll(height).toBeGreaterThan(initial);
    const resized = await height();
    await call(card);
    await expect(view.locator('.lane-mark')).toHaveCount(4);
    await page.locator('#tab-JSONL').click();
    await page.locator('#tab-Console').click();
    await expect.poll(height).toBe(resized);
  });

  test('requires selecting a case', async ({ page }) => {
    const card = funcCard(page, 'roundtrip-enum');
    await call(card);
    await expect(card.locator('.field-error')).toHaveText('Select a case');
    await expect(callEntries(page)).toHaveCount(0);

    await choose(picker(arg(card, 0)), 'b');
    await call(card);
    await expectCall(page, 'test:variants/test.roundtrip-enum(b)', 'ok', 'b');
  });

  test('Random builds valid nested values', async ({ page }) => {
    const funcs = ['invert-bool', 'roundtrip-option', 'variant-casts', 'variant-zeros', 'variant-typedefs'];
    for (const name of funcs) {
      await call(funcCard(page, name), 'Random');
    }
    await expect(callEntries(page)).toHaveCount(funcs.length);
    for (const entry of await callEntries(page).all()) {
      await expect(entry).toHaveClass(/\bok\b/);
    }
  });

  test('an unimplemented import prompts for its result only when called', async ({ page }) => {
    await call(funcCard(page, 'test-imports'));
    const entry = callEntry(page, 'test-imports()');
    await expect(entry.locator('.log-meta')).toHaveText('waiting for an import');
    await expect(entry.locator('.log-import').last().locator('.log-call code').first()).toHaveText(/^#task-\d+: #subtask-\d+ = test:variants\/test\.[\w-]+\(/);
    await importPrompt(page).locator('wa-button', { hasText: 'Trap' }).click();
    await expectCall(page, 'test-imports()', 'error', /^Trapped at test:variants\/test\.[\w-]+\(/);
  });

  test('a trap shows the stderr output and disables the instance', async ({ page }) => {
    // The test component asserts on its arguments; these values trap.
    const card = funcCard(page, 'variant-enums');
    await choose(picker(arg(card, 1)), 'ok');
    await choose(picker(arg(card, 2)), 'a');
    await call(card);
    await expectCall(page, 'test:variants/test.variant-enums(false, ok, a)', 'error', /^wasm trap/);
    await expect(streamEntries(page, 'stderr').last()).toContainText('Assertion failed');
    // The guest's frames, without those of its runtime, e.g. `abort`.
    const frames = callEntry(page, 'test:variants/test.variant-enums(false, ok, a)').locator('.log-frames');
    await expect(frames).toContainText('at exports_test_variants_test_variant_enums');
    await expect(frames).not.toContainText('abort');

    await call(funcCard(page, 'invert-bool'));
    await expectCall(page, 'test:variants/test.invert-bool(false)', 'error', /cannot enter component instance/);
  });
});

test('wasi-http: renders the handler and its resources', async ({ page }) => {
  await loadExample(page, 'wasi-http.wasm');
  const methodTag = page.locator('.func-header wa-tag', { hasText: 'method' });
  await expect(page.locator('func-card').filter({ hasNot: methodTag })).toHaveCount(2);
  await expect(funcCard(page, 'handle')).toBeVisible();
  // Methods take the instance as `self`: a live one, or a new mock of the host resource.
  await expect(choices(picker(arg(funcCard(page, 'path-with-query'), 0)))).toHaveText(['New mock incoming-request']);
  // Host resources are collapsed until opened.
  const hostResources = await openHostResources(page);
  await expect(hostResources.locator('.section-summary code', { hasText: 'wasi:http/types/response-outparam@0.2.3' })).toBeVisible();
});

test('loading: upload, switching components and rejecting other files', async ({ page }) => {
  await page.goto('./');
  await page.locator('#wasmFileInput').setInputFiles(path.join(PUBLIC_DIR, 'printer.wasm'));
  await expect(page.locator('#componentName')).toHaveText('printer.wasm');
  await call(funcCard(page, 'greet'), 'Random');
  await expect(callEntries(page)).toHaveCount(1);

  // Switching components replaces the workspace and clears the console.
  await page.locator('#preselectedWasmFile').selectOption('calculator.wasm');
  await expect(page.locator('#componentName')).toHaveText('Calculator');
  await expect(page.locator('#editImportsButton')).toBeVisible();
  await expect(callEntries(page)).toHaveCount(0);

  await page.locator('#wasmFileInput').setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hi') });
  await expectCall(page, 'load notes.txt', 'error', 'notes.txt is not a .wasm file.');
  await expect(callEntry(page, 'load notes.txt')).toHaveCount(1);
});

test('async callbacks show their signature and keep instrumentation private', async ({ page }) => {
  await uploadFixture(page, 'async/pick.wat');
  await expect(page.locator('body')).not.toContainText('proxy:abi/hooks');
  const card = funcCard(page, 'callback');
  await expect(card.locator('.signature')).toContainText('async callback');
  await arg(card, 0).locator('input').fill('1');
  await call(card);
  await expectCall(page, 'test:ready/api.callback(1)', 'ok', '21');
  const pairs = page.locator('.pair-row');
  await expect(pairs).toHaveCount(2);
  await expect(pairs.locator('.instance-holders')).toHaveText(Array(4).fill('dropped by guest'));
  await page.locator('resource-table wa-button', { hasText: 'Clear ended' }).click();
  await expect(page.locator('.resource-pane')).toBeHidden();
});

test('stream and future pairs show both holders without pulling data', async ({ page }) => {
  await loadExample(page, 'wasi_http_p3.wasm');
  await applyImports(page, {
    'wasi:http/types@0.3.2': `
      export class Fields { static fromList() { return new Fields(); } }
      export class Response {
        static new() { return [new Response(), Promise.resolve({ tag: 'ok' })]; }
        setStatusCode() {}
      }`,
  });
  await call(funcCard(page, 'handle'));
  const request = 'wasi:http/types/request@0.3.2';
  await answerImport(page, request + '.get-method(#borrow-request-1)', prompt => choose(picker(prompt), 'get'));
  await answerImport(page, request + '.get-path-with-query(#borrow-request-1)');
  await expectCall(page, 'wasi:http/handler@0.3.2.handle(#request-1)', 'ok', 'ok(#response-1)');
  const pairs = page.locator('.pair-row');
  await expect(pairs).toHaveCount(3);
  for (const label of ['#stream-1', '#future-1']) {
    const pair = pairs.filter({ hasText: label });
    await expect(pair).toContainText('created by guest');
    await expect(pair.locator('.instance-holders')).toHaveText(['held by guest', 'held by host']);
  }
  const ends = pairs.first().locator('wa-tag');
  await expect(pairs.locator('.host-toggle')).toHaveCount(0);
  await expect(pairs.first().locator('.pair-history li')).toHaveText([
    'Pair created by guest', 'Reader passed to host', 'Guest write blocked',
  ]);
  await expect(ends).toHaveText(['blocked', 'idle']);
  await expect(ends.first()).toHaveAttribute('title', 'Waiting for a read');
  await expect(ends.last()).toHaveAttribute('title', 'No read is in progress');
  const history = pairs.last().locator('.pair-history');
  const drops = ['Guest dropped reader', 'Host dropped writer'];
  await expect(history.locator('li')).toHaveText(drops);
  await history.getByRole('button', { name: '2 earlier events' }).click();
  await expect(history.locator('li')).toHaveText(['Pair created by host', 'Reader passed to guest', ...drops]);
  await expect(history.locator('li').last()).toBeInViewport();
  await history.getByRole('button', { name: 'Show less' }).click();
  await expect(history.locator('li')).toHaveText(drops);
  await expect(pairs.last().locator('.instance-holders')).toHaveText(['dropped by host', 'dropped by guest']);
  const pane = page.locator('trace-pane');
  await expect(pane.locator('.lane-span.write.open')).toHaveText(['Write blocked', 'Write blocked']);
  await expect(pane.locator('.lane-tick.chosen')).toContainText('Wait');
  const workspaceHeight = await page.locator('#workspace').evaluate(el => el.clientHeight);
  expect(await page.locator('.workspace-top').evaluate(el => el.clientHeight))
    .toBeCloseTo(workspaceHeight * 0.5, -1);
  await expectTimelineHeight(pane.locator('.activity-scroll'));
  await expect(pane.locator('.activity-tools')).toContainText('4 lanes');
  await page.getByRole('button', { name: '1 waitable set' }).click();
  const sets = page.getByRole('table', { name: 'Waitable sets' });
  await expect(sets.locator('.set-toggle')).toBeInViewport();
  await expect(sets).toContainText('Waiting');
  await expect(sets).toContainText('#stream-1 write');
  await expect(sets).toContainText('#future-1 write');
  await sets.locator('.set-toggle').click();
  await expect(page.locator('.lane-label.set-member')).toHaveCount(2);
  const view = pane.locator('.activity-scroll');
  await pane.getByRole('button', { name: 'Zoom in' }).click();
  await expect.poll(() => view.evaluate(el => el.scrollLeft)).toBeGreaterThan(0);
  await view.evaluate(el => el.scrollLeft = 0);
  await expect(pane.getByRole('button', { name: 'Follow' })).toHaveAttribute('aria-pressed', 'false');
  await page.locator('resource-table wa-button', { hasText: 'Clear ended' }).click();
  await expect(pairs).toHaveCount(2);
});

test('two async imports can be pending before the guest resumes', async ({ page }) => {
  await uploadFixture(page, 'async/race.wat');
  await applyImports(page, { 'test:p3/host': readFileSync('tests/fixtures/async/host.js', 'utf8') });
  const card = funcCard(page, 'race');
  await arg(card, 0).locator('input').fill('101');
  await call(card);
  await expectCall(page, 'test:p3/api.race(101)', 'ok', '10201010');
  await expect(page.locator('.log-import-output')).toHaveCount(2);
  const [, text] = await download(page, 'trace-export');
  const events = observations(text);
  expect(events[6].WaitableSetPoll).toBeNull();
  expect(events[7]).toMatchObject({ WaitableSetWaitStart: null, set: '#set-1' });
  expect(events[8].WaitableSetWaitRet.source).toBe('#subtask-2');
  expect(events[10]).toMatchObject({ WaitableSetWaitStart: null, set: '#set-1' });
  expect(events[11].WaitableSetWaitRet.source).toBe('#subtask-1');
  await expect(page.locator('.console-log .log-observation code')).toContainText([
    'waitable-set.poll -> none', 'waitable-set.wait -> #subtask-2', 'waitable-set.wait -> #subtask-1',
  ]);
  expect(events.at(-1).ExportRet.ret).toBe('10201010');
  expect(text.match(/"called_at":/g)).toHaveLength(2);
  const pane = page.locator('trace-pane');
  await pane.getByRole('button', { name: 'Timing' }).click();
  const calls = pane.locator('.lane-span.call');
  await expect(calls).toHaveCount(2);
  await expect(pane.locator('.lane-span.wait:not(.open)')).toHaveCount(2);
  await expectTimelineHeight(pane.locator('.activity-scroll'));
  const offsets = await calls.evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().top));
  expect(offsets[0]).not.toBe(offsets[1]);
  await pane.locator('.lane-mark[data-line="3"]').click();
  await expect(pane.locator('.activity-detail button')).toHaveCount(0);
  await pane.locator('.lane-mark[data-line="12"]').click();
  await expect(pane.locator('.activity-detail')).toContainText('Ready · #subtask-1');
  await expect(pane.locator('.activity-detail')).toContainText('Return to observation');
  await expect(pane.locator('.set-summary')).toContainText('1 member · delivered #subtask-1');
  await expect(pane.locator('.lane-mark[data-line="3"]')).toHaveClass(/delivered/);
  await pane.locator('.lane-mark[data-line="7"]').click();
  await expect(pane.locator('.set-summary')).toContainText('2 members · miss');
  await expect(pane.locator('.lane-mark.delivered')).toHaveCount(0);
});

test('host writes a stream and future while an export waits', async ({ page }) => {
  await uploadFixture(page, 'async/copies.wat');
  await page.locator('.activity-toggle').click();
  const take = funcCard(page, 'take');
  await expect(picker(take)).toHaveJSProperty('value', '+mock');
  await call(take);
  const stream = page.locator('.pair-row[data-id="#stream-1"]');
  const future = page.locator('.pair-row[data-id="#future-1"]');
  const streamForm = page.locator('.host-actions[data-id="#stream-1"]');
  const futureForm = page.locator('.host-actions[data-id="#future-1"]');
  const sets = page.getByRole('table', { name: 'Waitable sets' });
  await expect(sets).toContainText('#future-1 read');
  await expect(sets).toContainText('Waiting');
  await sets.locator('.set-toggle').click();
  await expect(sets).toContainText('No event');
  await sets.locator('.set-members button').click();
  await expect(future).toBeFocused();
  await stream.locator('.host-toggle').click();
  await streamForm.locator('textarea').fill('abc');
  await streamForm.locator('wa-button', { hasText: 'Write' }).click();
  await expect(stream).toContainText('Host write blocked');
  const consoleLog = page.locator('.console-log');
  await expect(consoleLog).toContainText('future.read #future-1');
  await expect(consoleLog).toContainText('host #stream-1: write b"abc"');
  await future.locator('.host-toggle').click();
  await futureForm.locator('wa-button', { hasText: 'Write' }).click();
  await expect(futureForm.locator('.field-error')).toContainText('Expected an integer');
  await futureForm.locator('input').fill('1');
  await futureForm.locator('wa-button', { hasText: 'Write' }).click();
  await expectCall(page, 'test:mock/api.take(#stream-1, #future-1)', 'ok', '97');
  await expect(sets).toHaveCount(0);
  await expect(streamForm).toContainText('Wrote 1 of 3 items');
  await stream.locator('.pair-history button').click();
  await expect(stream.locator('.pair-history code')).toHaveText('b"a"');
  await streamForm.locator('textarea').fill('bc');
  await streamForm.locator('wa-button', { hasText: 'Write' }).click();
  await expect(consoleLog).toContainText('host #stream-1: done 0, dropped');
  await expect(streamForm.locator('wa-button', { hasText: 'Write' })).toHaveCount(0);
  await streamForm.locator('wa-button', { hasText: 'Drop' }).click();
  await futureForm.locator('wa-button', { hasText: 'Drop' }).click();
  await expect(page.locator('.pair-row.dead')).toHaveCount(2);
  await expect(consoleLog).toContainText('host #future-1: write [1]');
  await expect(consoleLog).toContainText('stream.read #stream-1');
  await expect(consoleLog).toContainText('host #stream-1: done 1');
  await expect(consoleLog).toContainText('host #future-1: drop');
  await consoleLog.locator('[data-event="HostWrite"]').first().click();
  await expect(page.locator('trace-activity')).toBeHidden();
  await page.getByRole('tab', { name: 'JSONL' }).click();
  const recording = await page.locator('.json-editor').inputValue();
  const selected = Number(await page.locator('.json-numbers .chosen').textContent());
  expect(recording.split('\n')[selected - 1]).toContain('"HostWrite"');
  expect(recording).not.toMatch(/"(at|overhead|called_at|returned_at)":/);
});

test('cancel blocked host operations in Resources and replay the cancellations', async ({ page }) => {
  await uploadFixture(page, 'async/copies.wat');
  await strictReplay(page);
  for (const kind of ['stream', 'future']) {
    const label = '#' + kind + '-1';
    await call(funcCard(page, 'pass-' + kind));
    await expectCall(page, `test:mock/api.pass-${kind}(${label})`, 'ok', label);
    const pair = page.locator(`.pair-row[data-id="${label}"]`);
    const form = page.locator(`.host-actions[data-id="${label}"]`);
    await pair.locator('.host-toggle', { hasText: 'Read' }).click();
    const read = form.and(page.locator('[data-end="readable"]'));
    await read.locator('wa-button', { hasText: kind === 'stream' ? 'Drain' : 'Read' }).click();
    await read.locator('wa-button', { hasText: 'Cancel' }).click();
    await expect(pair).toContainText('Host read (cancelled)');
    await expect(read.locator('wa-button', { hasText: 'Read' })).toHaveJSProperty('disabled', false);
    await pair.locator('.host-toggle', { hasText: 'Write' }).click();
    const write = form.and(page.locator('[data-end="writable"]'));
    await write.locator(kind === 'stream' ? 'textarea' : 'input').fill('7');
    await write.locator('wa-button', { hasText: 'Write' }).click();
    await write.locator('wa-button', { hasText: 'Cancel' }).click();
    await expect(pair).toContainText('Host write (cancelled)');
    await expect(write.locator('.field-error')).toHaveCount(0);
    if (kind === 'stream') {
      await write.locator('wa-button', { hasText: 'Drop' }).click();
      await read.locator('wa-button', { hasText: 'Read' }).click();
      await expect(pair).toContainText('Host read (writer closed)');
      await read.locator('wa-button', { hasText: 'Drop' }).click();
    } else {
      // Retry the cancelled future write, then close its peer while blocked.
      await write.locator('input').fill('8');
      await write.locator('wa-button', { hasText: 'Write' }).click();
      await expect(write.locator('wa-button', { hasText: 'Cancel' })).toBeVisible();
      await read.locator('wa-button', { hasText: 'Drop' }).click();
      await write.locator('wa-button', { hasText: 'Drop' }).click();
    }
    await expect(pair).toHaveClass(/dead/);
  }
  const [, input] = await download(page, 'trace-export');
  expect(observations(input, false).filter(row => row.HostDone?.result === 'Cancelled')).toHaveLength(4);
  const retry = observations(input, false).filter(row => row.side.Host === '#future-1');
  expect(retry.slice(-4).map(({ side, ...event }) => event)).toEqual([
    { HostWrite: { items: '[8]' } }, { HostReadableDrop: null },
    { HostDone: { count: 0, items: null, result: 'Dropped' } }, { HostWritableDrop: null },
  ]);
  const drops = observations(input, false).flatMap(row => Object.keys(row).filter(k => k.endsWith('Drop')));
  expect(drops).toEqual(['HostWritableDrop', 'HostReadableDrop', 'HostReadableDrop', 'HostWritableDrop']);
  await page.locator('#tab-JSONL').click();
  await page.locator('.trace-run').click();
  await expect(page.locator('.trace-heading [role="status"]')).toHaveText('Replayed');
  expect((await download(page, 'trace-export'))[1]).toEqual(input);
});

test('a reader returned by a guest can be passed to another export', async ({ page }) => {
  await uploadFixture(page, 'async/copies.wat');
  const make = funcCard(page, 'make');
  await arg(make, 0).locator('input').fill('1');
  await call(make);
  await expectCall(page, 'test:mock/api.make(1)', 'ok', '#future-1');
  const take = funcCard(page, 'take');
  await choose(picker(take, 1), 'future-1');
  await call(take);
  const stream = page.locator('.pair-row[data-id="#stream-1"]');
  await stream.locator('.host-toggle').click();
  const controls = page.locator('.host-actions[data-id="#stream-1"]');
  await controls.locator('textarea').fill('x');
  await controls.locator('wa-button', { hasText: 'Write' }).click();
  await expectCall(page, 'test:mock/api.take(#stream-1, #future-1)', 'ok', '120');
  await expect(page.locator('.pair-row')).toHaveCount(2);
  await expect(page.locator('.pair-row.dead')).toContainText('#future-1');
});

test('mock HTTP response readers can be driven during an import prompt', async ({ page }) => {
  await loadExample(page, 'wasi_http_p3.wasm');
  await call(funcCard(page, 'handle'));
  const request = 'wasi:http/types/request@0.3.2';
  await answerImport(page, request + '.get-method(#borrow-request-1)', prompt => choose(picker(prompt), 'get'));
  await answerImport(page, request + '.get-path-with-query(#borrow-request-1)');
  await expect(picker(importPrompt(page), 1)).toHaveJSProperty('value', '+mock');
  const body = page.locator('.pair-row[data-id="#stream-1"]');
  await body.locator('.host-toggle').click();
  const bodyForm = page.locator('.host-actions[data-id="#stream-1"]');
  await bodyForm.locator('input').fill('0');
  const drain = bodyForm.locator('wa-button', { hasText: 'Drain' });
  await expect(drain).toHaveJSProperty('disabled', true);
  await bodyForm.locator('wa-button', { hasText: 'Wait for data' }).click();
  await expect(body).toContainText('Host read blocked');
  const trailers = page.locator('.pair-row[data-id="#future-1"]');
  await trailers.locator('.host-toggle').click();
  const trailerForm = page.locator('.host-actions[data-id="#future-1"]');
  await trailerForm.locator('wa-button', { hasText: 'Read' }).click();
  await trailers.locator('.pair-history button').click();
  await expect(trailers.locator('.pair-history code')).toContainText('ok');
  await expect(importPrompt(page)).toBeVisible();
  await importPrompt(page).locator('wa-button', { hasText: 'Return' }).click();
  await expectCall(page, 'wasi:http/handler@0.3.2.handle(#request-1)', 'ok', 'ok(#response-1)');
  await expect(body).toContainText('Host checked readiness (data available)');
  await bodyForm.locator('input').fill('1024');
  await drain.click();
  const returned = page.locator('.activity-row').filter({ has: page.getByText('#future-2', { exact: true }) });
  const marks = returned.locator('.lane-mark');
  await expect(marks).toHaveText(['↔', '◇']);
  await expect(marks.nth(1)).toHaveAttribute('title', /drop reader #future-2/);
  await expect(marks.first()).toHaveAttribute('title', /\(#response-1, #future-2\)/);
  await body.locator('.pair-history button').click();
  await expect(body.locator('.pair-history code')).toContainText('routes: GET /');
  await expect(bodyForm.locator('.host-value')).toContainText('routes: GET /');
  const pinned = page.locator('.console-log [aria-current="true"]');
  await page.locator('.lane-mark[data-line="1"]').click();
  await expect(pinned).toContainText('wasi:http/handler');
  await expect(pinned).toBeInViewport();
  await bodyForm.locator('wa-button', { hasText: 'Drop' }).click();
  await trailerForm.locator('wa-button', { hasText: 'Drop' }).click();
  await page.locator('.pair-row[data-id="#future-2"] .host-toggle').click();
  await page.locator('.host-actions[data-id="#future-2"] wa-button', { hasText: 'Drop' }).click();
  await expect(page.locator('.pair-row.dead')).toHaveCount(3);
  const consoleLog = page.locator('.console-log');
  await expect(consoleLog).toContainText('host #future-2: drop');
  await expect(marks).toHaveText(['↔', '◇', '◆']);
  await expect(pinned).toBeInViewport();
  await marks.first().click();
  await expect(pinned).toContainText('(#response-1, #future-2)');
  await expect(page.locator('.activity-tools')).not.toContainText('(#response-1, #future-2)');
  await expect(pinned).toBeInViewport();
  await expect(consoleLog).toContainText('stream.write #stream-1');
  await expect(consoleLog).toContainText('future.write #future-1');
  await expect(consoleLog).toContainText('host #stream-1: read 1024');
  await expect(consoleLog).toContainText('host #future-1: read 1');
  const [, jsonl] = await download(page, 'trace-export');
  const events = observations(jsonl, false);
  expect(jsonl).not.toMatch(/"(at|overhead|called_at|returned_at)":/);
  await expect(consoleLog.locator('.log-line')).toHaveText(events.map((_, i) => String(i + 1)));
  await expect(consoleLog.locator('[data-event]')).toHaveCount(events.length);
  const displayed = await page.locator('console-panel').evaluate((panel: ConsolePanel) => panel.points.map(point => point.display));
  await expect(consoleLog.locator('[data-event] > code')).toHaveText(displayed);
});

test('concurrent import results accept mock pairs and typed resource payloads', async ({ page }) => {
  await uploadFixture(page, 'async/inputs.wat');
  const card = funcCard(page, 'inputs');
  await arg(card, 0).locator('input').fill('1');
  await call(card);
  await expect(importPrompt(page)).toHaveCount(2);
  const sets = page.getByRole('table', { name: 'Waitable sets' });
  await expect(sets).toContainText('Waiting');
  await sets.locator('.set-toggle').click();
  const members = sets.locator('.set-members button');
  await expect(members).toHaveText(['#subtask-2', '#subtask-1']);
  await expect(page.locator('.lane-span.wait.open')).toContainText('Waiting on #set-1');
  await expect(page.locator('.lane-mark.set-member')).toHaveCount(2);
  await members.first().click();
  await expect(page.locator('.log-import[data-subtask="#subtask-2"]')).toBeFocused();
  for (const n of [1, 2]) {
    const prompt = importPrompt(page).first();
    await expect(picker(prompt, 0)).toHaveJSProperty('value', '+mock');
    await expect(picker(prompt, 1)).toHaveJSProperty('value', '+mock');
    await prompt.locator('wa-button', { hasText: 'Return' }).click();
    await expect(importPrompt(page)).toHaveCount(2 - n);
    if (n === 1) await expect(members).toHaveText(['#subtask-2']);
  }
  await expect(members).toHaveText(['#stream-1 read']);
  await expect(page.locator('.lane-label.set-member')).toHaveText('#stream-1');
  await expect(page.locator('.lane-label.set-member')).toBeInViewport();
  await page.getByRole('button', { name: '1 waitable set' }).click();
  await expect(sets.locator('.set-toggle')).toBeInViewport();
  await sets.locator('.set-toggle').click();
  await expect(page.locator('.set-member')).toHaveCount(0);
  for (const n of [1, 2]) {
    for (const kind of ['stream', 'future']) {
      const label = '#' + kind + '-' + n;
      const pair = page.locator(`.pair-row[data-id="${label}"]`);
      const form = page.locator(`.host-actions[data-id="${label}"]`);
      await pair.locator('.host-toggle').click();
      if (kind === 'stream') {
        await form.locator('.add-item').click();
        await expect(picker(form)).toHaveJSProperty('value', '+mock');
      }
      await form.locator('wa-number-input input').fill(String(2 * n - Number(kind === 'stream')));
      await form.locator('wa-button', { hasText: 'Write' }).click();
      await expect(form.locator('.host-value')).toContainText(kind === 'stream' ? '#item-' + n : String(2 * n));
      await form.locator('wa-button', { hasText: 'Drop' }).click();
    }
  }
  await expectCall(page, 'test:p3/api.inputs(1)', 'ok', '1234');
  await expect(sets).toHaveCount(0);
  await expect(page.locator('.pair-row.dead')).toHaveCount(4);
});
