import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { chromium, type Page } from 'playwright-core';
import { portLocation } from '../../src/world/atlas.ts';
import { depart, newWorld } from '../../src/world/harbor.ts';
import { outerChapters } from '../../src/world/outer-chapters.ts';
import { creditQuestRewards } from '../../src/world/quests.ts';
import { observe } from '../../src/world/survey.ts';
import type { World } from '../../src/world/types.ts';

function harbor(port:string){
  const w=newWorld('normal'),p=w.progress,{region,place}=portLocation(port);
  p.tutorial=true;
  delete p.pilotIntroPending;
  delete p.firstSailLesson;
  delete p.pilotLessons;
  p.quests['main-first']='claimed';
  p.quests['main-inner']='active';
  p.quests['route-east']='active';
  Object.assign(w.ship,{region,point:[...place.point],berth:port,lastPort:port,coins:30,seed:32});
  if(!p.visited.includes(region))p.visited.push(region);
  if(!p.ports.includes(port))p.ports.push(port);
  creditQuestRewards(w);
  observe(p,region,place.point);
  return w;
}

async function open(t:TestContext,w:World,controlled=false){
  const browser=await chromium.launch({channel:'chrome',executablePath:process.env.CHROME_PATH});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:1366,height:768},reducedMotion:'reduce'});
  page.setDefaultTimeout(6000);
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  t.after(()=>assert.deepEqual(errors,[]));
  if(controlled)await page.clock.install({time:0});
  await page.addInitScript(save=>{
    const key='fog-harbor-world-v1';
    if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(save));
  },w);
  await page.goto(new URL('../../dist/index.html',import.meta.url).href);
  await page.locator('#continue-game:enabled').waitFor();
  if(controlled)await page.clock.pauseAt(10000);
  await resume(page);
  return page;
}
async function resume(page:Page){
  await page.click('#continue-game:enabled');
  await page.locator('#scene:visible').waitFor();
}
async function abandon(page:Page){
  await page.click('#leave');
  await page.click('#confirm-proceed');
  await page.locator('#start-screen[data-page=title]').waitFor();
}

test('前台查图和航行计时，暂停与标题不计，放弃航程和重载保留总时长与章内用时',async t=>{
  const w=harbor('潮门港');
  w.progress.playtime={totalMs:65000,chapters:[60000,5000]};
  const page=await open(t,w,true);
  const clock=page.locator('#active-time');
  await page.click('#station-guide');
  assert.equal(await page.innerText('#time-label'),'本局累计');
  assert.equal(await clock.innerText(),'00:01:05');
  await page.clock.fastForward(3200);
  assert.equal(await clock.innerText(),'00:01:08');
  await page.keyboard.press('m');
  await page.locator('#atlas-dialog').waitFor();
  await page.clock.fastForward(3000);
  await page.keyboard.press('m');
  await page.locator('#atlas-dialog').waitFor({state:'hidden'});
  await page.click('#action');
  await page.locator('#scene[data-phase=sailing]').waitFor();
  await page.clock.fastForward(3000);
  await page.keyboard.press('p');
  assert.equal(await page.locator('#scene').getAttribute('data-phase'),'paused');
  await page.clock.fastForward(30000);
  await abandon(page);
  await page.clock.fastForward(30000);
  await resume(page);
  await page.click('#station-guide');
  assert.equal(await clock.innerText(),'00:01:14');
  await page.reload();
  await resume(page);
  assert.equal(await page.innerText('#port-name'),'潮门港');
  await page.click('#station-guide');
  await page.click('#play-time summary');
  assert.equal(await clock.innerText(),'00:01:14');
  assert.deepEqual(await page.locator('#chapter-times b').allTextContents(),['00:01:00','进行中 · 00:00:14']);
});

test('旧档标明计时起点，失焦和西湾练习都不计入前台用时',async t=>{
  const w=harbor('西湾邮埠');
  delete w.progress.playtime;
  const page=await open(t,w,true);
  await page.click('#station-guide');
  await page.clock.fastForward(3200);
  assert.equal(await page.innerText('#time-label'),'本次更新后累计');
  assert.equal(await page.innerText('#active-time'),'00:00:03');
  await page.evaluate(()=>window.dispatchEvent(new Event('blur')));
  await page.clock.fastForward(30000);
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await page.click('#station-services');
  await page.click('#practice summary');
  await page.click('#calm');
  await page.locator('#practice-dialog').waitFor();
  await page.clock.fastForward(10000);
  await page.click('#training-close');
  await page.click('#station-guide');
  await page.clock.fastForward(2000);
  assert.equal(await page.innerText('#active-time'),'00:00:05');
});

test('真实抵港显示航次结算和挑战收入，刷新后结算不变，下一次解缆收起',async t=>{
  const w=harbor('引航港'),s=w.ship;
  assert.ok(depart(w));
  const {region,place}=portLocation('潮门港');
  w.progress.visited.push(region);
  // Anchor cancels drift. Start just outside the port circle and steer into it.
  Object.assign(s,{region,phase:'ashore',berth:'青帆集',latch:'青帆集',
    point:[place.point[0]-45,place.point[1]],heading:0,anchorUntil:90000,aboard:1});
  w.progress.lights['湾口灯']='lit';
  Object.assign(s.voyage,{ms:64000,lights:1});
  Object.assign(s.voyage.log!,{distance:1200,rescued:1,trials:['anchor']});
  const page=await open(t,w,true);
  const report=page.locator('#trip-report');
  assert.ok(await report.isHidden());
  await page.click('#action');
  await page.click('#action');
  await page.keyboard.down('ArrowRight');
  await page.clock.fastForward(3500);
  await page.keyboard.up('ArrowRight');
  await report.waitFor();
  assert.equal(await page.innerText('#trip-title'),'引航港 → 潮门港');
  assert.equal(await page.innerText('#trip-length'),'1,213 单位');
  assert.equal(await page.innerText('#trip-time'),'00:01:06');
  assert.equal(await page.innerText('#trip-earnings'),'+2 金币');
  assert.equal(await page.innerText('#trip-rescued'),'1 人');
  assert.equal(await page.innerText('#trip-lights'),'1 座');
  assert.match(await page.innerText('#trip-discovered'),/^[1-9]\d* 处$/);
  assert.match(await page.innerText('#trip-trials'),/稳船点灯.*\+1 金币.*已计入净收入/);
  assert.match(await page.innerText('#trial-summary'),/1\/3/);
  const receipt=await report.innerText(),coins=await page.innerText('#coins');
  await page.reload();
  await resume(page);
  assert.equal(await report.innerText(),receipt);
  assert.equal(await page.innerText('#coins'),coins);
  await page.click('#action');
  await page.locator('#scene[data-phase=sailing]').waitFor();
  await page.keyboard.press('j');
  assert.ok(await report.isHidden());
});

test('取件岔路可在引航台临时改道或取消，放弃航段后仍按原定航线追踪',async t=>{
  const w=harbor('礁南站'),p=w.progress;
  p.firstPost={route:'south',collected:true};
  for(const id of ['main-inner','main-four','main-far',...outerChapters.slice(0,8).map(c=>c.id)])p.quests[id]='claimed';
  p.quests['main-south-post']='active';
  const page=await open(t,w),plans=page.locator('#voyage-plans button');
  await plans.first().click();
  await page.click('#action');
  await page.locator('#scene[data-phase=sailing]').waitFor();
  assert.match(await page.innerText('#route-fork'),/按 J.*临时改道/);
  await page.keyboard.press('j');
  assert.match(await page.innerText('#plans-label'),/临时改道.*下次抵港/);
  assert.match(await plans.first().innerText(),/礁门灯直返.*原定/);
  await plans.last().click();
  assert.match(await page.innerText('#quest-hint'),/本航次改道.*暮色浅滩绕行.*落霞灯/);
  assert.equal(await plans.last().getAttribute('aria-pressed'),'true');
  await plans.last().click();
  assert.match(await page.innerText('#quest-hint'),/礁门灯直返/);
  await plans.last().click();
  await page.keyboard.press('j');
  await abandon(page);
  await resume(page);
  assert.match(await page.innerText('#quest-hint'),/礁门灯直返/);
  assert.equal(await plans.first().getAttribute('aria-pressed'),'true');
  assert.equal(await plans.last().getAttribute('aria-pressed'),'false');
});

test('浮标站为东海绘图提醒同路送信，玩家确认邮路后才会在本港取件',async t=>{
  const w=harbor('浮标站');
  w.progress.quests['main-inner']='claimed';
  const page=await open(t,w);
  assert.ok(await page.locator('#quest-hint').isVisible());
  assert.match(await page.innerText('#quest-hint'),/东海邮路.*浮标站取信.*礁门灯.*礁南站/);
  await page.click('#action');
  assert.match(await page.innerText('#departure-detail'),/东海邮路.*浮标站取信.*礁门灯.*礁南站/);
  await page.click('#depart-with-quest');
  await page.click('#quest-next');
  await page.click('#quest-next');
  const routes=page.locator('#quest-post-routes');
  await routes.waitFor();
  assert.equal(await routes.locator('button').count(),3);
  const east=routes.getByRole('button',{name:/选东海/});
  await east.click();
  await page.click('#confirm-cancel');
  assert.ok(await routes.isVisible());
  await east.click();
  await page.click('#confirm-proceed');
  await routes.waitFor({state:'hidden'});
  assert.match(await page.innerText('#quest-progress'),/东海邮路.*首封信在船上.*礁门灯/);
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem('fog-harbor-world-v1')!).progress.firstPost?.collected);
  await page.reload();
  await resume(page);
  assert.match(await page.innerText('#quest-progress'),/东海邮路.*首封信在船上/);
  assert.match(await page.innerText('#quest-routes-label'),/已选东海绘图/);
});

test('浮标站暂缓南岛首封信后再次解缆不重复弹窗，也不自动接单',async t=>{
  const w=harbor('浮标站');
  delete w.progress.quests['route-east'];
  Object.assign(w.progress.quests,{'main-inner':'claimed','route-south':'active'});
  const page=await open(t,w);
  await page.click('#action');
  assert.match(await page.innerText('#departure-detail'),/南岛邮路.*浮标站取信.*红树灯.*红树渡/);
  await page.click('#depart-skip');
  await page.locator('#scene[data-phase=sailing]').waitFor();
  await abandon(page);
  await resume(page);
  assert.equal(await page.innerText('#quest-action'),'领取「第一条外海邮路」');
  await page.click('#action');
  await page.locator('#scene[data-phase=sailing]').waitFor();
  assert.ok(await page.locator('#departure-dialog').isHidden());
});
