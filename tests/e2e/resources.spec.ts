import { observations } from '../recording';
import { expect, Page, test } from '@playwright/test';
import {
  applyImports, arg, call, callEntries, choices, choose, expectCall, fate, funcCard, loadExample, picker, resource, row, rows, download, Y,
} from './helpers';

test.beforeEach(async ({ page }) => {
  await loadExample(page, 'resource.wasm');
  await expect(page.locator('.resource-pane')).toBeHidden();
  // Resource sections start collapsed.
  for (const section of await page.locator('wa-details.resource').all()) {
    await expect(section).not.toHaveAttribute('open');
    await section.locator('.section-summary').click();
  }
});

function worldFunc(page: Page, name: string) {
  return funcCard(page.locator('wa-details.interface').first().locator(':scope > .func-grid'), name);
}

async function construct(page: Page, resourceName: string, value: string) {
  const ctor = funcCard(resource(page, resourceName), 'constructor');
  await arg(ctor, 0).locator('input').fill(value);
  await call(ctor);
}

test('owned arguments are moved and returned resources get fresh labels', async ({ page }) => {
  await construct(page, 'x', '5');
  await expectCall(page, 'new exports/x(5)', 'ok', '#x-1');
  const pane = page.locator('.resource-pane');
  await expect(pane).toBeVisible();
  const forms = (await page.locator('.component-pane').boundingBox())!;
  const table = (await pane.boundingBox())!;
  expect(table.y).toBeCloseTo(forms.y);
  expect(table.x).toBeGreaterThanOrEqual(forms.x + forms.width);
  await expect(pane).toContainText('x-1');

  // The picker lists live instances only.
  const add = funcCard(resource(page, 'x'), 'add');
  const instances = picker(arg(add, 0));
  await expect(choices(instances)).toHaveText(['#x-1']);
  await choose(instances, 'x-1');
  await arg(add, 1).locator('input').fill('1');
  await call(add);

  // The result is a new instance, with a label Γ never gave before; the moved one stays.
  await expectCall(page, 'exports/x.add(#x-1, 1)', 'ok', '#x-2');
  await expect(rows(page)).toHaveCount(2);
  await expect(row(page, 'x-1').locator('wa-tag')).toHaveText('moved');
  await expect(fate(row(page, 'x-1'))).toHaveText('→ moved into exports/x.add(#x-1, 1)');
  // A guest resource the UI holds is bound in Γ; its type says whose it is.
  await expect(row(page, 'x-2').locator('wa-tag')).toHaveText('bound');
  await expect(row(page, 'x-2').locator('.instance-holders')).toHaveText('held by you');
  await expect(row(page, 'x-2').locator('.instance-type')).toHaveText('x · guest');
  await expect(row(page, 'x-2').locator('.instance-type')).toHaveAttribute('title', /^guest's exports\.x · identity \d+$/);
  await expect(row(page, 'x-2').locator(':scope > td.history > .instance-origin')).toHaveText('exports/x.add(#x-1, 1)');

  // Methods take the instance as `self`.
  const getA = funcCard(resource(page, 'x'), 'get-a');
  await expect(choices(picker(arg(getA, 0)))).toHaveText(['#x-2']);
  await choose(picker(arg(getA, 0)), 'x-2');
  await call(getA);
  await expectCall(page, 'exports/x.get-a(#borrow-x-2)', 'ok', '6');

  const consume = worldFunc(page, 'consume');
  await choose(picker(arg(consume, 0)), 'x-2');
  await call(consume);
  await expectCall(page, 'exports.consume(#x-2)', 'ok', '');
  await expect(row(page, 'x-2')).toHaveClass(/\bdead\b/);
  await expect(row(page, 'x-2').locator('wa-tag')).toHaveText('moved');
  await expect(fate(row(page, 'x-2'))).toHaveText('→ moved into exports.consume(#x-2)');

  // A selection that was moved blocks the call.
  const entries = await callEntries(page).count();
  await call(getA);
  await expect(arg(getA, 0).locator('.field-error')).toHaveText('#x-2 was moved into exports.consume(#x-2)');
  await expect(callEntries(page)).toHaveCount(entries);
});

test('borrowed arguments stay live, and Drop runs the destructor', async ({ page }) => {
  await construct(page, 'z', '2');
  await construct(page, 'z', '3');
  await expect(rows(page)).toHaveCount(2);

  const add = worldFunc(page, 'add');
  await choose(picker(arg(add, 0)), 'z-1');
  await choose(picker(arg(add, 1)), 'z-2');
  await call(add);
  await expectCall(page, 'exports.add(#borrow-z-1, #borrow-z-2)', 'ok', '#z-3');
  await expect(row(page, 'z-1')).not.toHaveClass(/\bdead\b/);
  await expect(row(page, 'z-2')).not.toHaveClass(/\bdead\b/);
  const getA = funcCard(resource(page, 'z'), 'get-a');
  await choose(picker(arg(getA, 0)), 'z-3');
  await call(getA);
  await expectCall(page, 'exports/z.get-a(#borrow-z-3)', 'ok', '5');

  // The component counts destructor calls.
  const numDropped = funcCard(resource(page, 'z'), 'num-dropped');
  await call(numDropped);
  const count = callEntries(page).last().locator('[data-event="ExportRet"] code');
  const before = Number((await count.innerText()).split(': ')[1]);
  await row(page, 'z-1').locator('wa-button', { hasText: 'Drop' }).click();
  await expect(callEntries(page).last().locator('[data-event="HostDrop"] code')).toHaveText(/^#task-\d+: drop #z-1$/);
  await expect(row(page, 'z-1').locator('wa-tag')).toHaveText('dropped');
  await call(numDropped);
  await expect(count).toHaveText(new RegExp(`^host #task-\\d+: ${before + 1}$`));

  await row(page, 'z-1').locator('wa-button', { hasText: 'Dismiss' }).click();
  await expect(row(page, 'z-1')).toHaveCount(0);
});

test('labels are numbered per resource name, and Clear ended removes ended rows', async ({ page }) => {
  await construct(page, 'x', '5');
  await row(page, 'x-1').locator('wa-button', { hasText: 'Drop' }).click();
  await expect(callEntries(page).last().locator('[data-event="HostDrop"] code')).toHaveText(/^#task-\d+: drop #x-1$/);
  // The first z gets its own number even after the guest dropped an x.
  await construct(page, 'z', '2');
  await expectCall(page, 'new exports/z(2)', 'ok', '#z-1');
  await expect(row(page, 'x-1').locator('wa-tag')).toHaveText('dropped');

  // The id opens the instance's methods; picking one selects it as `self`, expanding its section.
  await resource(page, 'z').locator('.section-summary').click();
  await expect(resource(page, 'z')).not.toHaveAttribute('open');
  await row(page, 'z-1').locator('button.instance-id').click();
  await page.locator('wa-dropdown-item', { hasText: 'get-a' }).click();
  const getA = funcCard(resource(page, 'z'), 'get-a');
  await expect(getA).toBeInViewport();
  await expect(picker(arg(getA, 0))).toHaveJSProperty('value', 'z-1');
  await call(getA);
  await expectCall(page, 'exports/z.get-a(#borrow-z-1)', 'ok', '2');

  // A method hidden by the search of the exports clears the search to show its card.
  const search = page.locator('.exports-toolbar wa-input input');
  await search.fill('num-dropped');
  await expect(getA).toBeHidden();
  await row(page, 'z-1').locator('button.instance-id').click();
  await page.locator('wa-dropdown-item', { hasText: 'get-a' }).click();
  await expect(search).toHaveValue('');
  await expect(getA).toBeInViewport();

  await construct(page, 'z', '3');
  await row(page, 'z-2').locator('wa-button', { hasText: 'Drop' }).click();
  await expect(page.locator('resource-table .panel-title')).toContainText('1 bound · 2 ended');
  await page.locator('resource-table wa-button', { hasText: 'Clear ended' }).click();
  await expect(rows(page)).toHaveCount(1);
  await expect(row(page, 'z-1')).toBeVisible();
});

test('resources the host hands to the guest are tracked until the guest drops or moves them, and Save records them', async ({ page }) => {
  await applyImports(page, { imports: Y });
  await call(worldFunc(page, 'test-imports'));
  await expectCall(page, 'exports.test-imports()', 'ok', 'ok');
  await expect(rows(page)).toHaveCount(6);
  await expect(rows(page).locator('wa-tag')).toHaveText(['moved', 'dropped', 'moved', 'moved', 'dropped', 'dropped']);
  await expect(row(page, 'y-1').locator(':scope > td.history > .instance-origin')).toHaveText('new imports/y(10)');
  await expect(fate(row(page, 'y-1'))).toHaveText('→ moved into imports/y.add(#y-1, 10)');
  await expect(row(page, 'y-2').locator(':scope > td.history > .instance-origin')).toHaveText('imports/y.add(#y-1, 10)');
  await expect(fate(row(page, 'y-2'))).toHaveText('→ dropped by the guest');
  // Save records the answers of imports implemented in JavaScript, so the CLI replays them
  // without it.
  const [, text] = await download(page, 'trace-export');
  const recording = observations(text);
  expect(recording.filter(row => row.Ret).slice(0, 5).map(row => row.Ret.ret)).toEqual(['#y-1', '10', null, '20', '#y-2']);
  expect(recording.at(-1).ExportRet.ret).toBe('ok');
});

test('Random picks a live instance for a resource argument', async ({ page }) => {
  await construct(page, 'kebab-case', '7');
  await call(funcCard(resource(page, 'kebab-case'), 'take-owned'), 'Random');
  await expectCall(page, 'exports/kebab-case.take-owned(#kebab-case-1)', 'ok', '7');
  await expect(row(page, 'kebab-case-1').locator('wa-tag')).toHaveText('moved');
});
