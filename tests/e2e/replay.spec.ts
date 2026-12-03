import { expect, Locator, Page, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import {
  answerImport, applyImports, call, callEntries, callEntry, consoleSettings, download, expectCall, funcCard, importPrompt, loadExample,
  uploadFixture, Y,
} from './helpers';

// The trace pane: the run as an answers file, which follows the console, and which Run replays
// on a new instance, as the CLI's --answers does, going on live where the run leaves it.

function trace(page: Page): Locator {
  return page.locator('trace-pane textarea');
}

async function openTrace(page: Page) {
  await page.locator('console-panel .trace-toggle').click();
  await expect(trace(page)).toBeVisible();
}

async function runTrace(page: Page, text?: string) {
  if (text !== undefined) {
    await trace(page).fill(text);
  }
  await page.locator('trace-pane .trace-run').click();
}

// The lines of a trace, without those written anew for each run, e.g. its header.
function body(text: string): string {
  return text.replace(/^\/\/!.*\n/gm, '');
}

const s32 = (value: string) => async (prompt: Locator) => {
  await expect(prompt.locator('.sig-type').first()).toHaveText('s32');
  await prompt.locator('input').fill(value);
};

// The resource example's test-imports, with Y in JavaScript, as the trace pane writes it.
async function record(page: Page): Promise<string> {
  await loadExample(page, 'resource.wasm');
  await applyImports(page, { imports: Y });
  await openTrace(page);
  await call(funcCard(page, 'test-imports'));
  await expectCall(page, 'exports.test-imports()', 'ok', 'ok');
  await expect(trace(page)).toHaveValue(/^> exports\.test-imports\(\) = ok\nnew imports\/y\(10\) = #y-1\n/m);
  const text = await trace(page).inputValue();
  expect(text).toMatch(/^\/\/! imports implemented in JavaScript: imports$/m);
  expect(text).toMatch(/^imports\/y\.set-a\(#borrow-y-1, 20\)$/m);
  return text;
}

// A notice in the console that the run differs from the trace, which takes its new results.
function leftNotice(page: Page): Locator {
  return callEntries(page).filter({ has: page.locator('.log-call code', { hasText: /^the trace is updated with the new results/ }) });
}

test('the trace follows the run, and replays as it is, whoever answers the imports', async ({ page }) => {
  const recorded = await record(page);
  // Other JavaScript restarts the component, which replays the trace: here with mocks for Y,
  // which take the trace's answers, so nothing prompts.
  await applyImports(page, { imports: '// none' });
  await expectCall(page, 'exports.test-imports()', 'ok', 'ok');
  await expect(importPrompt(page)).toHaveCount(0);
  await expect(trace(page)).toHaveValue(/^\/\/! imports implemented in JavaScript: none$/m);
  expect(body(await trace(page).inputValue())).toBe(body(recorded));
  // A trace pasted into a new session replays the same.
  await page.reload();
  await loadExample(page, 'resource.wasm');
  await openTrace(page);
  await expect(trace(page)).toHaveValue(/^\/\/! saved from component-ui's console; replay with: component-ui call resource\.wasm --answers /);
  await runTrace(page, recorded);
  await expectCall(page, 'exports.test-imports()', 'ok', 'ok');
  expect(body(await trace(page).inputValue())).toBe(body(recorded));
  await expect(leftNotice(page)).toHaveCount(0);
});

test('a hole asks in the console, and the replay goes on with the trace', async ({ page }) => {
  const recorded = await record(page);
  await page.reload();
  await loadExample(page, 'resource.wasm');
  await openTrace(page);
  await runTrace(page, recorded.replace('imports/y.get-a(#borrow-y-1) = 10', 'imports/y.get-a(#borrow-y-1) = ?'));
  await expect(callEntry(page, 'exports.test-imports()').locator('.log-meta')).toHaveText('waiting for an import');
  // The lines after the hole are still the trace's, while the guest waits.
  await expect(trace(page)).toHaveValue(/^imports\/y\.get-a\(#borrow-y-1\) = \? {2}\/\/ expects s32\nimports\/y\.set-a\(#borrow-y-1, 20\)$/m);
  await answerImport(page, 'imports/y.get-a(#borrow-y-1)', s32('10'));
  // The rest of the trace answers the rest, and the hole is filled in.
  await expectCall(page, 'exports.test-imports()', 'ok', 'ok');
  await expect(importPrompt(page)).toHaveCount(0);
  expect(body(await trace(page).inputValue())).toBe(body(recorded));
  await expect(leftNotice(page)).toHaveCount(0);
});

test('a run that leaves the trace goes on live, and Undo restores the trace after Run or Clear', async ({ page }) => {
  const recorded = await record(page);
  // Without the guest's first set-a, its line is the next get-a's.
  const edited = recorded.replace(/^imports\/y\.set-a\(#borrow-y-1, 20\)\n/m, '');
  const line = edited.split('\n').findIndex((l) => l === 'imports/y.get-a(#borrow-y-1) = 20') + 1;
  await runTrace(page, edited);
  // The JavaScript answers past it, and the call returns.
  await expectCall(page, 'exports.test-imports()', 'ok', 'ok');
  const notice = leftNotice(page);
  await expect(notice.locator('.log-call code')).toHaveText(`the trace is updated with the new results after line ${line - 1}`);
  await expect(notice.locator('.log-output pre')).toContainText(
    `trace:${line}: the answer is for imports/y.get-a, but the guest called imports/y.set-a(#borrow-y-1, 20)`);
  // The trace is the run, as the JavaScript answered it.
  expect(body(await trace(page).inputValue())).toBe(body(recorded));

  // Undo brings the lines the run dropped back, as the trace before the edit.
  await page.locator('trace-pane .trace-undo').click();
  await expectCall(page, 'exports.test-imports()', 'ok', 'ok');
  await expect(leftNotice(page)).toHaveCount(0);
  await expect(trace(page)).toHaveValue(recorded);
  await expect(page.locator('trace-pane .trace-undo')).toHaveAttribute('disabled');
  // Clear starts over with an empty trace, which Undo goes back from.
  await page.locator('trace-pane .trace-clear').click();
  await expect(page.locator('console-panel .console-empty')).toBeVisible();
  await expect(trace(page)).toHaveValue(/^(\/\/!.*\n)*$/);
  await page.locator('trace-pane .trace-undo').click();
  await expectCall(page, 'exports.test-imports()', 'ok', 'ok');
  await expect(trace(page)).toHaveValue(recorded);
});

test('by default, a replay in the browser ignores the arguments of imports, and the trace takes the guest\'s', async ({ page }) => {
  const recorded = await record(page);
  const edited = recorded.replace('imports/y.set-a(#borrow-y-1, 20)', 'imports/y.set-a(#borrow-y-1, 99)');
  const ignoreArgs = async (check: boolean) => {
    const dialog = await consoleSettings(page);
    const toggle = dialog.locator('wa-switch.console-ignore-args');
    await expect(toggle).toHaveJSProperty('checked', !check);
    await toggle.locator('[part="control"]').click();
    await expect(toggle).toHaveJSProperty('checked', check);
    await dialog.getByRole('button', { name: 'Close' }).click();
    await expect(dialog).not.toHaveAttribute('open');
  };
  // Ignored by default: the line answers the call, and the trace has the guest's arguments.
  await runTrace(page, edited);
  await expectCall(page, 'exports.test-imports()', 'ok', 'ok');
  await expect(leftNotice(page)).toHaveCount(0);
  expect(body(await trace(page).inputValue())).toBe(body(recorded));
  // Checked, the call with other arguments leaves the trace.
  await ignoreArgs(false);
  await runTrace(page, edited);
  await expectCall(page, 'exports.test-imports()', 'ok', 'ok');
  await expect(leftNotice(page).locator('.log-output pre')).toContainText(
    'the answer is for imports/y.set-a(#borrow-y-1, 99), but the guest called imports/y.set-a(#borrow-y-1, 20)');
  // The choice is kept, until it is changed back.
  await page.reload();
  await loadExample(page, 'resource.wasm');
  await ignoreArgs(true);
});

test('an edited trace waits for Run, and Revert follows the run again', async ({ page }) => {
  const recorded = await record(page);
  await trace(page).fill(`${recorded}nonsense\n`);
  await expect(page.locator('trace-pane .trace-edited')).toBeVisible();
  await expect(page.locator('trace-pane .trace-problem')).toContainText(/^trace:\d+: Expected `import\(args\) = value`/);
  await expect(page.locator('trace-pane .trace-run')).toHaveAttribute('disabled');
  await page.locator('trace-pane wa-button', { hasText: 'Revert' }).click();
  await expect(page.locator('trace-pane .trace-edited')).toHaveCount(0);
  await expect(page.locator('trace-pane .trace-problem')).toHaveCount(0);
  await expect(trace(page)).toHaveValue(recorded);
  // An edit that isn't run yet leaves the run's trace as it is, and the forms call as before.
  await trace(page).fill('> exports.test-imports()\n');
  await call(funcCard(page, 'test-imports'));
  await expect(callEntries(page).filter({ hasText: 'exports.test-imports()' })).toHaveCount(2);
  await expect(trace(page)).toHaveValue('> exports.test-imports()\n');
  await page.locator('trace-pane wa-button', { hasText: 'Revert' }).click();
  await expect(trace(page)).toHaveValue(/(^> exports\.test-imports\(\) = ok$[\s\S]*){2}/m);
});

test('a proxy-component trace, pasted or opened, reads as its answers file, and exports as it was', async ({ page }) => {
  // Its tests/fixtures/proxy-run, as the CLI's tests replay it.
  const lend = readFileSync('tests/fixtures/proxy-run/lend.trace', 'utf8');
  const record = readFileSync('tests/fixtures/proxy-run/record.trace', 'utf8');
  await uploadFixture(page, 'proxy-run/guest.wasm');
  await openTrace(page);
  await trace(page).fill(lend);
  await expect(trace(page)).toHaveValue(/^\/\/! converted from a proxy-component trace\n> test:guest\/api@0\.1\.0\.run\(\{x: 2, y: 0, label: none\}, #borrow-c\) = \[7, 0, 0, 0\]\n/);
  await runTrace(page);
  await expect(page.locator('trace-pane .trace-edited')).toHaveCount(0);
  await expect(callEntries(page).filter({ hasText: 'test:guest/api@0.1.0.run' })).toHaveCount(2);
  await expect(leftNotice(page)).toHaveCount(0);
  await expect(importPrompt(page)).toHaveCount(0);
  // Written by hand, with a `none` field that WAVE leaves out.
  const [name, exported] = await download(page, 'trace-export');
  expect(name).toBe('guest.jsonl');
  expect(exported).toBe(lend.replace(/, label: none/g, ''));
  // What proxy-component recorded, opened from a file.
  await page.locator('trace-pane input[type=file]').setInputFiles('tests/fixtures/proxy-run/record.trace');
  await expect(trace(page)).toHaveValue(/^\/\/! converted from a proxy-component trace\n/);
  await runTrace(page);
  await expect(leftNotice(page)).toHaveCount(0);
  expect((await download(page, 'trace-export'))[1]).toBe(record);
  // JSON Lines that don't read say where.
  await trace(page).fill('{"ImportRet":{"method":"m","ret":"1"}}\n');
  await expect(page.locator('trace-pane .trace-problem')).toHaveText(/^trace:1: a return without a call/);
  await expect(page.locator('trace-pane .trace-run')).toHaveAttribute('disabled');
});

test('a trace dropped on the page opens in the pane, to run', async ({ page }) => {
  const recorded = await record(page);
  await page.locator('trace-pane .trace-clear').click();
  await expect(page.locator('console-panel .console-empty')).toBeVisible();
  // Closed, the pane opens for it.
  await page.locator('console-panel .trace-toggle').click();
  await expect(trace(page)).toBeHidden();
  await page.evaluate((text) => {
    const data = new DataTransfer();
    data.items.add(new File([text], 'resource.answers.txt', { type: 'text/plain' }));
    document.dispatchEvent(new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true }));
  }, recorded);
  await expect(trace(page)).toHaveValue(recorded);
  await expect(page.locator('trace-pane .trace-edited')).toBeVisible();
  await runTrace(page);
  await expectCall(page, 'exports.test-imports()', 'ok', 'ok');
  expect(await trace(page).inputValue()).toBe(recorded);
});

// Changes an entry of the console, by the `.log-call` row it shows, with an item of its menu.
async function change(row: Locator, item: 'Change answer') {
  await row.hover();
  await row.locator('.log-menu-trigger').click();
  await row.locator('.log-menu-item', { hasText: item }).click();
}

// The row of an import in the console, the first whose label is `label`.
function importRow(page: Page, label: string): Locator {
  return page.locator('.log-import > .log-call').filter({ has: page.locator(':scope > code', { hasText: label }) }).first();
}

function callRow(page: Page, label: string): Locator {
  return callEntry(page, label).locator(':scope > .log-call');
}

// The line `n` of the trace pane.
async function traceLine(page: Page, n: number): Promise<string> {
  return (await trace(page).inputValue()).split('\n')[n - 1];
}

test('the trace\'s calls and answers are marked with their lines, which the marks select in the pane', async ({ page }) => {
  const recorded = await record(page);
  await page.reload();
  await loadExample(page, 'resource.wasm');
  await openTrace(page);
  await runTrace(page, recorded);
  await expectCall(page, 'exports.test-imports()', 'ok', 'ok');
  const lines = recorded.split('\n');
  const constructed = lines.indexOf('new imports/y(10) = #y-1') + 1;
  const mark = importRow(page, 'new imports/y(10)').locator('.log-trace-mark');
  await expect(mark).toHaveText(`// trace:${constructed}`);
  await expect(callRow(page, 'exports.test-imports()').locator('.log-trace-mark')).toHaveText(`// trace:${lines.indexOf('> exports.test-imports() = ok') + 1}`);
  // Answers given in the console aren't the trace's.
  await call(funcCard(page, 'test-imports'));
  await expect(importPrompt(page)).toBeVisible();
  await expect(page.locator('.log-import > .log-call', { hasText: 'new imports/y(10)' })).toHaveCount(2);
  await expect(page.locator('.log-import > .log-call', { hasText: 'new imports/y(10)' }).locator('.log-trace-mark')).toHaveCount(1);
  // A mark selects its line.
  await page.locator('console-panel .trace-toggle').click();
  await expect(trace(page)).toBeHidden();
  await mark.click();
  await expect(trace(page)).toBeFocused();
  expect(await trace(page).evaluate((t: HTMLTextAreaElement) => t.value.slice(t.selectionStart, t.selectionEnd))).toBe('new imports/y(10) = #y-1');
  // The gutter numbers the lines, and marks the hole the run waits at.
  await expect(page.locator('trace-pane .trace-rows > div').nth(constructed - 1)).toHaveText(String(constructed));
  await expect(page.locator('trace-pane .trace-rows > .hole')).toHaveCount(1);
});

test('Change answer asks at the import again, from the old answer, keeping the lines after it while the guest\'s calls match', async ({ page }) => {
  const recorded = await record(page);
  // The JavaScript answers for itself, so its answers can't be asked again; nor can calls be.
  const getA = importRow(page, 'imports/y.get-a(#borrow-y-1)');
  await expect(page.locator('.log-menu')).toHaveCount(0);
  // Mocks answer from the trace, but the guest can't wait in a constructor.
  await applyImports(page, { imports: '// none' });
  await expectCall(page, 'exports.test-imports()', 'ok', 'ok');
  await expect(getA.locator('.log-menu')).toHaveCount(1);
  await expect(importRow(page, 'new imports/y(10)').locator('.log-menu')).toHaveCount(0);
  await expect(callRow(page, 'exports.test-imports()').locator('.log-menu')).toHaveCount(0);
  // The run waits at the import, whose line notes the old answer, which the form starts from.
  const line = recorded.split('\n').indexOf('imports/y.get-a(#borrow-y-1) = 10') + 1;
  await change(getA, 'Change answer');
  await expect(callEntry(page, 'exports.test-imports()').locator('.log-meta')).toHaveText('waiting for an import');
  await expect(importPrompt(page).locator('input')).toHaveValue('10');
  expect(await traceLine(page, line)).toBe('imports/y.get-a(#borrow-y-1) = ?  // expects s32; was 10');
  // The lines after it are still the trace's.
  expect(await traceLine(page, line + 1)).toBe('imports/y.set-a(#borrow-y-1, 20)');
  // The old answer, as the form starts with it: the rest of the trace answers the rest.
  await answerImport(page, 'imports/y.get-a(#borrow-y-1)');
  await expectCall(page, 'exports.test-imports()', 'ok', 'ok');
  await expect(leftNotice(page)).toHaveCount(0);
  expect(body(await trace(page).inputValue())).toBe(body(recorded));
  // Another: the guest's assertion traps, which isn't what the trace has after the line, so the
  // trace takes the new results from there.
  await change(getA, 'Change answer');
  await answerImport(page, 'imports/y.get-a(#borrow-y-1)', s32('11'));
  await expectCall(page, 'exports.test-imports()', 'error', /unreachable/);
  await expect(leftNotice(page).locator('.log-call code')).toHaveText(`the trace is updated with the new results after line ${line}`);
  expect(await traceLine(page, line)).toBe('imports/y.get-a(#borrow-y-1) = 11');
  // Undo goes back to the trace before the edit.
  await page.locator('trace-pane .trace-undo').click();
  await expectCall(page, 'exports.test-imports()', 'ok', 'ok');
  expect(body(await trace(page).inputValue())).toBe(body(recorded));
});

test('the console doesn\'t edit the trace while the pane has edits not run', async ({ page }) => {
  await record(page);
  await applyImports(page, { imports: '// none' });
  await expectCall(page, 'exports.test-imports()', 'ok', 'ok');
  await expect(page.locator('.log-menu')).not.toHaveCount(0);
  await trace(page).fill(`${await trace(page).inputValue()}// a note\n`);
  await expect(page.locator('.log-menu')).toHaveCount(0);
  await page.locator('trace-pane wa-button', { hasText: 'Revert' }).click();
  await expect(page.locator('.log-menu')).not.toHaveCount(0);
});
