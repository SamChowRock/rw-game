import assert from 'node:assert/strict';
import { realpath } from 'node:fs/promises';
import test from 'node:test';
import { context } from 'esbuild';
import { chromium, errors } from 'playwright-core';
import { depart, newWorld } from '../../src/world/harbor.ts';
import { readPilotIntro } from './pilot-intro.ts';

test('game commands, text editing and the title menu coexist with Vimium', { timeout: 60000 }, async t => {
  assert.ok(process.env.VIMIUM_DIR, 'Set VIMIUM_DIR to the unpacked Vimium extension directory.');
  const extension = await realpath(process.env.VIMIUM_DIR);
  const server = await context({});
  t.after(() => server.dispose());
  const { port } = await server.serve({ host: '127.0.0.1', port: 0, servedir: 'dist' });
  const browser = await chromium.launchPersistentContext('', {
    channel: 'chromium', executablePath: process.env.CHROME_PATH, viewport: { width: 1440, height: 900 },
    ignoreDefaultArgs: ['--disable-extensions'],
    args: ['--disable-extensions-except=' + extension, '--load-extension=' + extension],
  });
  t.after(() => browser.close());
  if (!browser.serviceWorkers().length) await browser.waitForEvent('serviceworker', { timeout: 10000 });
  const page = await browser.newPage();
  page.setDefaultTimeout(5000);
  await page.goto('http://127.0.0.1:' + port);
  await page.bringToFront();
  await page.locator('#choose-game:enabled').waitFor();
  const hints = page.locator('.vimiumHintMarker').first();
  // A fresh profile can open the tab before Vimium has finished registering
  // its shortcuts. Retry only this extension readiness check on the title page.
  const showHints = async () => {
    await page.keyboard.press('f');
    await hints.waitFor();
  };
  try {
    await showHints();
  } catch (error) {
    if (!(error instanceof errors.TimeoutError)) throw error;
    await page.reload();
    await page.locator('#choose-game:enabled').waitFor();
    await showHints();
  }
  await page.keyboard.press('Escape');
  await hints.waitFor({ state: 'hidden' });
  await page.click('#choose-game');
  await page.click('#start-game');
  await page.locator('#scene[data-phase="port"]').waitFor();
  await readPilotIntro(page);

  const atlas = page.locator('#atlas-dialog');
  await page.keyboard.press('f');
  await page.keyboard.down('m');
  await page.keyboard.down('m');
  await page.keyboard.up('m');
  await atlas.waitFor();
  await page.click('#zoom-in');
  await page.keyboard.press('m');
  await atlas.waitFor({ state: 'hidden' });
  await page.keyboard.press('m');
  await page.selectOption('#atlas-place', '西湾邮埠');
  await page.click('#marker-name');
  await page.keyboard.type('fm');
  assert.equal(await page.locator('#marker-name').inputValue(), 'fm');
  await page.click('#atlas-close');
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'station-close');
  await page.keyboard.press('Enter');
  await page.locator('#station-panel').waitFor({ state: 'hidden' });
  await page.click('#leave');
  await page.locator('#start-screen').waitFor();
  await showHints();
  await page.keyboard.press('Escape');

  // An island save puts a flag boat within reach after casting off.
  const save = newWorld('normal');
  depart(save);
  save.progress.visited.push('潮门湾');
  save.progress.tutorial = true;
  save.progress.sunMs = 285000;
  Object.assign(save.ship, {
    phase: 'ashore', region: '潮门湾', berth: '青帆集', latch: '青帆集',
    point: [440, 2600], heading: 0, anchorUntil: 90000, seed: 22,
  });
  save.ship.voyage.passage = {
    random: 123, remaining: 2000, bag: [], recent: ['fisher'],
    active: [{ kind: 'fisher', point: [560, 2570], expiresAt: 45000 }],
  };
  save.ship.voyage.requests = {offer:{point:[560,2570],until:45000,job:{kind:'tow'}}};
  await page.evaluate(world => localStorage.setItem('fog-harbor-world-v1', JSON.stringify(world)), save);
  await page.reload();
  await page.click('#continue-game:enabled');
  await page.getByRole('button', { name: '返回船上', exact: true }).click();
  await page.getByRole('button', { name: '离岸续航', exact: true }).click();
  await page.keyboard.press('l');
  assert.equal(await page.getAttribute('#bow-lamp','aria-pressed'),'false');
  await page.keyboard.press('l');
  assert.equal(await page.getAttribute('#bow-lamp','aria-pressed'),'true');
  await page.keyboard.press('h');
  assert.equal(await page.innerText('#instruments-label'),'常显仪表');
  await page.keyboard.press('h');
  assert.equal(await page.innerText('#instruments-label'),'自动仪表');
  await page.keyboard.down('ArrowRight');
  await page.locator('#passage-use').waitFor({ timeout: 16000 });
  await page.keyboard.up('ArrowRight');
  await page.keyboard.press('f');
  await page.locator('#passage-cue').waitFor({ state: 'hidden' });
  assert.match(await page.locator('#feedback').innerText(), /收起蓝旗/);
  await page.keyboard.press('g');
  assert.equal(await page.innerText('#order-title'),'拖带商船');
  await page.keyboard.press('b');
  await page.locator('#backpack-dialog').waitFor();
  assert.equal(await page.locator('#bag-items [data-gear=sailfish] .gear-quantity').innerText(), '×3');
  await page.keyboard.press('f');
  await page.keyboard.press('b');
  await page.locator('#backpack-dialog').waitFor({ state: 'hidden' });
  await page.keyboard.press('m');
  await atlas.waitFor();
  await page.keyboard.press('Enter');
  await atlas.waitFor({ state: 'hidden' });
});
