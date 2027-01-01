import { observations } from '../recording';
import { expect, Locator, Page, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import type { ConsolePanel } from '../../src/console';
import {
  answerImport, call, choose, consoleSettings, download, expectCall, funcCard, importPrompt, loadExample, openConsole, picker, strictReplay, uploadFixture,
} from './helpers';

const s32 = (value: string) => async (prompt: Locator) => {
  await expect(prompt.locator('.sig-type').first()).toHaveText('s32');
  await prompt.locator('input').fill(value);
};

const calc = [
  { side: { Guest: '#task-1' }, Export: { method: 'docs:calculator/calculate@0.1.0.eval-expression', args: ['add', '1', '2'] } },
  { side: { Guest: '#task-1' }, Call: { method: 'docs:adder/add@0.1.0.add', args: ['1', '2'], subtask: '#subtask-1' } },
  { side: { Guest: '#task-1' }, Ret: { subtask: '#subtask-1', ret: '3' } },
  { side: { Host: '#task-1' }, ExportRet: { ret: '3' } },
].map(row => JSON.stringify(row)).join('\n');

async function openRecording(page: Page, text = calc) {
  await page.locator('trace-pane input[type=file]').setInputFiles({
    name: 'run.jsonl', mimeType: 'application/jsonl', buffer: Buffer.from(text),
  });
  await expect(page.locator('.trace-run')).toBeEnabled();
}

test('replay the browser HTTP recording including both reads and all host drops', async ({ page }) => {
  await loadExample(page, 'wasi_http_p3.wasm');
  const text = readFileSync('tests/fixtures/async/http.trace', 'utf8');
  await openRecording(page, text);
  await expect(page.locator('.trace-tabs button')).toHaveText(['Console', 'JSONL']);
  await page.locator('.trace-run').click();
  await expect(page.locator('.console-log')).toContainText('ok(#response-1)');
  await expect(page.locator('.trace-file')).toHaveCount(0);
  await expect(importPrompt(page)).toHaveCount(0);
  const [, actual] = await download(page, 'trace-export');
  expect(actual.trim()).toEqual(text.trim());

  const pinned = page.locator('.console-log [aria-current="true"]');
  const first = page.locator('.lane-mark[data-line="1"]');
  const last = page.locator('.log-observation').last();
  await expect(last).toBeInViewport();
  await first.click();
  await expect(pinned).toContainText('wasi:http/handler');
  await expect(pinned).toBeInViewport();
  await expect(last).not.toBeInViewport();
  await page.keyboard.press('ArrowRight');
  await expect(pinned).toHaveAttribute('data-event', 'Call');
  const firstCall = page.locator('.log-import').first();
  const request = firstCall.locator('[data-event="Call"]');
  const result = firstCall.locator('[data-event="Ret"]');
  await expect(firstCall.locator('.log-line')).toHaveText(['2', '3']);
  await expect(request.locator('code')).toHaveText('#task-1: #subtask-1 = wasi:http/types/request@0.3.2.get-method(#borrow-request-1)');
  await page.keyboard.press('ArrowRight');
  await expect(pinned).toHaveAttribute('data-event', 'Ret');
  await expect(pinned.locator('code')).toHaveText('#task-1: #subtask-1 -> get');
  const chosen = page.locator('.lane-mark.chosen:not(.shared)');
  await request.locator('code').click();
  await expect(chosen).toHaveAttribute('data-line', '2');
  await result.locator('code').click();
  await expect(chosen).toHaveAttribute('data-line', '3');
  await request.locator('.log-line').press('Enter');
  await expect(chosen).toHaveAttribute('data-line', '2');
  await result.locator('.log-line').click();
  await expect(chosen).toHaveAttribute('data-line', '3');
  await expect(page.getByRole('tab', { name: 'Console' })).toHaveAttribute('aria-selected', 'true');
  await page.locator('.lane-mark[data-line="29"]').click();
  await expect(pinned).toContainText('ok(#response-1)');
  await expect(pinned).toBeInViewport();
  await page.getByRole('button', { name: 'Follow' }).click();
  await expect(pinned).toHaveCount(0);
  await expect(last).toBeInViewport();
  await last.locator('code').click();
  await expect(chosen).toHaveAttribute('data-line', '33');
  await expect(chosen).toBeInViewport();
  await expect(page.getByRole('button', { name: 'Follow' })).toHaveAttribute('aria-pressed', 'false');
  await page.locator('[data-event="ExportRet"] code').click();
  await expect(chosen).toHaveAttribute('data-line', '29');
  await page.locator('.log-entry > .log-call code').click();
  await expect(chosen).toHaveAttribute('data-line', '1');
  await expect(chosen).toBeInViewport();

  // A live recording can be edited and replayed without opening a file.
  await page.locator('.lane-mark.host[data-line="33"]').click();
  await expect(page.locator('.move-band.stable')).toBeVisible();
  await expect(page.locator('.move-band.conditional')).toHaveCount(0);
  // The guest drops the reader at L18. Its writer can follow immediately.
  for (let line = 32; line >= 19; line--) {
    await page.keyboard.press('Alt+ArrowLeft');
    await expect(page.locator(`.lane-mark.host[data-line="${line}"]`)).toBeFocused();
    if (line === 19) await expect(page.locator('.move-key')).toContainText('Stable');
  }
  await page.keyboard.press('Alt+ArrowLeft');
  await expect(page.locator('.move-hint')).toContainText('Blocked');
  await expect(page.locator('.lane-mark.chosen')).toHaveAttribute('data-line', '19');
  await page.getByText('Reset order').click();
  await expect(page.locator('.lane-mark.host[data-line="33"]')).toBeFocused();
  await page.keyboard.press('Alt+ArrowLeft');
  await expect(page.locator('.trace-heading [role="status"]')).toHaveText('Edited order');
  await page.locator('#tab-JSONL').click();
  const edited = await page.locator('.json-editor').inputValue();
  expect(observations(edited, false).slice(-2).map(row => row.side.Host)).toEqual(['#future-2', '#future-1']);
  await page.locator('.trace-run').click();
  await expect(page.locator('.trace-heading [role="status"]')).toHaveText('Replayed');
  expect((await download(page, 'trace-export'))[1]).toEqual(edited);
});

test('a mock future writer can attempt a write after the guest drops its reader', async ({ page }) => {
  await loadExample(page, 'wasi_http_p3.wasm');
  // Continue just before the last host drop so the writer is still live.
  const rows = readFileSync('tests/fixtures/async/http.trace', 'utf8').trim().split('\n');
  await openRecording(page, rows.slice(0, -1).join('\n'));
  await page.locator('.trace-continue').click();
  const toggle = page.locator('.pair-row[data-id="#future-2"] .host-toggle');
  await expect(toggle).toHaveText('Write…');
  await toggle.click();
  const actions = page.locator('.host-actions[data-id="#future-2"]');
  const write = actions.locator('wa-button', { hasText: 'Write' });
  const drop = actions.locator('wa-button', { hasText: 'Drop' });
  await expect(drop).toHaveJSProperty('disabled', false);
  await choose(picker(actions), 'ok');
  await write.click();
  await expect(write).toHaveCount(0);
  await drop.click();
  await expect(page.locator('.console-log')).toContainText('host #future-2: done 0, dropped');
  const events = observations((await download(page, 'trace-export'))[1], false);
  expect(events.filter(row => row.side.Host === '#future-2').map(({ side, ...event }) => event)).toEqual([
    { HostWrite: { items: '[ok]' } },
    { HostDone: { count: 0, items: null, result: 'Dropped' } },
    { HostWritableDrop: null },
  ]);
});

test('relaxed replay leaves an out-of-order future write to the resource table', async ({ page }) => {
  await uploadFixture(page, 'async/copies.wat');
  await openRecording(page, [
    { side: { Guest: '#task-1' }, effects: [{ Writable: '#stream-1' }, { Writable: '#future-1' }], Export: { method: 'test:mock/api.take', args: ['#stream-1', '#future-1'] } },
    // The actual guest reads instead of polling. Don't reuse this value or the later drop.
    { side: { Guest: '#task-1' }, WaitableSetPoll: null },
    { side: { Host: '#future-1' }, HostWrite: { items: '[1]' } },
    { side: { Host: '#future-1' }, HostDone: { count: 1, result: 'Completed' } },
    { side: { Host: '#future-1' }, HostWritableDrop: null },
    { side: { Host: '#task-1' }, ExportRet: { ret: '1' } },
  ].map(row => JSON.stringify(row)).join('\n'));
  await page.locator('.trace-run').click();
  await expect(page.locator('.console-log')).toContainText('future.read #future-1');
  const warning = page.locator('.replay-warning');
  await expect(warning).toContainText('live mock for #future-1');
  await expect(warning).toContainText('Choose Write in the resource table');
  await page.locator('.pair-row[data-id="#future-1"] .host-toggle').click();
  const controls = page.locator('.host-actions[data-id="#future-1"]');
  await expect(controls.locator('wa-button', { hasText: 'Drop' })).toHaveJSProperty('disabled', true);
  await controls.locator('input').fill('0');
  await controls.locator('wa-button', { hasText: 'Write' }).click();
  await expectCall(page, 'test:mock/api.take(#stream-1, #future-1)', 'ok', '0');
  await expect(page.locator('.trace-heading [role="status"]')).toHaveText('Replayed');
  await expect(warning).not.toContainText('Choose Write');
  const actual = observations((await download(page, 'trace-export'))[1], false);
  expect(actual.filter(row => row.HostWrite).map(row => row.HostWrite.items)).toEqual(['[0]']);
  expect(actual.some(row => 'HostWritableDrop' in row)).toBe(false);
  expect(actual.at(-1).ExportRet.ret).toBe('0');
});

test('drag one host event, reject blocked drops and undo the schedule', async ({ page }) => {
  await loadExample(page, 'wasi_http_p3.wasm');
  const text = readFileSync('tests/fixtures/async/http.trace', 'utf8');
  await openRecording(page, text);
  await openConsole(page);
  const graph = page.locator('trace-activity');
  const mark = (line: number) => graph.locator(`.lane-mark:not(.shared)[data-line="${line}"]`);
  await mark(24).click();
  await expect(graph.locator('.wait-band')).toHaveCount(1);
  await expect(graph.locator('.set-summary')).toContainText('#set-1 · 1 member · delivered #future-1');
  await expect(graph.locator('.lane-label.delivered')).toHaveText('#future-1');
  await expect(graph.locator('.activity-detail')).not.toContainText('Ready ·');
  await expect(mark(23)).toHaveCSS('outline-style', 'dashed');
  await expect(mark(25)).toHaveCSS('outline-style', 'dashed');
  await expect(mark(24)).not.toHaveCSS('outline-style', 'dashed');
  await mark(23).click();
  await expect(mark(23)).toHaveClass(/chosen/);
  await expect(graph.locator('.lane-label.set-member')).toHaveText('#future-1');
  await expect(graph.locator('.delivered')).toHaveCount(0);
  const future = graph.locator('.activity-row').filter({ has: page.getByText('#future-2', { exact: true }) });
  await expect(future.locator('.pair-life.writer')).toHaveAttribute('title', /First seen at L15 · host drop at L33/);
  const reader = future.locator('.pair-life.reader');
  await expect(reader).toHaveAttribute('title', /First seen at L15 · guest drop at L18/);
  await reader.click();
  await expect(mark(18)).toHaveClass(/chosen/);
  await mark(33).click();
  await expect(graph.locator('.move-key')).toContainText('Stable · Guest reader closed at L18');
  await expect(graph.locator('.move-band.conditional')).toHaveCount(0);
  await page.keyboard.press('Alt+ArrowLeft');
  await expect(mark(32)).toBeFocused();
  await graph.getByText('Undo move').click();
  await expect(mark(33)).toBeFocused();
  await expect(mark(11)).not.toHaveAttribute('data-movable');
  await expect(mark(29)).not.toHaveAttribute('data-movable');
  await expect(mark(13)).toHaveAttribute('data-movable');
  await mark(13).click();
  await expect(graph.locator('.move-key')).toContainText('Drag ◆ or Alt+←/→');
  const drag = async (to: number) => {
    await mark(13).hover();
    await page.mouse.down();
    const from = (await mark(13).boundingBox())!;
    const target = (await mark(to).boundingBox())!;
    await page.mouse.move(target.x + target.width / 2, from.y + from.height / 2, { steps: 5 });
  };
  await page.keyboard.down('Shift');
  await drag(12);
  await page.mouse.up();
  await page.keyboard.up('Shift');
  await expect(graph.getByText('Undo move')).toHaveCount(0);
  await drag(10);
  await expect(graph.locator('.move-target.blocked')).toBeVisible();
  await expect(graph.locator('.move-hint')).toContainText('#future-1 handed over at L11');
  await page.mouse.up();
  await expect(graph.locator('.move-hint')).toContainText('Blocked');
  await drag(12);
  await expect(graph.locator('.move-target.conditional')).toBeVisible();
  await expect(graph.locator('.move-hint')).toContainText('Replay may diverge');
  await expect(graph.locator('[data-moving]')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(graph.locator('.move-target')).toHaveCount(0);
  await expect(graph.getByText('Undo move')).toHaveCount(0);
  await drag(12);
  await page.mouse.up();
  await expect(graph.getByText('Undo move')).toBeVisible();
  await expect(mark(12)).toHaveAttribute('title', /#future-1: read/);
  await expect(mark(12)).toBeFocused();
  await expect(page.locator('.console-log [aria-current="true"]')).toContainText('#future-1: read');
  const [, changed] = await download(page, 'trace-export');
  const expected = observations(text);
  expected.splice(11, 0, ...expected.splice(12, 1));
  expect(observations(changed, false)).toEqual(expected);
  expect(changed).not.toMatch(/"(at|overhead|called_at|returned_at)":/);
  await graph.getByText('Undo move').click();
  await expect(mark(13)).toBeFocused();
  await expect(mark(12)).toHaveAttribute('title', /#stream-1: read/);
  expect((await download(page, 'trace-export'))[1]).toEqual(text);
  await mark(13).click();
  await page.keyboard.press('Alt+Shift+ArrowLeft');
  await expect(graph.getByText('Undo move')).toHaveCount(0);
  await page.keyboard.press('Alt+ArrowLeft');
  await expect(mark(12)).toHaveAttribute('title', /#future-1: read/);
  await expect(mark(13)).toHaveAttribute('title', /#stream-1: read/);
  await graph.getByText('Reset order').click();
  await expect(graph.getByText('Undo move')).toHaveCount(0);
  expect((await download(page, 'trace-export'))[1]).toEqual(text);

  // Start the read after the request drop, immediately before the guest write.
  await mark(12).click();
  for (let i = 13; i <= 20; i++) {
    await page.keyboard.press('Alt+ArrowRight');
    await expect(mark(i)).toBeFocused();
  }
  await expect(mark(20)).toHaveAttribute('title', /#stream-1: read/);
  await expect(mark(21)).toHaveAttribute('title', /stream.write/);
  const [, moved] = await download(page, 'trace-export');
  await page.locator('#tab-JSONL').click();
  await page.locator('.trace-run').click();
  await expect(page.locator('.trace-heading [role="status"]')).toHaveText('Replayed');
  expect((await download(page, 'trace-export'))[1]).toEqual(moved);
});

test('Timeline marks a move across a missed poll as conditional', async ({ page }) => {
  await loadExample(page, 'calculator.wasm');
  const text = [
    '{"side":{"Guest":"#task-1"},"effects":[{"Writable":"#stream-1"}],"Export":{"method":"m.run","args":["#stream-1"]}}',
    '{"side":{"Guest":"#task-1"},"WaitableSetPoll":null}',
    '{"side":{"Host":"#stream-1"},"HostWrite":{"items":"[1]"}}',
  ].join('\n');
  await openRecording(page, text);
  await openConsole(page);
  await page.locator('.lane-mark.host').click();
  await expect(page.locator('.move-band.conditional')).toBeVisible();
  await expect(page.locator('.move-band.stable')).toBeVisible();
  await page.keyboard.press('Alt+ArrowLeft');
  await expect(page.locator('.move-hint')).toContainText('Replay may diverge');
  await expect(page.locator('.lane-mark.host')).toHaveAttribute('data-line', '2');
});

test('edit a JSONL hole, continue and undo with the newly recorded result', async ({ page }) => {
  await loadExample(page, 'calculator.wasm');
  const pending = calc.split('\n').slice(0, 2).join('\n').slice(0, -1) + ',"answer":"?"}';
  await openRecording(page, pending);
  const editor = page.getByRole('textbox', { name: 'Edit JSONL' });
  await expect(editor).toHaveValue(pending);
  await expect(page.locator('.json-numbers .chosen')).toHaveText('2');
  await page.keyboard.type('17');
  await expect(editor).toHaveValue(pending.replace('?', '17'));
  await page.locator('wa-button', { hasText: 'Revert' }).click();
  await expect(page.locator('.json-editor')).toHaveValue(/"answer":"\?"/);
  await editor.fill(pending.replace('?', '17'));
  await page.locator('.trace-continue').click();
  await expectCall(page, 'docs:calculator/calculate@0.1.0.eval-expression(add, 1, 2)', 'ok', '17');
  const [, recorded] = await download(page, 'trace-export');
  expect(recorded).not.toContain('"answer"');
  expect(recorded).not.toMatch(/"(at|overhead|called_at|returned_at)":/);
  expect(observations(recorded, false)[2].Ret.ret).toBe('17');
  await page.locator('#tab-JSONL').click();
  await page.locator('.trace-clear').click();
  await expect(page.locator('.console-empty').first()).toBeVisible();
  await page.locator('#tab-JSONL').click();
  await page.locator('.trace-undo').click();
  await expectCall(page, 'docs:calculator/calculate@0.1.0.eval-expression(add, 1, 2)', 'ok', '17');
  const [, restored] = await download(page, 'trace-export');
  expect(restored).toEqual(recorded);
});

test('relaxed replay prompts for a missing answer and keeps the next answer for the next export', async ({ page }) => {
  await loadExample(page, 'calculator.wasm');
  const first = calc.split('\n').filter(line => !line.includes('"Ret"'));
  const second = calc.replaceAll('task-1', 'task-2');
  await openRecording(page, [...first, second].join('\n'));
  await page.locator('.trace-run').click();
  const warning = page.locator('.replay-warning');
  await expect(warning).toContainText('live mock for docs:adder/add@0.1.0.add');
  await expect(importPrompt(page)).toBeVisible();
  await warning.getByRole('button', { name: 'Dismiss replay warning' }).click();
  await expect(warning).toHaveCount(0);
  await answerImport(page, 'docs:adder/add@0.1.0.add(1, 2)', prompt => prompt.locator('input').fill('50'));
  await expect(page.locator('.trace-heading [role="status"]')).toHaveText('Replayed');
  const actual = observations((await download(page, 'trace-export'))[1], false);
  expect(actual.filter(row => row.ExportRet).map(row => row.ExportRet.ret)).toEqual(['50', '3']);
});

test('ask again directly from a replayed console entry', async ({ page }) => {
  await loadExample(page, 'calculator.wasm');
  const timed = calc.split('\n').map((line, i) => ({ ...JSON.parse(line), at: 100 + i, overhead: 0 }));
  await openRecording(page, timed.map(row => JSON.stringify(row)).join('\n'));
  await page.locator('.trace-run').click();
  await page.locator('.log-import .log-menu-trigger').first().click();
  await page.getByRole('menuitem', { name: 'Ask again' }).click();
  await answerImport(page, 'docs:adder/add@0.1.0.add(1, 2)', prompt => prompt.locator('input').fill('50'));
  await expect(page.locator('.replay-warning')).toHaveCount(0);
  await expectCall(page, 'docs:calculator/calculate@0.1.0.eval-expression(add, 1, 2)', 'ok', '50');
  const [, resumed] = await download(page, 'trace-export');
  const rows = resumed.trim().split('\n').map(line => JSON.parse(line));
  expect(rows.slice(0, 2)).toEqual(timed.slice(0, 2));
  expect(JSON.stringify(rows.slice(2))).not.toMatch(/"(at|overhead|called_at|returned_at)":/);
});

test('a pending resource method survives a JSONL round trip', async ({ page }) => {
  await loadExample(page, 'resource.wasm');
  await call(funcCard(page, 'test-imports'));
  await expect(importPrompt(page)).toBeVisible();
  const [, text] = await download(page, 'trace-export');
  expect(observations(text, false).at(-1).answer).toBe('?');
  expect(text).not.toMatch(/"(at|overhead|called_at|returned_at)":/);
  await page.locator('#tab-JSONL').click();
  await expect(page.locator('.json-editor')).toHaveValue(/"answer":"\?"/);
  await openRecording(page, text);
  await page.locator('.trace-continue').click();
  await answerImport(page, 'imports/y.get-a(#borrow-y-1)', s32('10'));
  await expect(page.locator('.console-log')).toContainText('set-a');
});

test('replay updates import arguments and guest drops by default and remembers opting out', async ({ page }) => {
  await loadExample(page, 'wasi_http_p3.wasm');
  const text = readFileSync('tests/fixtures/async/http.trace', 'utf8');
  const edited = text.replace('"args":["#request-1"]', '"args":["#req"]').replace('"Bind":"#request-1"', '"Bind":"#req"');
  await openRecording(page, edited);
  await page.locator('.trace-run').click();
  await expect(page.locator('.trace-heading [role="status"]')).toHaveText('Replayed');
  await expect(page.locator('.console-log')).toContainText('ok(#response-1)');
  const [, updated] = await download(page, 'trace-export');
  expect(updated.trim()).toEqual(text.replaceAll('request-1', 'req').trim());

  await openRecording(page, edited.replace('get-path-with-query', 'wrong-method'));
  await page.locator('.trace-run').click();
  await answerImport(page, 'wasi:http/types/request@0.3.2.get-path-with-query(#borrow-req)');
  await expect(page.locator('.trace-heading [role="status"]')).toHaveText('Replayed');
  const resumed = observations((await download(page, 'trace-export'))[1], false);
  expect(resumed[1].Call.args).toEqual(['#borrow-req']);
  expect(resumed[3].Call.method).toContain('get-path-with-query');
  expect(resumed.some(row => row.ExportRet?.ret === 'ok(#response-1)')).toBe(true);
  expect(resumed.filter(row => 'HostReadableDrop' in row || 'HostWritableDrop' in row).map(row => row.side.Host).sort())
    .toEqual(['#future-1', '#future-2', '#stream-1']);

  await strictReplay(page);
  await page.reload();
  await loadExample(page, 'wasi_http_p3.wasm');
  await openRecording(page, edited);
  await page.locator('.trace-run').click();
  await expect(page.locator('.trace-problem')).toContainText('#borrow-request-1');
});

test('a changed result shows the observed return and keeps the input available for repair', async ({ page }) => {
  await loadExample(page, 'calculator.wasm');
  await strictReplay(page);
  await openRecording(page, calc.replace('"ret":"3"', '"ret":"7"'));
  await page.locator('.trace-run').click();
  await expect(page.locator('.trace-problem')).toContainText('ExportRet');
  await expect(page.locator('#tab-JSONL')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('.json-editor')).toHaveValue(/"ExportRet":{"ret":"7"}/);
  await page.getByRole('button', { name: 'Show input' }).click();
  await expect(page.locator('.json-editor')).toHaveValue(/"ExportRet":{"ret":"3"}/);

  await openConsole(page);
  await page.locator('.activity-toggle').click();
  await page.locator('.trace-run').click();
  await expect(page.locator('.trace-problem')).toContainText('ExportRet');
  await expect(page.locator('trace-activity')).toBeHidden();
  await expect(page.locator('.console-log > .log-observation').last()).toContainText('7');
  await expect(page.locator('.console-log [aria-current="true"]')).toHaveCount(0);
});

test('a divergent Timeline replay ends all three views at the observed event', async ({ page }) => {
  await loadExample(page, 'wasi_http_p3.wasm');
  await strictReplay(page);
  const trace = readFileSync('tests/fixtures/async/http.trace', 'utf8');
  await openRecording(page, trace.replace('routes: GET', 'edited: GET'));
  await openConsole(page);
  // A read collected before the guest exits must still check the actual bytes.
  const mark = (line: number) => page.locator(`.lane-mark.host[data-line="${line}"]`);
  await mark(30).click();
  for (const line of [29, 28]) {
    await page.keyboard.press('Alt+ArrowLeft');
    await expect(mark(line)).toBeFocused();
  }
  await page.locator('.trace-run').click();
  await expect(page.locator('.trace-problem')).toContainText('L28:');
  await expect(page.locator('.trace-problem')).toContainText('HostDone');
  await expect(page.locator('#tab-Console')).toHaveAttribute('aria-selected', 'true');
  const rows = page.locator('.console-log > .log-observation');
  await expect(rows).toHaveCount(28);
  await expect(rows.last()).toContainText('routes: GET');
  await expect(rows.last()).toBeInViewport();
  await expect(page.locator('.console-log [aria-current="true"]')).toHaveCount(0);
  await expect(page.locator('.console-log')).not.toContainText('ok(#response-1)');
  await expect(mark(28)).toBeInViewport();
  await expect(page.locator('.lane-mark[data-line="29"]')).toHaveCount(0);
  await page.locator('#tab-JSONL').click();
  const text = await page.locator('.json-editor').inputValue();
  const events = observations(text, false);
  expect(events).toHaveLength(28);
  expect(events.at(-1).HostDone.items).toContain('routes: GET');
  expect((await download(page, 'trace-export'))[1]).toBe(text);
  await openConsole(page);
  await expect(rows).toHaveCount(28);
  await page.getByRole('button', { name: 'Show input' }).click();
  await expect(rows).toHaveCount(33);
  const dialog = await consoleSettings(page);
  await dialog.locator('.console-ignore-args [part="control"]').click();
  await dialog.getByRole('button', { name: 'Close' }).click();
  await page.locator('.trace-run').click();
  await expect(page.locator('.trace-heading [role="status"]')).toHaveText('Replayed');
  const replayed = observations((await download(page, 'trace-export'))[1], false);
  await expect(page.locator('.replay-warning')).toHaveCount(0);
  expect(replayed).toHaveLength(33);
  expect(replayed[27].HostDone.items).toContain('routes: GET');
  // After the payload mismatch relaxed replay can close the reader later.
  expect(replayed.slice(28)).toContainEqual({ side: { Host: '#stream-1' }, HostReadableDrop: null });
  expect(replayed.filter(row => row.side.Guest)).toEqual(observations(trace).filter(row => row.side.Guest));
});

test('relaxed replay never skips a method on a borrowed object to reuse a later answer', async ({ page }) => {
  await uploadFixture(page, 'proxy-run/guest.wasm');
  const source = readFileSync('tests/fixtures/proxy-run/lend.trace', 'utf8').replaceAll(', label: none', '');
  const [first, second] = [source.split('\n').slice(0, 9), source.split('\n').slice(9)];
  // The guest calls add before get. The second counter is independent.
  await openRecording(page, first.join('\n').replace('.add"', '.other"') + '\n' + second.join('\n').replaceAll('#borrow-c', '#borrow-d'));
  await page.locator('.trace-run').click();
  await answerImport(page, 'test:host/types/counter@0.1.0.get(#borrow-c)', prompt => prompt.locator('input').fill('42'));
  await expect(page.locator('.trace-heading [role="status"]')).toHaveText('Replayed');
  const actual = observations((await download(page, 'trace-export'))[1], false);
  expect(actual.filter(row => row.ExportRet).map(row => row.ExportRet.ret)).toEqual(['[42, 0, 0, 0]', '[8, 0, 0, 0]']);
});

test('replay a proxy recording and inspect its original timing', async ({ page }) => {
  await uploadFixture(page, 'proxy-run/guest.wasm');
  const text = readFileSync('tests/fixtures/proxy-run/record.trace', 'utf8');
  await openRecording(page, text);
  await page.locator('.trace-run').click();
  await expect(page.locator('.log-timing-toggle').first()).toBeVisible();
  const [, actual] = await download(page, 'trace-export');
  expect(actual.trim()).toEqual(text.trim());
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
    panel.trace = { ...panel.trace!, durationNs: () => 500_000 };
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
  await expect(activity.locator('.activity-detail')).toHaveText('Awaiting result');
  const line = await activity.locator('.lane-mark.chosen').first().getAttribute('data-line');
  await activity.locator('.lane-mark.chosen').first().click();
  await expect(pane.locator('.console-log [aria-current="true"]')).toContainText('get-a');
  await expect(activity.locator('.activity-tools')).not.toContainText('get-a');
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
  await expect(activity.locator('.activity-detail')).toBeEmpty();
  await expect(activity.locator('.lane-tick.chosen')).toContainText('Call');
  await expect(activity.locator('.activity-detail')).not.toContainText('Host ');
  await expect(activity.getByRole('button', { name: 'Timing' })).toHaveCount(0);
  await expect(activity.locator('.lane-mark.chosen').first()).toHaveAttribute('data-line', line!);
  await pane.getByRole('tab', { name: 'JSONL' }).click();
  await expect(pane.locator('.json-numbers .chosen')).toHaveText(line!);
  await expect(pane.locator('.json-editor')).toBeEditable();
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
    '{"side":{"Guest":"#task-1"},"Read":{"end":"#stream-1","len":1,"result":"Blocked"},"at":9007199254740994}',
    '{"side":{"Host":"#stream-1"},"HostWrite":{"items":"[42]"},"at":9007199254740996}',
  ].join('\n'));
  await pane.locator('input[type=file]').setInputFiles({ name: 'test.jsonl', mimeType: 'application/jsonl', buffer });
  await expect(pane.locator('.trace-problem')).toContainText('L2');
  await openConsole(page);
  await expect(pane.locator('.log-observation code')).toHaveText([
    '#task-1: test.run()', '#task-1: stream.read #stream-1 1 -> blocked', 'host #stream-1: write [42]',
  ]);
  await expect(pane.locator('.console-log .log-line')).toHaveText(['1', '3', '4']);
  await pane.locator('.log-observation').last().click();
  await expect(pane.locator('.lane-mark.chosen')).toHaveAttribute('data-line', '4');
  await expect(pane.locator('.console-log .log-note')).toContainText('Skipped 1 invalid line. L2');
  await expect(pane.locator('.console-log')).toContainText('host #stream-1: write [42]');
  await expect(pane.locator('.lane-join')).toHaveCount(1);
  await expect(pane.locator('.lane-span.read')).toHaveText('Read blocked');
  await pane.locator('.lane-mark.shared').click();
  await expect(pane.locator('.activity-detail')).toContainText('+1 ns');
  await expect(pane.locator('.console-log [aria-current="true"]')).toContainText('stream.read #stream-1');
  await pane.getByRole('button', { name: 'Zoom in' }).click();
  await pane.getByRole('tab', { name: 'JSONL' }).click();
  const editor = pane.locator('.json-editor');
  await expect(editor).toHaveValue(buffer.toString());
  await expect(pane.locator('.json-numbers .invalid')).toHaveText('2');
  const selected = pane.locator('.json-numbers .chosen');
  await expect(selected).toHaveText('3');
  await editor.press('ArrowDown');
  await expect(selected).toHaveText('4');
  await expect(editor).toBeFocused();
  await pane.getByRole('button', { name: 'Back to live' }).click();
  await expect(editor).toHaveValue('');
  await expect(editor).toBeEditable();
  await openConsole(page);
  await expect(pane.locator('trace-activity')).toBeHidden();
});
