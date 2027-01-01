import { readFileSync } from 'node:fs';
import { expect, Locator, Page } from '@playwright/test';

// The host resource `y` of resource.wasm, implemented in JavaScript, as the CLI tests use it.
export const Y = readFileSync('tests/fixtures/y.js', 'utf8');

// Matches `text` exactly, except that any run of whitespace matches any other, as rendered.
function exactly(text: string, prefix = ''): RegExp {
  const escaped = text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`^${prefix}${escaped.replace(/\s+/g, '\\s+')}$`);
}

function pageOf(scope: Page | Locator): Page {
  return 'page' in scope && typeof scope.page === 'function' ? scope.page() : (scope as Page);
}

// Opens the app and loads a bundled example, which instantiates right away.
export async function loadExample(page: Page, file: string) {
  if (!page.url().includes('/component-ui/')) {
    await page.goto('./');
  }
  await page.locator('#preselectedWasmFile').selectOption(file);
  // Cards in resource sections start collapsed, so wait for any visible one.
  await expect(page.locator('func-card').filter({ visible: true }).first()).toBeVisible();
}

// Opens the app and uploads a test-only component from tests/fixtures/.
export async function uploadFixture(page: Page, file: string) {
  if (!page.url().includes('/component-ui/')) {
    await page.goto('./');
  }
  const path = `tests/fixtures/${file}`;
  const input = page.locator('#wasmFileInput');
  if (file.endsWith('.wat')) {
    const { parse } = await import('@bytecodealliance/jco');
    const bytes = await parse(readFileSync(path, 'utf8'));
    await input.setInputFiles({ name: file.split('/').pop()!.replace(/\.wat$/, '.wasm'), mimeType: 'application/wasm', buffer: Buffer.from(bytes) });
  } else {
    await input.setInputFiles(path);
  }
  await expect(page.locator('func-card').filter({ visible: true }).first()).toBeVisible();
}

// Implements imports in JavaScript, keyed by package, and restarts the component with them.
export async function applyImports(page: Page, code: Record<string, string>) {
  const dialog = await openImports(page);
  for (const [pkg, source] of Object.entries(code)) {
    await dialog.locator(`wa-textarea[label="${pkg}"] textarea`).fill(source);
  }
  await dialog.locator('#applyImportsButton').click();
  // The dialog closes once the new instance is ready.
  await expect(dialog).not.toHaveAttribute('open');
}

// Opens the dialog implementing imports in JavaScript.
export async function openImports(page: Page): Promise<Locator> {
  const dialog = page.locator('#importsDialog');
  await page.locator('#editImportsButton').click();
  await expect(dialog).toHaveAttribute('open');
  return dialog;
}

// The card of the exported function `name`, e.g. `add` or `constructor`.
export function funcCard(scope: Page | Locator, name: string): Locator {
  return scope.locator('func-card').filter({ has: pageOf(scope).locator('.sig-name', { hasText: exactly(name) }) });
}

// The `i`-th argument field of a function card.
export function arg(card: Locator, i: number): Locator {
  return card.locator('.func-args > .field').nth(i);
}

// The `i`-th case or instance picker in `scope`: a row of buttons, or a dropdown for many choices.
export function picker(scope: Locator, i = 0): Locator {
  return scope.locator('wa-radio-group, wa-select').nth(i);
}

// Picks the choice with the value `choice`, e.g. a case or an instance id, or the one labeled `label`.
export async function choose(picker: Locator, choice: string | { label: string }) {
  const buttons = await picker.evaluate((e) => e.localName === 'wa-radio-group');
  const item = buttons ? 'wa-radio' : 'wa-option';
  if (!buttons) {
    await picker.click();
  }
  await (typeof choice === 'string'
    ? picker.locator(`${item}[value="${choice}"]`)
    : picker.getByRole(buttons ? 'radio' : 'option', { name: choice.label, exact: true })).click();
  await expect(chosen(picker)).toHaveCount(1);
}

// The choices a picker offers, and the one picked.
export function choices(picker: Locator): Locator {
  return picker.locator('wa-radio:not([disabled]), wa-option:not([disabled])');
}

export function chosen(picker: Locator): Locator {
  return picker.locator('wa-radio:state(checked), wa-option:state(selected)');
}

export async function call(card: Locator, button: 'Call' | 'Random' = 'Call') {
  await card.locator('wa-button', { hasText: button }).click();
}

// The resource section for `name`, with its function cards.
export function resource(page: Page, name: string): Locator {
  return page.locator('wa-details.resource').filter({ has: page.locator('.section-summary code', { hasText: exactly(name) }) });
}

// The resource table's rows, or the one whose current instance is `id`, e.g. `x-1`.
export function rows(page: Page): Locator {
  return page.locator('resource-table tr.resource-row');
}

export function row(page: Page, id: string): Locator {
  return page.locator(`resource-table tr.resource-row[data-id="${id}"]`);
}

export async function openSection(section: Locator) {
  await expect(section).not.toHaveAttribute('open');
  await section.locator(':scope > .section-summary').click();
  // The cards can be visible while wa-details still clips them during expansion.
  await expect(section).toHaveAttribute('open');
  await expect(section).toHaveJSProperty('isAnimating', false);
}

// Opens the section of the host resources the exports use, which starts collapsed.
export async function openHostResources(page: Page): Promise<Locator> {
  const section = page.locator('wa-details.interface').first();
  await expect(section.locator(':scope > .section-summary code')).toHaveText('host resources');
  await openSection(section);
  return section;
}

// Opens the console's settings.
export async function consoleSettings(page: Page): Promise<Locator> {
  await page.getByRole('button', { name: 'Console settings' }).click();
  const dialog = page.locator('console-panel wa-dialog.console-settings');
  await expect(dialog).toHaveAttribute('open');
  return dialog;
}

export async function strictReplay(page: Page) {
  const dialog = await consoleSettings(page);
  const toggle = dialog.locator('.console-ignore-args');
  await expect(toggle).toHaveJSProperty('checked', true);
  await toggle.locator('[part="control"]').click();
  await expect(toggle).toHaveJSProperty('checked', false);
  await dialog.getByRole('button', { name: 'Close' }).click();
}

// Chooses how the console answers imports: 'none' or 'happy' (the default), as the CLI's
// --defaults.
export async function setDefaults(page: Page, level: 'none' | 'happy') {
  const dialog = await consoleSettings(page);
  await dialog.locator(`wa-radio[value="${level}"]`).click();
  await expect(dialog.locator('wa-radio-group.console-defaults')).toHaveJSProperty('value', level);
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(dialog).not.toHaveAttribute('open');
}

export async function openConsole(page: Page) {
  await page.locator('.trace-tabs button', { hasText: 'Console' }).click();
}

// Downloads a file the trace pane saves, by the button's class, and returns its name and text.
export async function download(page: Page, button: string): Promise<[string, string]> {
  const pane = page.locator('trace-pane');
  const [file] = await Promise.all([page.waitForEvent('download'), pane.locator(`wa-button.${button}`).click()]);
  const text = await (await file.createReadStream()).toArray().then((chunks) => Buffer.concat(chunks).toString('utf8'));
  return [file.suggestedFilename(), text];
}

// What happened to the current instance of a row, e.g. `→ moved into exports.consume(#x-1)`.
export function fate(row: Locator): Locator {
  return row.locator(':scope > td.history > .instance-fate');
}

// Console entries for calls, or the one whose call label is exactly `label`.
export function callEntries(page: Page): Locator {
  return page.locator('.log-entry:not(.stream)');
}

export function callEntry(page: Page, label: string): Locator {
  return callEntries(page).filter({ has: page.locator('.log-call code', { hasText: exactly(label, '(?:#task-\\d+: )?') }) });
}

// A recorded export has a Display return line, including for unit.
export async function expectCall(page: Page, label: string, status: 'ok' | 'error', output: string | RegExp) {
  const entry = callEntry(page, label).last();
  await expect(entry).toHaveClass(new RegExp(`\\b${status}\\b`));
  const result = entry.locator(':scope > [data-event="ExportRet"] code, :scope > .log-output pre');
  await expect(result).toHaveText(typeof output === 'string' ? exactly(output || '()', '(?:host #task-\\d+: )?') : output);
}

// The prompt of a missing import the guest called; at most one waits at a time.
export function importPrompt(page: Page): Locator {
  return page.locator('.import-prompt');
}

// Answers the pending import prompt, which must be for `call`, after filling it with `fill`.
export async function answerImport(
  page: Page,
  call: string,
  fill: (prompt: Locator) => Promise<void> = async () => {},
  button: 'Return' | 'Trap' = 'Return',
) {
  await expect(importPrompt(page)).toBeVisible();
  // The guest waits for the answer, so the prompt is on the latest import line.
  const lines = page.locator('.log-import');
  const index = (await lines.count()) - 1;
  await expect(lines.nth(index).locator('.log-call code').first()).toHaveText(exactly(call, '(?:#task-\\d+: #subtask-\\d+ = )?'));
  await fill(importPrompt(page));
  await importPrompt(page).locator('wa-button', { hasText: button }).click();
  await expect(lines.nth(index).locator('.import-prompt')).toHaveCount(0);
}

// The text of each stdout or stderr entry in the console.
export function streamEntries(page: Page, stream: 'stdout' | 'stderr'): Locator {
  return page.locator(`.log-entry.stream.${stream} pre`);
}
