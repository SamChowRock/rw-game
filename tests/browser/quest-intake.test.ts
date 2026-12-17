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
    await page.locator('#scene').waitFor();
  }
  return page;
}

test('欢迎页可跳过本局教学，保留新档状态和第一次手动接单',async t=>{
  const page=await openGame(t);
  await page.click('#choose-game');
  await page.click('#start-game');
  const skip=page.getByRole('button',{name:'熟悉操作，跳过教学'});
  await skip.waitFor();
  assert.equal(await page.evaluate(()=>document.activeElement?.id),'quest-next');
  await page.keyboard.press('Enter');
  assert.ok(await page.locator('#ship-readings.pilot-target').isVisible());
  await skip.click();
  assert.equal(await page.locator('.pilot-target').count(),0);
  assert.ok(await page.locator('#pilot-coach').isHidden());
  const accept=page.locator('#quest-action');
  assert.match(await accept.innerText(),/领取.*湾口试航/);
  assert.ok(await accept.evaluate(node=>document.activeElement===node));
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('fog-harbor-world-v1')!) as World);
  assert.equal(saved.progress.tutorial,false);
  assert.equal(saved.progress.pilotIntroPending,undefined);
  assert.equal(saved.progress.firstSailLesson,undefined);
  assert.equal(saved.progress.pilotLessons,undefined);
  assert.equal(saved.progress.quests['main-first'],undefined);
  assert.deepEqual(saved.ship.loadout,[null,null]);
  assert.equal(saved.ship.coins,0);
  await page.reload();
  await page.click('#continue-game:enabled');
  await accept.click();
  await page.locator('#quest-dialog').waitFor();
  assert.ok(await skip.isHidden(),'正常任务对话不能误跳过');
  await page.click('#quest-next');
  await page.click('#quest-next');
  assert.ok(await page.locator('#pilot-coach').isHidden());
  await page.click('#action');
  await page.locator('#scene[data-phase=sailing]').waitFor();
  assert.ok(await page.locator('#sailing-guide').isHidden());
  assert.doesNotMatch(await page.locator('#destination-compass').innerText(),/稳帆/);
});

for(const slot of [0,1] as const){
  test('首航护板装进槽'+(slot+1)+'后可直接装另一槽，保留数量和调整入口',async t=>{
    const w=newWorld('normal');
    w.progress.pilotIntroPending='outfit';
    const page=await openGame(t,w);
    const other=1-slot;
    await page.keyboard.press('b');
    await page.selectOption('#equip-'+slot,'turtle');
    const coach=page.locator('#pilot-coach[data-step=equip-stowed]');
    assert.match(await coach.innerText(),/旗鱼快帆.*自动巡航/);
    assert.equal(await page.evaluate(()=>document.activeElement?.id),'coach-keys','选装时继续接收 B 快捷键');
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(()=>document.activeElement?.id),'backpack-close');
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(()=>document.activeElement?.id),'equip-'+other);
    const id=slot===0?'sailfish':'cruise';
    await page.click('#backpack-dialog [data-gear='+id+']');
    const second=page.locator('#equip-'+other);
    assert.equal(await second.inputValue(),id);
    assert.ok(await coach.isVisible());
    const replacement=id==='sailfish'?'cruise':'sailfish';
    await second.selectOption(replacement);
    assert.equal(await second.inputValue(),replacement);
    if(replacement==='sailfish'){
      assert.equal(await page.inputValue('#equip-count-'+other),'2');
      await page.selectOption('#equip-count-'+other,'1');
    }
    await page.keyboard.press('b');
    await page.locator('#backpack-dialog').waitFor({state:'hidden'});
    await page.waitForFunction(()=>JSON.parse(localStorage.getItem('fog-harbor-world-v1')!).progress.pilotLessons?.outfit);
    await page.reload();
    await page.click('#continue-game:enabled');
    await page.locator('#quest-action').waitFor();
    await page.keyboard.press('b');
    await page.locator('#backpack-dialog').waitFor();
    assert.equal(await page.inputValue('#equip-'+slot),'turtle');
    assert.equal(await second.inputValue(),replacement);
    if(replacement==='sailfish')assert.equal(await page.inputValue('#equip-count-'+other),'1');
    assert.ok(await page.locator('#pilot-coach').isHidden());
  });
}

test('首港实操须依次开关港务所、开关海图，再装护板并收包，点错或按错不能跳步', async t => {
  const page = await openGame(t);
  await page.click('#choose-game');
  await page.click('#start-game');
  const intro = page.locator('#quest-dialog[data-kind="intro"]');
  const station = page.locator('#station-panel'), atlas = page.locator('#atlas-dialog');
  const bag = page.locator('#backpack-dialog'), coach = page.locator('#pilot-coach');
  const step = (id:string) => page.locator('#pilot-coach[data-step='+id+']').waitFor();
  await intro.waitFor();
  assert.equal(await page.locator('#quest-page').innerText(), '1 / 2');
  assert.ok(await intro.evaluate(dialog => dialog.matches(':modal')));
  await intro.getByRole('button', { name: '下一步', exact: true }).click();
  assert.equal(await page.locator('#quest-page').innerText(), '2 / 2');
  assert.match(await intro.innerText(), /船体/);
  assert.equal(await intro.getAttribute('data-tour-target'), 'ship-readings');
  const target = page.locator('.pilot-target');
  assert.equal(await target.count(), 1);
  assert.equal(await target.getAttribute('id'), 'ship-readings');
  const visible = await target.evaluate(element => {
    const highlighted = element.getBoundingClientRect();
    const speech = document.getElementById('quest-dialog')!.getBoundingClientRect();
    return highlighted.width > 0 && highlighted.height > 0
      && highlighted.left >= 0 && highlighted.top >= 0
      && highlighted.right <= innerWidth && highlighted.bottom <= innerHeight
      && (highlighted.right <= speech.left || highlighted.left >= speech.right
        || highlighted.bottom <= speech.top || highlighted.top >= speech.bottom);
  });
  assert.ok(visible, '船况完整显示在对话框外');
  for (const key of ['j','m','b','Escape']) await page.keyboard.press(key);
  assert.ok(await intro.isVisible());
  assert.ok(await bag.isHidden() && await atlas.isHidden());
  await intro.getByRole('button', { name: '开始实操', exact: true }).click();
  await step('tour-station-open');
  assert.ok(await intro.isHidden());
  assert.equal(await target.count(), 0);
  assert.ok(await station.isHidden());
  await page.keyboard.press('Escape');
  await page.keyboard.press('m');
  await page.click('#open-outfit');
  await page.click('#action', { force:true });
  assert.ok(await atlas.isHidden() && await bag.isHidden());
  assert.ok(await page.locator('#departure-dialog').isHidden());
  assert.equal(await coach.getAttribute('data-step'), 'tour-station-open');

  await page.click('#station-toggle');
  await step('tour-station-close');
  assert.ok(await station.isVisible());
  assert.equal(await page.locator('#quest-title').innerText(), '湾口试航');
  assert.ok(await page.locator('#quest-action.coach-target').isVisible());
  await page.keyboard.press('b');
  await page.keyboard.press('m');
  assert.ok(await page.locator('#quest-dialog').isHidden());
  assert.ok(await bag.isHidden() && await atlas.isHidden());
  assert.equal(await coach.getAttribute('data-step'), 'tour-station-close');
  await page.click('#station-close');
  await step('tour-atlas-open');
  assert.ok(await station.isHidden());

  await page.keyboard.press('j');
  await page.keyboard.press('b');
  assert.ok(await station.isHidden() && await bag.isHidden());
  assert.equal(await coach.getAttribute('data-step'), 'tour-atlas-open');
  await page.click('#map-toggle');
  await step('tour-atlas-close');
  assert.ok(await atlas.isVisible());
  await page.keyboard.press('b');
  await page.keyboard.press('j');
  assert.ok(await atlas.isVisible() && await bag.isHidden());
  assert.equal(await coach.getAttribute('data-step'), 'tour-atlas-close');
  await page.click('#atlas-close');
  await step('equip-open');
  assert.ok(await atlas.isHidden());

  await page.keyboard.press('m');
  assert.ok(await atlas.isHidden());
  await page.click('#open-outfit');
  await step('equip-fit');
  await coach.evaluate(node=>Promise.all(node.getAnimations().map(animation=>animation.finished)));
  assert.ok(await page.locator('#gear-tooltip').evaluate(tip=>{
    const a=tip.getBoundingClientRect(),b=document.getElementById('pilot-coach')!.getBoundingClientRect();
    return a.width>0 && (a.right<=b.left||a.left>=b.right||a.bottom<=b.top||a.top>=b.bottom);
  }), '实操提示不遮挡龟甲护板的说明');
  await page.click('#backpack-close');
  await page.keyboard.press('Escape');
  await page.keyboard.press('b');
  assert.ok(await bag.isVisible());
  await page.click('#bag-items [data-gear=sailfish]');
  assert.equal(await page.locator('#equip-0').inputValue(), '');
  assert.equal(await coach.getAttribute('data-step'), 'equip-fit');
  await page.click('#bag-items [data-gear=turtle]');
  await step('equip-stowed');
  assert.equal(await page.locator('#equip-0').inputValue(), 'turtle');
  assert.equal(await page.locator('#equip-count-0').inputValue(), '1');
  assert.ok(await bag.isVisible());
  await page.click('#backpack-close');
  await coach.waitFor({ state:'hidden' });
  const tip = page.locator('#context-tip');
  await page.locator('#quest-action.context-tip-target').waitFor();
  assert.ok(await station.isVisible());
  assert.equal(await page.locator('#quest-title').innerText(), '湾口试航');
  assert.match(await page.locator('#quest-state').innerText(), /可领取/);
  assert.ok(await tip.isVisible());
  assert.match(await tip.innerText(), /领取|接单/);
  assert.match(await tip.innerText(), /湾口试航/);
  await page.click('#station-services');
  assert.ok(await page.locator('#station-overview.context-tip-target').isVisible());
  assert.match(await tip.innerText(), /航线与任务/);
  await page.click('#station-overview');
  assert.ok(await page.locator('#quest-action.context-tip-target').isVisible());
  await page.click('#station-close');
  await station.waitFor({ state:'hidden' });
  assert.ok(await tip.isVisible());
  assert.match(await tip.innerText(), /打开任务/);
  await page.click('#quest-track');
  await page.click('#quest-action.context-tip-target');
  await page.click('#quest-next');
  await page.click('#quest-next');
  await page.locator('#quest-current[data-state=active]').waitFor();
  assert.ok(await tip.isHidden());
  assert.equal(await page.locator('#quest-action.context-tip-target').count(), 0);
  assert.ok(await coach.isHidden());
});

for (const method of ['点击','回车']) {
  test('首开港务所时'+method+'领取湾口试航，读完两页后继续实操，收包后不再提醒接单', async t => {
    const page = await openGame(t);
    const step = (id:string) => page.locator('#pilot-coach[data-step='+id+']').waitFor();
    const station = page.locator('#station-panel'), briefing = page.locator('#quest-dialog');
    await page.click('#choose-game');
    await page.click('#start-game');
    await page.click('#quest-next');
    await page.click('#quest-next');
    await step('tour-station-open');
    await page.keyboard.press('j');
    await step('tour-station-close');
    const accept = page.locator('#quest-action.coach-target');
    assert.ok(await accept.isEnabled());
    if (method==='点击') await accept.click();
    else await page.keyboard.press('Enter');
    await briefing.waitFor();
    assert.match(await briefing.innerText(), /湾口试航/);
    assert.match(await briefing.innerText(), /引航港/);
    assert.equal(await page.locator('#quest-page').innerText(), '1 / 2');
    await page.keyboard.press('Escape');
    assert.ok(await briefing.isVisible());
    await page.keyboard.press('Enter');
    assert.equal(await page.locator('#quest-page').innerText(), '2 / 2');
    assert.match(await briefing.innerText(), /西湾哨岛|湾口灯/);
    await page.click('#quest-next');
    await briefing.waitFor({state:'hidden'});
    await step('tour-station-close');
    await page.locator('#quest-current[data-state=active]').waitFor();
    assert.ok(await station.isVisible());
    assert.ok(await page.locator('#quest-action').isHidden());
    assert.ok(await page.locator('#station-close.coach-target').isVisible());
    if(method==='回车'){
      await page.waitForFunction(()=>JSON.parse(localStorage.getItem('fog-harbor-world-v1')!).progress.quests['main-first']==='active');
      await page.reload();
      await page.click('#continue-game:enabled');
      await step('tour-station-open');
      await page.keyboard.press('j');
      await step('tour-station-close');
      assert.ok(await page.locator('#station-close.coach-target').isVisible());
      assert.ok(await page.locator('#quest-action').isHidden());
    }
    await page.keyboard.press('m');
    assert.ok(await page.locator('#atlas-dialog').isHidden(), '领完仍须亲自收起港务所');
    if (method==='点击') await page.click('#station-close');
    else await page.keyboard.press('j');

    await step('tour-atlas-open');
    await page.keyboard.press('m');
    await step('tour-atlas-close');
    await page.keyboard.press('m');
    await step('equip-open');
    await page.keyboard.press('b');
    await step('equip-fit');
    await page.click('#bag-items [data-gear=turtle]');
    await step('equip-stowed');
    await page.keyboard.press('b');
    await page.locator('#backpack-dialog').waitFor({state:'hidden'});
    await page.locator('#pilot-coach').waitFor({state:'hidden'});
    assert.ok(await station.isHidden());
    assert.ok(await page.locator('#context-tip').isHidden());
    assert.equal(await page.locator('#quest-action.context-tip-target').count(), 0);
    await page.click('#action');
    await page.locator('#scene[data-phase=sailing]').waitFor();
    assert.ok(await page.locator('#departure-dialog').isHidden());
  });
}

test('刷新后从当前实操的打开步骤继续，已装槽二仍须收包，导览完成后可自由卸下并首航', async t => {
  const page = await openGame(t);
  const step = (id:string) => page.locator('#pilot-coach[data-step='+id+']').waitFor();
  async function resume(stage:'station'|'atlas'|'outfit', fitted=false) {
    await page.waitForFunction(({stage,fitted}) => {
      const save = JSON.parse(localStorage.getItem('fog-harbor-world-v1')!);
      return save?.progress.pilotIntroPending===stage && (!fitted || save.ship.loadout[1]==='turtle');
    }, {stage,fitted});
    await page.reload();
    await page.click('#continue-game:enabled');
    await step(stage==='outfit'?'equip-open':'tour-'+stage+'-open');
    assert.ok(await page.locator('#quest-dialog').isHidden());
    assert.ok(await page.locator('#backpack-dialog').isHidden());
    assert.ok(await page.locator('#atlas-dialog').isHidden());
  }

  await page.click('#choose-game');
  await page.click('#start-game');
  await page.click('#quest-next');
  await page.click('#quest-next');
  await step('tour-station-open');
  await page.keyboard.down('j');
  await step('tour-station-close');
  await page.keyboard.down('j');
  await page.keyboard.up('j');
  assert.ok(await page.locator('#station-panel').isVisible(), '按住 J 不会自动收起');
  await resume('station');
  assert.ok(await page.locator('#station-panel').isHidden());
  await page.keyboard.press('Enter');
  await step('tour-station-close');
  await page.keyboard.press('Escape');
  await step('tour-atlas-open');
  await page.keyboard.down('m');
  await step('tour-atlas-close');
  await page.keyboard.down('m');
  await page.keyboard.up('m');
  assert.ok(await page.locator('#atlas-dialog').isVisible(), '按住 M 不会自动收起');
  await resume('atlas');
  await page.keyboard.press('m');
  await step('tour-atlas-close');
  await page.keyboard.press('Escape');
  await step('equip-open');
  await page.keyboard.press('b');
  await step('equip-fit');
  await resume('outfit');
  await page.keyboard.press('b');
  await step('equip-fit');
  await page.selectOption('#equip-1','turtle');
  await step('equip-stowed');
  assert.match(await page.locator('#pilot-coach').innerText(), /槽二/);
  await resume('outfit',true);
  await page.keyboard.press('b');
  await step('equip-stowed');
  assert.equal(await page.locator('#equip-1').inputValue(), 'turtle');
  await page.keyboard.press('Escape');
  await page.locator('#pilot-coach').waitFor({state:'hidden'});
  await page.locator('#quest-action').waitFor();

  await page.keyboard.press('b');
  await page.selectOption('#equip-1','');
  await page.keyboard.press('Escape');
  await page.locator('#backpack-dialog').waitFor({state:'hidden'});
  await page.waitForFunction(() => {
    const save = JSON.parse(localStorage.getItem('fog-harbor-world-v1')!);
    return save && !Object.hasOwn(save.progress,'pilotIntroPending') && save.ship.loadout[1]===null;
  });
  await page.reload();
  await page.click('#continue-game:enabled');
  await page.locator('#quest-action.context-tip-target').waitFor();
  assert.ok(await page.locator('#pilot-coach').isHidden());
  await page.keyboard.press('Enter');
  await page.locator('#quest-dialog').waitFor();
  await page.click('#quest-next');
  await page.click('#quest-next');
  await page.locator('#quest-current[data-state=active]').waitFor();
  assert.ok(await page.locator('#pilot-coach').isHidden());
  await page.click('#action');
  await page.locator('#scene[data-phase=sailing]').waitFor();
  assert.ok(await page.locator('#backpack-dialog').isHidden());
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
  await page.click('#station-close');
  assert.ok(await tracker.isVisible());
  assert.equal((await arrowState(tracker)).visible, false, '已接单后收起面板应停止领取指引');
});

test('首航练习掌舵和接人，港内学过的查图不会再打断操船', async t => {
  const w=newWorld('normal');
  w.ship.seed=17;
  const page = await openGame(t,w);
  await page.clock.install();
  await readPilotIntro(page,1);
  await page.click('#quest-action');
  const briefing = page.locator('#quest-dialog');
  await briefing.getByRole('button', { name: '下一步' }).click();
  await briefing.getByRole('button', { name: '知道了' }).click();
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
  await page.clock.fastForward(3200);
  assert.ok(await atlas.isHidden());
  assert.ok(await guide.isHidden());
  assert.match(await page.locator('#destination-compass').innerText(),/白线/);
  await checkPaused('rescue');
  await page.keyboard.up('ArrowRight');
  assert.match(await page.locator('#aboard').innerText(), /^0\//);
  await guide.locator('#sailing-guide-action').click();
  await guide.waitFor({ state: 'hidden' });
  assert.match(await page.locator('#aboard').innerText(), /^1\//);
  assert.equal(await page.locator('#supplies').innerText(), initialSupplies,
    '两次弹窗内时间不消耗航行补给');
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

test('停在第二次查图教学的旧存档直接续到救援提示',async t=>{
  const legacy=newWorld('normal');
  delete legacy.progress.pilotIntroPending;
  legacy.progress.quests['main-first']='active';
  legacy.progress.pilotLessons={outfit:true};
  Object.assign(legacy.progress,{firstSailLesson:'chart'});
  const page=await openGame(t,legacy);
  await page.click('#action');
  await page.locator('#scene[data-phase=sailing]').waitFor();
  assert.ok(await page.locator('#sailing-guide').isHidden());
  assert.match(await page.innerText('#destination-compass'),/白线/);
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

function secondChapterSave(){
  const w=newWorld('normal');
  delete w.progress.pilotIntroPending;
  delete w.progress.firstSailLesson;
  delete w.progress.pilotLessons;
  w.progress.tutorial=true;
  w.progress.quests={'main-first':'claimed','main-inner':'active'};
  const {region,place}=portLocation('引航港');
  Object.assign(w.ship,{phase:'port',region,point:[...place.point],lastPort:place.id,berth:place.id});
  w.progress.ports.push(place.id);
  return w;
}

test('已领第二章的旧档保留主线追踪，点击绘图提醒展开三选一，确认后才锁定',async t=>{
  const page=await openGame(t,secondChapterSave());
  const prompt=page.locator('#chart-commission');
  assert.match(await page.innerText('#quest-track'),/两路通邮/);
  assert.match(await prompt.innerText(),/分区绘图.*待领取.*三选一/);
  await page.click('#station-guide');
  await prompt.click();
  await page.locator('#pane-overview #quest-routes[open]').waitFor();
  assert.ok(await page.locator('#quest-routes-label:focus').isVisible());
  const choices=page.locator('#quest-route-list button[data-quest]');
  assert.equal(await choices.count(),3);
  const north=page.locator('[data-quest=route-north]');
  assert.ok(await choices.evaluateAll(buttons=>{
    const panel=document.querySelector('#station-scroll')!.getBoundingClientRect();
    return buttons.every(b=>b.getBoundingClientRect().top>=panel.top&&b.getBoundingClientRect().bottom<=panel.bottom);
  }),'三份委托的选择按钮应能同时看见');
  await north.click();
  await page.click('#confirm-cancel');
  assert.ok(await prompt.isVisible());
  assert.equal(await choices.count(),3);
  await north.click();
  await page.click('#confirm-proceed');
  await page.click('#quest-next');
  await page.click('#quest-next');
  await page.locator('#quest-dialog').waitFor({state:'hidden'});
  assert.ok(await prompt.isHidden());
  assert.match(await page.innerText('#quest-routes-label'),/已选北岸绘图/);
  assert.equal(await choices.count(),0);
  await page.click('#action');
  await page.locator('#scene[data-phase=sailing]').waitFor();
});

test('第二章首次解缆提醒能直接回到绘图列表，查看不会自动领取',async t=>{
  const page=await openGame(t,secondChapterSave());
  await page.click('#station-close');
  await page.click('#action');
  assert.match(await page.innerText('#departure-dialog'),/分区绘图.*三选一/s);
  await page.click('#depart-with-quest');
  await page.locator('#quest-routes[open]').waitFor();
  assert.equal(await page.locator('#quest-route-list button[data-quest]').count(),3);
  await page.click('#action');
  await page.locator('#scene[data-phase=sailing]').waitFor();
});

test('暂缓绘图后续档仍有领取入口，解缆不会重复弹窗',async t=>{
  const page=await openGame(t,secondChapterSave());
  await page.click('#action');
  await page.click('#depart-skip');
  await page.locator('#scene[data-phase=sailing]').waitFor();
  assert.ok(await page.locator('#chart-commission').isHidden());
  await page.reload();
  await page.click('#continue-game:enabled');
  await page.locator('#scene[data-phase=port]').waitFor();
  assert.ok(await page.locator('#chart-commission').isVisible());
  await page.click('#action');
  await page.locator('#scene[data-phase=sailing]').waitFor();
});

test('已完成的绘图委托在第二章进行中也会提醒交付，领奖后清除',async t=>{
  const w=secondChapterSave();
  w.progress.quests['route-north']='active';
  w.progress.lights['松针灯']='perfect';
  const page=await openGame(t,w);
  const prompt=page.locator('#chart-commission');
  assert.match(await prompt.innerText(),/北岸绘图.*待交付/);
  await prompt.click();
  await page.click('[data-quest=route-north]');
  assert.ok(await prompt.isHidden());
  assert.match(await page.innerText('#quest-track'),/两路通邮/);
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
