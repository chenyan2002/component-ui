import { expect, Locator, Page, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import type { ConsolePanel } from '../../src/console';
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
  const importTimes = [0, 100_000, 100_001];
  const record = readFileSync('tests/fixtures/proxy-run/record.trace', 'utf8')
    .replace(/("ImportRet":\{[^}]+?"ret":null)\}\}/g, (line, body) => {
      const time = importTimes.shift();
      return time === undefined ? line : `${body},"time":${time}}}`;
    })
    .replace(/("ImportRet":\{[^}]+?"ret":"#counter-1")\}\}/, '$1,"time":199950}}')
    .replace(/("ImportRet":\{[^}]+?"ret":"#counter-2")\}\}/, '$1,"time":60000}}')
    .replace(/("ImportRet":\{[^}]+?"ret":"#counter-3")\}\}/, '$1,"time":50000}}')
    .replace(/("ExportRet":\{[^}]+)\}\}/, '$1,"time":1459708}}');
  await uploadFixture(page, 'proxy-run/guest.wasm');
  await openTrace(page);
  await trace(page).fill(lend);
  await expect(trace(page)).toHaveValue(/^\/\/! converted from a proxy-component trace\n> test:guest\/api@0\.1\.0\.run\(\{x: 2, y: 0, label: none\}, #borrow-c\) = \[7, 0, 0, 0\]\n/);
  await runTrace(page);
  await expect(page.locator('trace-pane .trace-edited')).toHaveCount(0);
  await expect(callEntries(page).filter({ hasText: 'test:guest/api@0.1.0.run' })).toHaveCount(2);
  await expect(leftNotice(page)).toHaveCount(0);
  await expect(importPrompt(page)).toHaveCount(0);
  const log = page.locator('.console-log');
  await expect(log.locator('.log-entry > .log-call .log-meta')).toHaveText([/^\d+ ms$/, /^\d+ ms$/]);
  // Written by hand, with a `none` field that WAVE leaves out.
  const [name, exported] = await download(page, 'trace-export');
  expect(name).toBe('guest.jsonl');
  expect(exported).toBe(lend.replace(/, label: none/g, ''));
  // A recording with durations, opened from a file.
  await page.locator('trace-pane input[type=file]').setInputFiles({
    name: 'record.trace', mimeType: 'text/plain', buffer: Buffer.from(record),
  });
  await expect(trace(page)).toHaveValue(/^\/\/! converted from a proxy-component trace\n/);
  await runTrace(page);
  await expect(leftNotice(page)).toHaveCount(0);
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
  const outside = timing.getByRole('row').filter({ has: page.getByRole('rowheader', { name: 'Guest work and recording overhead' }) });
  await expect(outside).not.toHaveAttribute('title');
  await expect(outside.getByRole('cell').nth(0)).toHaveText('1.15 ms');
  await expect(outside.getByRole('cell').nth(1)).toHaveText('78.77%');
  await expect(timing.getByRole('rowheader', { name: 'Remaining imports' })).toHaveCount(0);
  await timingToggle.click();
  await expect(timing).toHaveCount(0);
  expect((await download(page, 'trace-export'))[1]).toBe(record);
  // JSON Lines that don't read say where.
  await trace(page).fill('{"ImportRet":{"method":"m","ret":"1"}}\n');
  await expect(page.locator('trace-pane .trace-problem')).toHaveText(/^trace:1: a return without a call/);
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
    /Guest work and recording overhead\s+246 µs\s+49\.2%/,
  ]);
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
  await page.locator('console-panel .trace-toggle').click();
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
  await chooseTraceAction(getA, 'Change answer');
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
  const row = importRow(page, 'imports/y.get-a(#borrow-y-1)');
  const menu = row.getByRole('button', { name: 'Trace actions' });
  const changeAnswer = row.getByRole('menuitem', { name: 'Change answer' });
  await menu.click();
  await expect(changeAnswer).toBeVisible();
  await trace(page).fill(`${await trace(page).inputValue()}// a note\n`);
  await expect(changeAnswer).toHaveCount(0);
  await expect(row.getByRole('menuitem', { name: /^Show trace line / })).toBeVisible();
  await page.locator('trace-pane wa-button', { hasText: 'Revert' }).click();
  await menu.click();
  await expect(changeAnswer).toBeVisible();
});
