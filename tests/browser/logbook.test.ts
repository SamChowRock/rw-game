import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { chromium, type Page } from 'playwright-core';
import { portLocation, regions } from '../../src/world/atlas.ts';
import { depart, newWorld } from '../../src/world/harbor.ts';
import { outerChapters } from '../../src/world/outer-chapters.ts';
import { creditQuestRewards } from '../../src/world/quests.ts';
import { addMarker, observe, oceanLights, setDestination } from '../../src/world/survey.ts';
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

test('船具挑战按已学技能显示解锁章节',async t=>{
  const w=harbor('潮门港');
  const page=await open(t,w,true);
  await page.click('#trial-summary');
  const list=await page.innerText('#trial-list');
  assert.match(list,/稳船点灯.*可挑战/);
  assert.match(list,/辨礁领航.*第 10 章解锁/);
  assert.match(list,/乘浪穿峡.*第 19 章解锁/);
});

test('全亮的旧友岛档可在已亮航标抛锚复校，成功后等待抵港',async t=>{
  const w=harbor('潮门港'),s=w.ship;
  for(const id of oceanLights)w.progress.lights[id]='lit';
  assert.ok(depart(w));
  delete s.voyage.log;
  const site=regions[s.region].places.find(p=>p.id==='北风灯')!;
  Object.assign(s,{phase:'ashore',berth:'青帆集',latch:'青帆集',point:[...site.point],loadout:['seaBrake',null]});
  const page=await open(t,w,true);
  await page.click('#trial-summary');
  assert.match(await page.innerText('#trial-list'),/复校/);
  await page.click('#action');
  await page.click('#action');
  await page.keyboard.press('Shift+1');
  assert.ok(await page.isVisible('#instruments'));
  assert.match(await page.innerText('#action'),/复校/);
  await page.clock.fastForward(2000);
  await page.keyboard.press('Space');
  assert.ok(await page.isHidden('#instruments'));
  await page.keyboard.press('j');
  assert.match(await page.textContent('#trial-list')??'',/稳船点灯.*待抵港/);
});

test('霜桥港解缆前说明建议舱容，基础舱领取冰缝试航后仍可出航',async t=>{
  const w=harbor('霜桥港'),p=w.progress;
  p.quests['route-east']='claimed';
  p.firstPost={route:'north',collected:true};
  for(const id of ['main-inner','main-four','main-far',...outerChapters.slice(0,3).map(c=>c.id)])p.quests[id]='claimed';
  const page=await open(t,w);
  await page.click('#action');
  assert.match(await page.innerText('#departure-quest'),/冰缝试航/);
  assert.match(await page.innerText('#departure-detail'),/60/);
  assert.match(await page.innerText('#depart-with-quest'),/领取主线并出航/);
  await page.click('#depart-with-quest');
  await page.click('#quest-next');
  await page.click('#quest-next');
  await page.locator('#quest-dialog').waitFor({state:'hidden'});
  assert.equal(await page.getAttribute('#scene','data-phase'),'sailing');
  assert.match(await page.innerText('#supplies'),/\/36$/);
});

test('低舱容手动穿峡时停在本侧，失焦、按键和候时都不能代替确认试航',async t=>{
  const w=harbor('弦月渡'),{ship:s,progress:p}=w;
  s.tier=2;
  for(const id of ['main-inner','main-four','main-far',...outerChapters.slice(0,18).map(c=>c.id)])p.quests[id]='claimed';
  p.lights['帆羽灯']='lit';
  creditQuestRewards(w);
  assert.ok(depart(w));
  const [x,y]=regions[s.region].exits.find(e=>e.to==='回风海')!.point;
  Object.assign(s,{phase:'ashore',berth:'弦沙岛',latch:'弦沙岛',point:[x-12,y],
    seed:20,heading:0,supplies:6,anchorUntil:60000,loadout:['waterBag',null]});
  s.inventory.waterBag=1;
  const page=await open(t,w,true);
  await page.click('#action');
  await page.click('#action');
  await page.keyboard.down('ArrowRight');
  await page.clock.fastForward(3500);
  const warning=page.locator('#passage-dialog');
  assert.ok(await warning.isVisible());
  assert.equal(await page.getAttribute('#scene','data-phase'),'paused');
  assert.equal(await page.innerText('#map-title'),'月牙环礁');
  assert.ok(await page.isHidden('#overlay'));
  assert.match(await warning.innerText(),/90/);
  assert.match(await warning.innerText(),/120/);
  const supplies=await page.innerText('#supplies');
  for(const key of ['Escape','p','Space','Enter','m','j','b','Shift+1'])await page.keyboard.press(key);
  await page.evaluate(()=>window.dispatchEvent(new Event('blur')));
  await page.clock.fastForward(60000);
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await page.clock.fastForward(30000);
  await page.keyboard.up('ArrowRight');
  assert.ok(await warning.isVisible());
  assert.equal(await page.innerText('#supplies'),supplies);
  assert.equal(await page.innerText('#map-title'),'月牙环礁');
  await warning.getByRole('button',{name:'进入试航',exact:true}).click();
  assert.ok(await warning.isHidden());
  assert.equal(await page.getAttribute('#scene','data-phase'),'sailing');
  assert.match(await page.innerText('#map-title'),/^回风海/);
  assert.match(await page.innerText('#head-sea'),/逆浪.*单位.*点/);
  assert.ok(await page.isDisabled('#use-0'));
  await page.keyboard.down('ArrowDown');
  await page.clock.fastForward(600);
  await page.keyboard.up('ArrowDown');
  assert.match(await page.innerText('#supply-help'),/逆浪/);
  assert.doesNotMatch(await page.innerText('#supply-help'),/按 F|可补|Shift/);
  const estimate=await page.innerText('#supply-time');
  assert.ok(Number(estimate.match(/\d+/)![0])<15,estimate);
  await page.keyboard.press('m');
  assert.match(await page.textContent('#atlas-region option[value="回风海"]')??'',/回风海.*未穿过逆浪/);
  await page.keyboard.press('m');
  await page.keyboard.press('p');
  assert.ok(await page.isVisible('#overlay'));
  assert.ok(await warning.isHidden());
});

test('浪齿接班从解缆提醒领取时，背包有锤未装就留港整备',async t=>{
  const w=harbor('鹰嘴渡'),p=w.progress;
  w.ship.tier=1;
  p.quests['route-east']='claimed';
  p.firstPost={route:'south',collected:true};
  for(const id of ['main-inner','main-four','main-far',...outerChapters.slice(0,11).map(c=>c.id)])p.quests[id]='claimed';
  p.lights['浪齿灯']=p.lights['回声灯']='lit';
  w.ship.inventory.breaker=1;
  const page=await open(t,w);
  await page.click('#action');
  assert.match(await page.innerText('#departure-quest'),/浪齿接班/);
  assert.match(await page.innerText('#depart-with-quest'),/留港整备/);
  await page.click('#depart-with-quest');
  await page.click('#quest-next');
  await page.click('#quest-next');
  await page.locator('#quest-dialog').waitFor({state:'hidden'});
  assert.equal(await page.getAttribute('#scene','data-phase'),'port');
  assert.match(await page.innerText('#quest-hint'),/装配.*回声灯/);
});

test('在浪齿埠从解缆提醒补领已完成的浪齿接班，留港交付并领奖',async t=>{
  const w=harbor('浪齿埠'),p=w.progress;
  p.quests['route-east']='claimed';
  p.firstPost={route:'south',collected:true};
  for(const id of ['main-inner','main-four','main-far',...outerChapters.slice(0,11).map(c=>c.id)])p.quests[id]='claimed';
  p.lights['浪齿灯']=p.lights['回声灯']='lit';
  p.crossings.push('回声灯');
  p.visited.push('风剪海峡');
  p.harborReefCleared=true;
  creditQuestRewards(w);
  w.ship.inventory.breaker=0;
  const page=await open(t,w);
  await page.click('#action');
  assert.match(await page.innerText('#departure-quest'),/浪齿接班/);
  assert.match(await page.innerText('#departure-detail'),/本港.*交付/);
  assert.equal(await page.innerText('#depart-with-quest'),'补领并留港交付');
  await page.click('#depart-with-quest');
  await page.locator('#quest-dialog[open]').waitFor();
  assert.match(await page.innerText('#quest-speech'),/航海记录已经齐了/);
  await page.click('#quest-next');
  assert.equal(await page.innerText('#quest-next'),'去交付');
  await page.click('#quest-next');
  assert.equal(await page.getAttribute('#scene','data-phase'),'port');
  assert.equal(await page.innerText('#quest-action'),'交付并领奖');
  await page.click('#quest-action');
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem('fog-harbor-world-v1')!).progress.quests['main-breakers']==='claimed');
  assert.equal(await page.getAttribute('#scene','data-phase'),'port');
});

function reefCruise(){
  const w=harbor('鹰嘴渡'),{ship:s,progress:p}=w;
  const {region,place}=portLocation('浪齿埠');
  p.quests['route-east']='claimed';
  p.firstPost={route:'south',collected:true};
  for(const id of ['main-inner','main-four','main-far',...outerChapters.slice(0,11).map(c=>c.id)])p.quests[id]='claimed';
  p.quests['main-breakers']='active';
  p.lights['浪齿灯']=p.lights['回声灯']='lit';
  p.crossings.push('回声灯');
  p.visited.push(region);
  creditQuestRewards(w);
  s.seed=2;
  s.inventory.breaker=1;
  s.loadout=['cruise','breaker'];
  for(const id of [s.region,region])observe(p,id,[0,0],30000);
  const marker=addMarker(p,region,place.point,'浪齿埠')!;
  setDestination(p,marker.id);
  return w;
}

test('基础舱可按已测航路巡航至险海入口，在入境提醒选择暂不进入',async t=>{
  const page=await open(t,reefCruise(),true);
  await page.click('#action');
  await page.keyboard.press('Shift+1');
  assert.match(await page.innerText('#steering-mode'),/自动巡航/);
  await page.clock.fastForward(120000);
  assert.ok(await page.isVisible('#passage-dialog'));
  assert.equal(await page.innerText('#map-title'),'风剪海峡');
  await page.click('#passage-back');
  assert.ok(await page.isHidden('#passage-dialog'));
  assert.equal(await page.getAttribute('#scene','data-phase'),'sailing');
  assert.doesNotMatch(await page.innerText('#steering-mode'),/自动巡航/);
  assert.equal(await page.innerText('#map-title'),'风剪海峡');
});

test('巡航在浪齿埠封港礁前暂停，继续后能破礁并重新巡航进港',async t=>{
  const w=reefCruise(),{region,place}=portLocation('浪齿埠');
  w.ship.tier=1;w.ship.supplies=60;
  const page=await open(t,w,true);
  await page.keyboard.press('m');
  await page.selectOption('#atlas-region',region);
  await page.selectOption('#atlas-place',place.id);
  assert.match(await page.innerText('#atlas-selection'),/封港礁前暂停.*预计耗粮/);
  await page.keyboard.press('m');
  await page.click('#action');
  await page.keyboard.press('Shift+1');
  await page.clock.fastForward(120000);
  assert.equal(await page.getAttribute('#scene','data-phase'),'paused');
  assert.match(await page.innerText('#overlay-text'),/封港礁.*破礁锤/);
  assert.match(await page.innerText('#destination-compass'),/请先清开封港礁$/);
  await page.keyboard.press('p');
  await page.keyboard.press('Shift+2');
  await page.keyboard.press('Shift+1');
  await page.clock.fastForward(15000);
  assert.equal(await page.getAttribute('#scene','data-phase'),'port');
  assert.equal(await page.innerText('#port-name'),'浪齿埠');
});
