import { observations } from '../recording';
import { expect, Locator, Page, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import type { ConsolePanel } from '../../src/console';
import {
  answerImport, applyImports, call, callEntries, callEntry, consoleSettings, download, expectCall, funcCard, importPrompt, loadExample,
  openConsole, uploadFixture, Y,
} from './helpers';

// The trace pane: the run as an answers file, which follows the console, and which Run replays
// on a new instance, as the CLI's --answers does, going on live where the run leaves it.

function trace(page: Page): Locator {
  return page.locator('trace-pane .trace-text');
}

async function openTrace(page: Page) {
  await page.locator('.trace-tabs button', { hasText: 'Answers' }).click();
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
  await expect(importPrompt(page)).toBeVisible();
  await openTrace(page);
  // The lines after the hole are still the trace's, while the guest waits.
  await expect(trace(page)).toHaveValue(/^imports\/y\.get-a\(#borrow-y-1\) = \? {2}\/\/ expects s32\nimports\/y\.set-a\(#borrow-y-1, 20\)$/m);
  await openConsole(page);
  await answerImport(page, 'imports/y.get-a(#borrow-y-1)', s32('10'));
  // The rest of the trace answers the rest, and the hole is filled in.
  await expectCall(page, 'exports.test-imports()', 'ok', 'ok');
  await expect(importPrompt(page)).toHaveCount(0);
  await openTrace(page);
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
  await openConsole(page);
  await expect(page.locator('console-panel .console-empty')).toBeVisible();
  await expect(page.locator('trace-activity')).toBeHidden();
  await openTrace(page);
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
  await openTrace(page);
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

test('an answers file runs with timing annotations and exports a fresh JSONL recording', async ({ page }) => {
  const base = 'tests/fixtures/proxy-run';
  const answers = readFileSync(`${base}/record.txt`, 'utf8');
  const times = [1_459_708, 199_950, 60_000, 50_000, 0, 100_000, 100_001];
  const annotated = answers.trim().split('\n').map((line, index) => {
    if (index < 4 || line.endsWith('.add(#borrow-counter-4, 1)') || line.includes('.write(')) {
      return `${line}  // recorded duration: ${times.shift()} ns`;
    }
    return line;
  }).join('\n');
  await uploadFixture(page, 'proxy-run/guest.wasm');
  await openTrace(page);
  await page.locator('trace-pane input[type=file]').setInputFiles({
    name: 'record.txt', mimeType: 'text/plain', buffer: Buffer.from(annotated),
  });
  await expect(trace(page)).toHaveValue(annotated);
  await runTrace(page);
  await expect(leftNotice(page)).toHaveCount(0);
  await openConsole(page);
  const log = page.locator('.console-log');
  const exportDuration = log.locator('.log-entry > .log-call > .log-duration');
  const importDurations = log.locator('.log-import > .log-call > .log-duration');
  await expect(exportDuration).toHaveText('1.46 ms');
  await expect(importDurations).toHaveText([
    '199.95 µs', '60 µs', '50 µs', '0 µs', '100 µs', '100 µs',
  ]);
  await expect(log.getByTitle('Recorded duration')).toHaveCount(7);
  const rightEdge = (duration: Locator) => duration.evaluate((span) => span.getBoundingClientRect().right);
  expect(await rightEdge(importDurations.last())).toBeCloseTo(await rightEdge(exportDuration));
  const bars = log.locator('.log-timing-track');
  await expect(bars).toHaveCount(3);
  const barLeftEdges = await bars.evaluateAll((tracks) => tracks.map((track) => track.getBoundingClientRect().left));
  for (const left of barLeftEdges.slice(1)) {
    expect(left).toBeCloseTo(barLeftEdges[0]);
  }
  const bar = log.getByRole('img', { name: '13.7% of export duration' });
  const fraction = await bar.evaluate((track) =>
    track.firstElementChild!.getBoundingClientRect().width / track.getBoundingClientRect().width);
  expect(fraction).toBeCloseTo(199_950 / 1_459_708, 3);
  const timingToggle = log.getByRole('button', { name: '1.46 ms. Import timing breakdown' });
  await timingToggle.click();
  await expect(timingToggle).toHaveAttribute('aria-expanded', 'true');
  const timing = log.getByRole('region', { name: 'Import timing breakdown' });
  await expect(timing).not.toContainText('imports timed');
  await expect(timing.locator('tbody tr')).toHaveText([
    /^\s*1\s+new test:host\/types\/counter@0\.1\.0\s+2\s+259\.95 µs\s+17\.81%\s+199\.95 µs\s*$/,
    /^\s*2\s+test:host\/types\/counter@0\.1\.0\.merge\s+1\s+50 µs\s+3\.43%\s+50 µs\s*$/,
  ]);
  const outside = timing.getByRole('row').filter({ has: page.getByRole('rowheader', { name: 'Time outside measured imports' }) });
  await expect(outside).not.toHaveAttribute('title');
  await expect(outside.getByRole('cell').nth(0)).toHaveText('1.15 ms');
  await expect(outside.getByRole('cell').nth(1)).toHaveText('78.77%');
  await expect(timing.getByRole('rowheader', { name: 'Remaining imports' })).toHaveCount(0);
  await timingToggle.click();
  await expect(timing).toHaveCount(0);
  const [name, exported] = await download(page, 'trace-export');
  expect(name).toBe('guest.jsonl');
  expect(observations(exported)).toEqual(observations(readFileSync(`${base}/record.trace`, 'utf8')));
  await openTrace(page);
  await trace(page).fill(exported);
  await expect(trace(page)).toHaveValue(exported);
  await expect(page.locator('trace-pane .trace-problem')).toContainText('JSONL recordings cannot be used as answers');
  await expect(page.locator('trace-pane .trace-run')).toHaveAttribute('disabled');
});

test('the import timing table ranks twenty methods and aggregates the rest', async ({ page }) => {
  await loadExample(page, 'printer.wasm');
  await page.evaluate(() => {
    const panel = document.querySelector<ConsolePanel>('console-panel')!;
    const call = panel.log.logCall({ kind: 'export', callKind: 'func', iface: '', func: 'example', callee: 'example', label: 'example()', args: [] });
    const recordImport = (index: number, durationNs?: number) => {
      const name = `import-${index}`;
      const entry = panel.log.logImport({ kind: 'import', callKind: 'func', iface: '', func: name, callee: name, label: `${name}()`, args: [] });
      entry.answered(false, { source: 'test', durationNs });
      entry.result('');
    };
    for (let index = 1; index <= 22; index++) {
      recordImport(index, index * 1_000);
    }
    recordImport(1, 1_000);
    recordImport(1);
    call.result('');
    panel.trace = { ...panel.trace!, durationNs: (entry) => entry.label === 'example()' ? 500_000 : undefined };
  });
  await page.getByRole('button', { name: '500 µs. Import timing breakdown' }).click();
  const table = page.getByRole('table', { name: 'Recorded time by import' });
  const methods = table.locator('tbody tr');
  await expect(methods).toHaveCount(20);
  await expect(methods.first().getByRole('rowheader')).toHaveText('import-22');
  await expect(methods.last().getByRole('rowheader')).toHaveText('import-3');
  await expect(table.locator('tfoot tr')).toHaveText([
    /Remaining imports\s+3 of 4\s+4 µs\s+0\.8%\s+2 µs/,
    /Time outside measured imports\s+246 µs\s+49\.2%/,
  ]);
});

test('a trace dropped on the page opens in the pane, to run', async ({ page }) => {
  const recorded = await record(page);
  await page.locator('trace-pane .trace-clear').click();
  await openConsole(page);
  await expect(page.locator('console-panel .console-empty')).toBeVisible();
  // Dropping an answers file switches to the editor.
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

async function chooseTraceAction(row: Locator, name: string) {
  await row.getByRole('button', { name: 'Trace actions' }).click();
  await row.getByRole('menuitem', { name, exact: true }).click();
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

test('the console menus open trace lines for calls and answers', async ({ page }) => {
  const recorded = await record(page);
  await page.reload();
  await loadExample(page, 'resource.wasm');
  await openTrace(page);
  await runTrace(page, recorded);
  await expectCall(page, 'exports.test-imports()', 'ok', 'ok');
  const lines = recorded.split('\n');
  const constructed = lines.indexOf('new imports/y(10) = #y-1') + 1;
  const exported = lines.indexOf('> exports.test-imports() = ok') + 1;
  await expect(page.locator('.console-log')).not.toContainText('// trace:');
  await openConsole(page);
  await chooseTraceAction(callRow(page, 'exports.test-imports()'), `Show trace line ${exported}`);
  const selectedLine = () => trace(page).evaluate((t: HTMLTextAreaElement) => t.value.slice(t.selectionStart, t.selectionEnd));
  expect(await selectedLine()).toBe('> exports.test-imports() = ok');
  // Answers given in the console aren't the trace's.
  await call(funcCard(page, 'test-imports'));
  await expect(importPrompt(page)).toBeVisible();
  await expect(page.locator('.log-import > .log-call', { hasText: 'new imports/y(10)' })).toHaveCount(2);
  await expect(page.locator('.log-import > .log-call', { hasText: 'new imports/y(10)' })
    .getByRole('button', { name: 'Trace actions' })).toHaveCount(1);
  // The menu opens the Trace pane and selects the line.
  await expect(trace(page)).toBeHidden();
  await chooseTraceAction(importRow(page, 'new imports/y(10)'), `Show trace line ${constructed}`);
  await expect(trace(page)).toBeFocused();
  expect(await selectedLine()).toBe('new imports/y(10) = #y-1');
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
  await openConsole(page);
  for (const row of [importRow(page, 'new imports/y(10)'), callRow(page, 'exports.test-imports()')]) {
    const menu = row.getByRole('button', { name: 'Trace actions' });
    await menu.click();
    await expect(row.getByRole('menuitem')).toHaveText(/^Show trace line \d+$/);
    await menu.click();
  }
  // The run waits at the import, whose line notes the old answer, which the form starts from.
  const line = recorded.split('\n').indexOf('imports/y.get-a(#borrow-y-1) = 10') + 1;
  await chooseTraceAction(getA, 'Change answer');
  await expect(callEntry(page, 'exports.test-imports()').locator('.log-meta')).toHaveText('waiting for an import');
  await expect(importPrompt(page).locator('input')).toHaveValue('10');
  await openTrace(page);
  expect(await traceLine(page, line)).toBe('imports/y.get-a(#borrow-y-1) = ?  // expects s32; was 10');
  // The lines after it are still the trace's.
  expect(await traceLine(page, line + 1)).toBe('imports/y.set-a(#borrow-y-1, 20)');
  // The old answer, as the form starts with it: the rest of the trace answers the rest.
  await openConsole(page);
  await answerImport(page, 'imports/y.get-a(#borrow-y-1)');
  await expectCall(page, 'exports.test-imports()', 'ok', 'ok');
  await expect(leftNotice(page)).toHaveCount(0);
  await openTrace(page);
  expect(body(await trace(page).inputValue())).toBe(body(recorded));
  await openConsole(page);
  // Another: the guest's assertion traps, which isn't what the trace has after the line, so the
  // trace takes the new results from there.
  await chooseTraceAction(getA, 'Change answer');
  await answerImport(page, 'imports/y.get-a(#borrow-y-1)', s32('11'));
  await expectCall(page, 'exports.test-imports()', 'error', /unreachable/);
  await expect(leftNotice(page).locator('.log-call code')).toHaveText(`the trace is updated with the new results after line ${line}`);
  await openTrace(page);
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
  const row = importRow(page, 'imports/y.get-a(#borrow-y-1)');
  const menu = row.getByRole('button', { name: 'Trace actions' });
  const changeAnswer = row.getByRole('menuitem', { name: 'Change answer' });
  await openConsole(page);
  await menu.click();
  await expect(changeAnswer).toBeVisible();
  await openTrace(page);
  await trace(page).fill(`${await trace(page).inputValue()}// a note\n`);
  await openConsole(page);
  await menu.click();
  await expect(changeAnswer).toHaveCount(0);
  await expect(row.getByRole('menuitem', { name: /^Show trace line / })).toBeVisible();
  await openTrace(page);
  await page.locator('trace-pane wa-button', { hasText: 'Revert' }).click();
  await openConsole(page);
  await menu.click();
  await expect(changeAnswer).toBeVisible();
});

test('timeline follows a live import and keeps the selected observation across views', async ({ page }) => {
  await loadExample(page, 'resource.wasm');
  const pane = page.locator('trace-pane');
  const activity = pane.locator('trace-activity');
  await expect(activity).toBeHidden();
  const emptyHeight = await page.locator('console-panel').evaluate(el => el.clientHeight);
  await call(funcCard(page, 'test-imports'));
  await expect(importPrompt(page)).toBeVisible();
  await expect(activity).toBeVisible();
  await expect(activity.locator('.panel-title')).toHaveText('Timeline');
  const initial = (await activity.boundingBox())!;
  const consoleBox = (await page.locator('console-panel').boundingBox())!;
  expect(initial.x).toBeCloseTo(consoleBox.x);
  expect(initial.width).toBeCloseTo(consoleBox.width);
  expect(initial.width).toBeCloseTo(page.viewportSize()!.width);
  expect(initial.y).toBeGreaterThanOrEqual(consoleBox.y + consoleBox.height);
  expect(consoleBox.height).toBeLessThan(emptyHeight);
  await expect(importPrompt(page).getByText('Return', { exact: true }).first()).toBeInViewport();
  await expect(activity.locator('.lane-span.call.open')).toHaveText('Awaiting result');
  await expect(page.locator('.resource-pane')).toBeVisible();
  await expect(activity.locator('.activity-detail')).toContainText('get-a');
  const line = await activity.locator('.lane-mark.chosen').first().getAttribute('data-line');
  await activity.locator('.lane-mark.chosen').first().click();
  const follow = activity.getByRole('button', { name: 'Follow' });
  await expect(follow).toHaveAttribute('aria-pressed', 'false');
  const toggle = pane.locator('.activity-toggle');
  await expect(toggle).toHaveText('Timeline');
  await expect(toggle).toHaveJSProperty('checked', true);
  await toggle.click();
  await expect(activity).toBeHidden();
  await expect(importPrompt(page)).toBeVisible();
  expect(await page.locator('console-panel').evaluate(el => el.clientHeight)).toBe(emptyHeight);
  await answerImport(page, 'imports/y.get-a(#borrow-y-1)', s32('10'));
  await toggle.click();
  await expect(activity).toBeVisible();
  await expect(activity.locator('.activity-detail')).toContainText('Go to L5');
  await expect(activity.locator('.lane-tick.chosen')).toContainText('Call');
  await expect(activity.locator('.activity-detail')).not.toContainText('Host ');
  const timing = activity.getByRole('button', { name: 'Timing' });
  await expect(timing).toHaveAttribute('aria-pressed', 'false');
  await timing.click();
  await expect(activity.locator('.activity-detail')).toContainText('Includes time waiting for input');
  await expect(activity.locator('.activity-detail')).toContainText('Host ');
  await expect(activity.locator('.lane-mark.chosen').first()).toHaveAttribute('data-line', line!);
  await pane.getByRole('tab', { name: 'JSONL' }).click();
  await expect(pane.locator('.json-lines .chosen')).toContainText('"Call"');
  await expect(activity).toBeHidden();
  await expect(toggle).toBeHidden();
  await pane.getByRole('tab', { name: 'JSONL' }).press('ArrowLeft');
  await expect(pane.getByRole('tab', { name: 'Console' })).toHaveAttribute('aria-selected', 'true');
  await expect(importPrompt(page)).toBeVisible();
  await expect(activity.locator('.lane-mark.chosen').first()).toHaveAttribute('data-line', line!);
  await follow.click();
  await expect(follow).toHaveAttribute('aria-pressed', 'true');
  await expect(activity.locator('.lane-mark.chosen')).toHaveAttribute('data-line', '8');
});

test('open a JSONL document independently of the live run', async ({ page }) => {
  await loadExample(page, 'resource.wasm');
  const pane = page.locator('trace-pane');
  const buffer = Buffer.from([
    '{"side":{"Guest":"#task-1"},"Export":{"method":"test.run","args":[]},"at":9007199254740993}',
    'invalid line',
    '{"side":{"Guest":"#task-1"},"with":["#stream-1"],"Read":{"end":"#stream-1","len":1,"result":"Blocked"},"at":9007199254740994}',
    '{"side":{"Host":"#stream-1"},"HostWrite":{"items":"[42]"},"at":9007199254740996}',
  ].join('\n'));
  await pane.locator('input[type=file]').setInputFiles({ name: 'test.jsonl', mimeType: 'application/jsonl', buffer });
  await expect(pane.locator('.trace-problem')).toContainText('L2');
  await openConsole(page);
  await expect(pane.locator('.console-log .log-prompt')).toHaveText(['›', '↳', '↳']);
  await expect(pane.locator('.console-log .log-note')).toContainText('Skipped 1 invalid line. L2');
  await expect(pane.locator('.console-log')).toContainText('host #stream-1: write [42]');
  await expect(pane.locator('.lane-join')).toHaveCount(1);
  await expect(pane.locator('.lane-span.read')).toHaveText('Read blocked');
  await pane.locator('.lane-mark.shared').click();
  await expect(pane.locator('.activity-detail')).toContainText('+1 ns');
  await pane.getByRole('button', { name: 'Zoom in' }).click();
  await pane.getByRole('tab', { name: 'JSONL' }).click();
  await expect(pane.locator('.json-lines button:disabled')).toContainText('invalid line');
  const selected = pane.locator('.json-lines .chosen');
  await expect(selected).toContainText('9007199254740994');
  await selected.press('ArrowDown');
  await expect(selected).toContainText('HostWrite');
  await expect(selected).toBeFocused();
  await pane.getByRole('button', { name: 'Back to live' }).click();
  await expect(pane.locator('.json-lines')).toContainText('No observations yet');
  await openConsole(page);
  await expect(pane.locator('trace-activity')).toBeHidden();
});
