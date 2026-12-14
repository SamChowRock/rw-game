import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { chromium, type Locator } from 'playwright-core';
import { portLocation, regions } from '../../src/world/atlas.ts';
import { arrive, newWorld } from '../../src/world/harbor.ts';
import type { World } from '../../src/world/types.ts';
import { readPilotIntro } from './pilot-intro.ts';

function arrowState(target: Locator) {
  return target.evaluate(button => {
    const arrow = getComputedStyle(button, '::before');
    const visible = !['none', 'normal'].includes(arrow.content)
      && arrow.display !== 'none' && arrow.visibility === 'visible';
    return { visible, animated: arrow.animationName !== 'none' };
  });
}

async function openGame(t: TestContext, world?: World) {
  const browser = await chromium.launch({ channel: 'chrome', executablePath: process.env.CHROME_PATH });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, reducedMotion: 'no-preference' });
  page.setDefaultTimeout(5000);
  await page.goto(new URL('../../dist/index.html', import.meta.url).href);
  if (world) {
    await page.evaluate(save => localStorage.setItem('fog-harbor-world-v1', JSON.stringify(save)), world);
    await page.reload();
    await page.click('#continue-game:enabled');
  }
  return page;
}

test('首港导览逐页指向船况、港务所、海图和背包，完成前锁定其他操作', async t => {
  const page = await openGame(t);
  await page.click('#choose-game');
  await page.click('#start-game');
  const intro = page.locator('#quest-dialog[data-kind="intro"]');
  await intro.waitFor();
  assert.equal(await page.locator('#quest-page').innerText(), '1 / 5');
  assert.ok(await intro.evaluate(dialog => dialog.matches(':modal')));
  for (const [id, label, shortcut] of [
    ['ship-readings', '船体', 'p'],
    ['station-toggle', '港务所', 'j'],
    ['map-toggle', '海图', 'm'],
    ['open-outfit', '背包', 'b'],
  ]) {
    await intro.getByRole('button', { name: '下一步', exact: true }).click();
    assert.equal(await intro.getAttribute('data-tour-target'), id);
    assert.ok((await intro.innerText()).includes(label));
    const target = page.locator('.pilot-target');
    assert.equal(await target.count(), 1);
    assert.equal(await target.getAttribute('id'), id);
    const visible = await target.evaluate(element => {
      const highlighted = element.getBoundingClientRect();
      const speech = document.getElementById('quest-dialog')!.getBoundingClientRect();
      return highlighted.width > 0 && highlighted.height > 0
        && highlighted.left >= 0 && highlighted.top >= 0
        && highlighted.right <= innerWidth && highlighted.bottom <= innerHeight
        && (highlighted.right <= speech.left || highlighted.left >= speech.right
          || highlighted.bottom <= speech.top || highlighted.top >= speech.bottom);
    });
    assert.ok(visible, label + '完整显示在对话框外');
    await page.keyboard.press(shortcut);
    await page.keyboard.press('Escape');
    assert.ok(await intro.isVisible());
    assert.equal(await intro.getAttribute('data-tour-target'), id);
    assert.ok(await page.locator('#backpack-dialog').isHidden());
    assert.ok(await page.locator('#atlas-dialog').isHidden());
  }
  await intro.getByRole('button', { name: '去领任务' }).click();
  await intro.waitFor({ state: 'hidden' });
  assert.equal(await page.locator('.pilot-target').count(), 0);
  assert.ok(await page.locator('#quest-action').isVisible());
  assert.match(await page.locator('#quest-state').innerText(), /可领取/);
});

test('桌面收起港务所时箭头指向打开任务入口，点开即消失并可按回车领取', async t => {
  const page = await openGame(t);
  await page.click('#choose-game');
  await page.click('#start-game');

  const dialog = page.locator('#quest-dialog');
  const intro = page.locator('#quest-dialog[data-kind="intro"]');
  const next = page.locator('#quest-next');
  await intro.waitFor();
  assert.match(await intro.innerText(), /我就是你的引航员/);
  await page.keyboard.press('Escape');
  assert.ok(await intro.isVisible(), '初见对话要逐页读完');
  await next.click();
  assert.doesNotMatch(await intro.innerText(), /我就是你的引航员/);
  await page.reload();
  await page.click('#continue-game:enabled');
  await intro.waitFor();
  assert.match(await intro.innerText(), /我就是你的引航员/, '未读完续档从第一段开始');
  await readPilotIntro(page);

  const accept = page.locator('#quest-action');
  await accept.waitFor();
  assert.match(await page.locator('#quest-state').innerText(), /可领取/, '引航员把玩家带到任务卡，由玩家接单');
  await page.reload();
  await page.click('#continue-game:enabled');
  await accept.waitFor();
  assert.ok(await dialog.isHidden(), '初见对话读完后续档免重播');
  assert.match(await accept.innerText(), /湾口试航/);
  // Check that the entire button is exposed before Playwright can scroll it into view.
  const exposed = await accept.evaluate(button => {
    const rect = button.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    return [rect.top + 2, rect.bottom - 2].every(y => button.contains(document.elementFromPoint(x, y)));
  });
  assert.ok(exposed, '领取按钮应完整显示在港务所首屏');
  const tracker = page.locator('#quest-track');
  assert.equal((await arrowState(accept)).visible, false, '领取按钮不显示引导箭头');
  assert.equal((await arrowState(tracker)).visible, false, '港务所展开时入口不显示箭头');
  await page.click('#station-services');
  assert.equal((await arrowState(tracker)).visible, false, '切换到港口整备时入口也不显示箭头');
  await page.click('#station-close');
  await page.locator('#station-panel').waitFor({ state: 'hidden' });

  assert.match(await tracker.innerText(), /湾口试航/);
  assert.match(await tracker.innerText(), /打开任务/);
  assert.deepEqual(await arrowState(tracker), { visible: true, animated: true });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  assert.deepEqual(await arrowState(tracker), { visible: true, animated: false });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.click('#action');
  await page.locator('#departure-dialog').waitFor();
  assert.equal((await arrowState(page.locator('#depart-with-quest'))).visible, false, '出航提醒不显示领取箭头');
  assert.equal((await arrowState(tracker)).visible, false, '出航提醒打开时收起背景箭头');
  await page.getByRole('button', { name: '返回任务卡' }).click();
  await page.click('#station-close');
  await tracker.click();
  assert.equal((await arrowState(tracker)).visible, false, '点开任务后箭头立即消失');
  assert.ok(await accept.evaluate(button => button === document.activeElement), '追踪入口应把焦点交给领取按钮');
  await page.keyboard.press('Enter');
  await dialog.waitFor();
  assert.match(await dialog.innerText(), /湾口试航/);
  assert.match(await dialog.innerText(), /引航港/);
  await page.keyboard.press('Escape');
  assert.ok(await dialog.isVisible(), 'Esc 不会跳过任务对话');
  assert.match(await next.innerText(), /下一步/);
  await page.keyboard.press('Enter');
  assert.match(await dialog.innerText(), /西湾哨岛|湾口灯/);
  assert.match(await next.innerText(), /知道了/);
  await next.click();
  await dialog.waitFor({ state: 'hidden' });
  await page.locator('#quest-current[data-state=active]').waitFor();
  assert.match(await page.locator('#quest-state').innerText(), /已领|已接/);
  assert.ok(await page.locator('#quest-hint').isVisible());
  assert.match(await page.locator('#quest-hint').innerText(), /解缆|出航|西湾哨岛|湾口灯|引航港|装配/);
  assert.ok(await accept.isHidden());
  await page.keyboard.press('b');
  await page.click('#bag-items [data-gear=turtle]');
  await page.click('#backpack-close');
  await page.click('#station-close');
  assert.ok(await tracker.isVisible());
  assert.equal((await arrowState(tracker)).visible, false, '已接单后收起面板应停止领取指引');
});

test('首航在解缆、查图和救援时停船，玩家须亲自掌舵、开图和接人', async t => {
  const page = await openGame(t);
  await page.clock.install();
  await page.click('#choose-game');
  await page.click('#start-game');
  await readPilotIntro(page);
  await page.click('#quest-action');
  const briefing = page.locator('#quest-dialog');
  await briefing.getByRole('button', { name: '下一步' }).click();
  await briefing.getByRole('button', { name: '知道了' }).click();
  await page.keyboard.press('b');
  await page.selectOption('#equip-1','turtle');
  await page.click('#backpack-close');
  // A steady east wind keeps this trip to the starter life ring reproducible.
  await page.evaluate(() => { Math.random = () => 17 / 0x100000000; });
  await page.click('#action');

  const guide = page.locator('#sailing-guide');
  const atlas = page.locator('#atlas-dialog');
  const initialSupplies = await page.locator('#supplies').innerText();
  async function checkPaused(step: string) {
    await page.locator('#sailing-guide[open][data-step="' + step + '"]').waitFor({ timeout: 12000 });
    assert.ok(await guide.evaluate(dialog => dialog.matches(':modal')));
    assert.match(await page.locator('#phase').innerText(), /教学暂停/);
    const before = await page.locator('#ship-readings, #sailing-readings').allInnerTexts();
    await page.keyboard.press('Escape');
    await page.keyboard.press('b');
    await page.clock.fastForward(20000);
    assert.ok(await guide.isVisible());
    assert.equal(await guide.getAttribute('data-step'), step);
    assert.ok(await page.locator('#backpack-dialog').isHidden());
    assert.deepEqual(await page.locator('#ship-readings, #sailing-readings').allInnerTexts(), before);
  }
  await checkPaused('helm');
  await page.keyboard.press('ArrowLeft');
  assert.ok(await guide.isVisible());
  await page.keyboard.down('ArrowRight');
  await checkPaused('chart');
  await page.keyboard.up('ArrowRight');
  await page.keyboard.press('m');
  await atlas.waitFor();
  await page.click('#atlas-close');
  await atlas.waitFor({ state: 'hidden' });
  assert.ok(await guide.isHidden());
  await page.keyboard.down('ArrowRight');
  await checkPaused('rescue');
  await page.keyboard.up('ArrowRight');
  assert.match(await page.locator('#aboard').innerText(), /^0\//);
  await guide.locator('#sailing-guide-action').click();
  await guide.waitFor({ state: 'hidden' });
  assert.match(await page.locator('#aboard').innerText(), /^1\//);
  assert.equal(await page.locator('#supplies').innerText(), initialSupplies,
    '三次弹窗中经过的一分钟不消耗航行补给');
  await page.keyboard.press('b');
  await page.locator('#backpack-dialog').waitFor();
  await page.reload();
  await page.click('#continue-game:enabled');
  await page.locator('#scene[data-phase=port]').waitFor();
  assert.equal(await page.locator('#port-name').innerText(), '西湾邮埠');
  assert.match(await page.locator('#aboard').innerText(), /^0\//, '续玩回到港口存档，刚救起的乘客还在海上');
  await page.click('#action');
  await page.locator('#scene[data-phase=sailing]').waitFor();
  assert.ok(await guide.isHidden(), '已完成的首航教学不会因重新解缆而重播');
  await page.keyboard.down('ArrowRight');
  await page.clock.fastForward(3000);
  await page.keyboard.up('ArrowRight');
  await page.keyboard.press('b');
  await page.locator('#backpack-dialog').waitFor();
});

test('未包含新教学记录的旧版首港存档可以直接解缆', async t => {
  const old = newWorld('normal');
  delete old.progress.pilotIntroPending;
  delete old.progress.firstSailLesson;
  delete old.progress.pilotLessons;
  old.progress.quests['main-first'] = 'active';
  const page = await openGame(t, old);
  assert.ok(await page.locator('#quest-dialog').isHidden());
  await page.click('#action');
  await page.locator('#scene[data-phase=sailing]').waitFor();
  await page.keyboard.press('m');
  await page.locator('#atlas-dialog').waitFor();
  assert.ok(await page.locator('#sailing-guide').isHidden());
});

test('岛上服务与首次打捞提示使用实际入口，打捞后显示缺粮建议，续玩回到登岛存档', async t => {
  const world = newWorld('normal');
  const island = regions['潮门湾'].places.find(p => p.id === '青帆集')!;
  Object.assign(world.ship, {
    phase: 'ashore', region: '潮门湾', point: [...island.point], berth: island.id, latch: island.id, supplies: 5,
  });
  world.progress.tutorial = true;
  world.progress.visited.push('潮门湾');
  world.ship.voyage.passage = {random:1,remaining:200,bag:[],recent:[],active:[
    {kind:'mailbag',point:[...island.point],expiresAt:60000},
  ]};
  const page = await openGame(t, world);
  const hint = page.locator('#context-tip');
  await hint.waitFor();
  assert.match(await hint.innerText(), /已登上青帆集.*岛务与补给/);
  assert.ok(await page.locator('#station-services.context-tip-target').isVisible());
  await page.click('#station-close');
  assert.deepEqual(await arrowState(page.locator('#station-toggle')), { visible: true, animated: true });
  await page.click('#station-toggle');
  assert.ok(await page.locator('#station-services.context-tip-target').isVisible());
  await page.click('#action');
  await page.click('#action');
  const salvage = page.locator('#passage-use.context-tip-target');
  await salvage.waitFor();
  assert.deepEqual(await arrowState(salvage), { visible: true, animated: true });
  assert.equal(await page.locator('.context-tip-target').count(), 1);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  assert.deepEqual(await arrowState(salvage), { visible: true, animated: false });
  await page.keyboard.press('f');
  await salvage.waitFor({state:'hidden'});
  assert.match(await page.locator('#feedback').innerText(), /捞起.*邮袋/);
  assert.match(await hint.innerText(), /余粮.*补给桶.*正式港/);
  await page.reload();
  await page.click('#continue-game:enabled');
  await page.locator('#scene[data-phase=ashore]').waitFor();
  assert.ok(await hint.isHidden());
  await page.click('#action');
  await page.click('#action');
  assert.ok(await page.locator('#passage-use').isVisible());
  assert.equal((await arrowState(page.locator('#passage-use'))).visible, false);
});

test('新领第三章读完两步对话后可自行选择邮路', async t => {
  const world = newWorld('normal');
  world.progress.tutorial = true;
  Object.assign(world.progress.quests, { 'main-first': 'claimed', 'main-inner': 'claimed' });
  const page = await openGame(t, world);
  await page.click('#quest-action');
  const dialog = page.locator('#quest-dialog');
  const next = page.locator('#quest-next');
  await dialog.waitFor();
  assert.match(await dialog.innerText(), /第一条外海邮路/);
  assert.match(await next.innerText(), /下一步/);
  await next.click();
  assert.match(await next.innerText(), /去选邮路/);
  await next.click();
  await dialog.waitFor({ state: 'hidden' });
  const routes = page.locator('#quest-post-routes');
  await routes.waitFor();
  assert.equal(await routes.getByRole('button').count(), 3);
});

test('背风埠续档第三章待选邮路时可以返回选路，也可以先出航', async t => {
  const world = newWorld('normal');
  world.progress.tutorial = true;
  Object.assign(world.progress.quests, {
    'main-first': 'claimed', 'main-inner': 'claimed', 'main-four': 'active', 'route-north': 'active',
  });
  const { region, place } = portLocation('背风埠');
  Object.assign(world.ship, { phase: 'sailing', region, point: [...place.point] });
  assert.ok(arrive(world, place.id));

  const page = await openGame(t, world);
  const tracker = page.locator('#quest-track');
  const routes = page.locator('#quest-post-routes');
  await routes.waitFor();
  assert.ok(await page.locator('#quest-dialog').isHidden(), '续档已领取第三章，不重播对话');
  assert.equal(await page.locator('#port-name').innerText(), '背风埠');
  assert.match(await page.locator('#quest-state').innerText(), /待选邮路/);
  await page.click('#station-close');
  assert.match(await tracker.innerText(), /选邮路/);
  assert.deepEqual(await arrowState(tracker), { visible: true, animated: true });
  await tracker.click();
  assert.equal((await arrowState(tracker)).visible, false);
  assert.ok(await routes.isVisible());

  await page.click('#station-close');
  await page.click('#action');
  const reminder = page.locator('#departure-dialog');
  await reminder.waitFor();
  assert.match(await reminder.innerText(), /第\s*[三3]\s*(?:\/\s*24\s*)?章/);
  assert.ok(await page.locator('#depart-with-quest').evaluate(button => button === document.activeElement));
  await page.keyboard.press('Enter');
  await routes.waitFor();
  assert.equal(await routes.getByRole('button').count(), 3, '确认提醒后仍由玩家挑选邮路');
  await page.click('#action');
  await page.click('#depart-skip');
  await page.locator('#scene[data-phase=sailing]').waitFor();

  await page.reload();
  await page.click('#continue-game:enabled');
  await routes.getByRole('button', { name: /北岸/ }).click();
  const confirm = page.locator('#confirm-dialog');
  await confirm.waitFor();
  assert.match(await confirm.innerText(), /北汊口（取信港） → 松针灯（入口灯） → 松门港（收件港）/);
  await page.keyboard.press('Escape');
  await confirm.waitFor({ state: 'hidden' });
  assert.equal(await routes.getByRole('button').count(), 3);
  await routes.getByRole('button', { name: /东海/ }).click();
  assert.match(await confirm.innerText(), /浮标站（取信港） → 礁门灯（入口灯） → 礁南站（收件港）/);
  await page.click('#confirm-proceed');
  await routes.waitFor({ state: 'hidden' });
  assert.ok(await routes.isHidden());
  await page.click('#station-close');
  assert.equal((await arrowState(tracker)).visible, false);
  await page.click('#action');
  await page.locator('#scene[data-phase=sailing]').waitFor();
});
