import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// The design prototype also has to work as a standalone download.
const prototype = pathToFileURL(resolve('docs/p3-trace.html')).href;

test('line detail follows an operation across intervening events', async ({ page }) => {
  await page.goto(prototype);
  const inspector = page.locator('aside');
  const line = inspector.getByRole('heading', { level: 2 });
  await expect(line).toHaveText('#task-1: callback #subtask-4 -> ()');
  await inspector.getByRole('button', { name: /^Call at L8 / }).click();
  await expect(line).toHaveText('#task-1: #subtask-4 = wasi:clocks/monotonic-clock@0.3.2.wait-for(250000000)');
  await inspector.getByRole('button', { name: /^Result at L13 / }).click();
  await expect(inspector.locator('.badge')).toHaveText('Line 13');

  await page.locator('#search').fill('host #future-1: read 1');
  await expect(line).toHaveText('host #future-1: read 1');
  await inspector.getByRole('button', { name: /^Completion at L32 / }).click();
  await expect(line).toHaveText('host #future-1: done [ok(none)]');

  await page.selectOption('#sample', 'overlap');
  await expect(line).toHaveText('#task-1: waitable-set.wait -> #subtask-2 -> 1010');
  await inspector.getByRole('button', { name: /^Call at L4 / }).click();
  await expect(line).toHaveText('#task-1: #subtask-2 = test:p3/host.get(101)');
  await page.selectOption('#sample', 'drop');
  await expect(inspector).toContainText('This drop must follow all 8 earlier export returns.');

  await page.locator('#file').setInputFiles('tests/fixtures/async/wait.trace');
  await expect(page.locator('#fileName')).toHaveText('wait.trace');
  await expect(page.locator('#alert')).toBeEmpty();
  await page.locator('#search').fill('waitable-set.wait [#set-1]');
  await inspector.getByRole('button', { name: /^Delivery at L11 / }).click();
  await expect(line).toContainText('waitable-set.wait -> @0:1');
  await expect(inspector.getByRole('button', { name: /^Wait entry at L10 / })).toBeVisible();
});

test('edit host order while keeping the recording intact', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(prototype);
  const mark = (line: number) => page.locator(`.mark[title^="L${line} ·"]`).first();
  const saveSchedule = async () => {
    const downloading = page.waitForEvent('download');
    await page.locator('#save').click();
    return readFile(await (await downloading).path(), 'utf8');
  };
  const schedule = page.locator('#schedule');
  await expect(schedule).toHaveText('Recorded order');
  const recording = await saveSchedule();
  const inspector = page.locator('aside');
  await expect(inspector).toContainText('252.508 ms');
  await expect(inspector).toContainText('71.500 µs – 120.584 µs');
  await mark(31).click();
  await expect(page.locator('#orderNote')).toContainText('Recorded order after L30 and before L32');
  await expect(page.locator('.range.stable')).toBeVisible();
  await expect(page.locator('.range.conditional:visible')).toHaveCount(1);

  // L19 hands the end to the host. L43 observes its result.
  await mark(31).dragTo(mark(18));
  await expect(schedule).toHaveText('Recorded order');
  await mark(33).dragTo(mark(43));
  await expect(schedule).toHaveText('Recorded order');
  await mark(33).dragTo(mark(39));
  await expect(page.locator('.elapsed')).toHaveCount(0);
  await expect(schedule).toHaveText('Edited order');
  await expect(page.locator('#editNote')).toHaveClass(/warn/);
  const text = await saveSchedule();
  const edited = text.trim().split('\n').map(line => JSON.parse(line));
  await page.locator('#source').click();
  const original = await page.locator('.row span:last-child').allTextContents();
  expect(original).toHaveLength(44);
  expect(recording).toBe(original.join('\n') + '\n');
  expect(JSON.parse(original[12]).returned_at).toEqual(253255166);
  const expected = original.map(line => {
    const event = JSON.parse(line);
    for (const key of ['at', 'overhead', 'called_at', 'returned_at']) delete event[key];
    return event;
  });
  const moved = expected.splice(32, 1);
  expected.splice(38, 0, ...moved);
  expect(edited).toEqual(expected);

  await page.locator('#lanes').click();
  await page.locator('#undo').click();
  await expect(schedule).toHaveText('Recorded order');
  await expect(page.locator('.elapsed').first()).toBeVisible();
  // The prototype cannot verify when these host operations will run.
  await mark(33).press('Alt+ArrowRight');
  await expect(schedule).toHaveText('Edited order');
  await expect(page.locator('#editNote')).toHaveClass(/warn/);
  // Crossing the earlier poll miss at L25 may change what the guest sees.
  await mark(31).dragTo(mark(24));
  await expect(page.locator('#editNote')).toContainText('Replay may diverge');
  await expect(page.locator('#save')).toBeEnabled();
  await mark(33).dragTo(mark(39));
  await expect(page.locator('#editNote')).toHaveClass(/warn/);
  await page.locator('#reset').click();
  await expect(schedule).toHaveText('Recorded order');
  expect(await saveSchedule()).toBe(recording);
});

test('cancel a drag or move a single stream event', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(prototype);
  const read = page.locator('.mark[title^="L31 ·"]');
  const earlier = page.locator('.mark[title^="L30 ·"]').first();
  await read.hover();
  await page.mouse.down();
  await earlier.hover();
  await expect(page.locator('.caret.conditional')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(page.locator('.caret')).toHaveCount(0);
  await expect(page.locator('#reset')).toBeDisabled();

  // L31 can move earlier alone, but cannot pass its completion on L32.
  await read.press('Alt+ArrowRight');
  await expect(page.locator('#reset')).toBeDisabled();
  await read.press('Alt+ArrowLeft');
  const columns = await page.locator('.tick').allTextContents();
  expect(columns.slice(28, 33)).toEqual(['29', '31', '30', '32', '33']);
});
