import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { chromium, type Page } from 'playwright-core';
import { portLocation, regions } from '../../src/world/atlas.ts';
import { depart, newWorld } from '../../src/world/harbor.ts';
import { outerChapters } from '../../src/world/outer-chapters.ts';
import type { World } from '../../src/world/types.ts';

function harbor(port:string){
  const w=newWorld('normal'),p=w.progress,{region,place}=portLocation(port);
  delete p.pilotIntroPending;delete p.firstSailLesson;delete p.pilotLessons;
  p.tutorial=true;
  p.quests['main-first']='claimed';
  if(!p.visited.includes(region))p.visited.push(region);
  p.ports.push(port);
  Object.assign(w.ship,{region,berth:port,lastPort:port,point:[...place.point],seed:3});
  return w;
}

async function resume(t:TestContext,w:World){
  const browser=await chromium.launch({channel:'chrome',executablePath:process.env.CHROME_PATH});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:1366,height:768},reducedMotion:'reduce'});
  page.setDefaultTimeout(5000);
  if(w.ship.phase==='ashore')await page.clock.install({time:0});
  await page.addInitScript(save=>localStorage.setItem('fog-harbor-world-v1',JSON.stringify(save)),w);
  await page.goto(new URL('../../dist/index.html',import.meta.url).href);
  await page.click('#continue-game:enabled');
  await page.locator('#scene[data-phase="'+w.ship.phase+'"]').waitFor();
  return page;
}

async function readBriefing(page:Page,title:string,first:RegExp[],second:RegExp[]){
  await page.click('#quest-action');
  await page.locator('#quest-dialog').waitFor();
  assert.equal(await page.innerText('#quest-dialog-title'),title);
  assert.equal(await page.innerText('#quest-page'),'1 / 2');
  for(const phrase of first)assert.match(await page.innerText('#quest-speech'),phrase);
  await page.click('#quest-next');
  assert.equal(await page.innerText('#quest-page'),'2 / 2');
  for(const phrase of second)assert.match(await page.innerText('#quest-speech'),phrase);
  await page.click('#quest-next');
  await page.locator('#quest-dialog').waitFor({state:'hidden'});
}

async function checkInnerOutposts(page:Page,lit:string[]){
  const report=page.locator('#quest-outposts');
  await report.waitFor();
  assert.equal(await report.locator('[data-sea]').count(),3);
  for(const sea of ['潮门湾','北汊水道','浮标群岛']){
    const status=report.locator('[data-sea="'+sea+'"]');
    assert.ok(await status.isVisible(),sea);
    assert.match(await status.innerText(),lit.includes(sea)?/永久中立/:/警戒/,sea);
  }
}

test('领取两路通邮时认识临时前哨和常驻敌岛，主线卡列出三片海的暗灯状态',async t=>{
  const page=await resume(t,harbor('引航港'));
  const prep=page.locator('#quest-preparation');
  assert.ok(await prep.isVisible());
  assert.match(await prep.innerText(),/出航前.*按 B.*装配龟甲护板.*双帆灯.*展开/);
  await readBriefing(page,'两路通邮',[/前哨/,/常驻/,/出航前.*按 B.*装配龟甲护板/],[/潮门湾/]);
  await checkInnerOutposts(page,[]);
  assert.ok(await prep.isVisible());
  await prep.getByRole('button',{name:'去装配'}).click();
  await page.selectOption('#equip-1','turtle');
  await page.click('#backpack-close');
  assert.match(await prep.innerText(),/龟甲护板已装配.*双帆灯.*Shift\+2.*展开.*绿区.*空格/);
  assert.ok(await prep.locator('button').isHidden());
  assert.match(await page.innerText('#quest-hint'),/下一站.*潮门湾/);
});

test('从解缆提醒领取第二章时，未装的护板可以留港装配',async t=>{
  const page=await resume(t,harbor('引航港'));
  await page.click('#station-close');
  await page.click('#action');
  assert.match(await page.innerText('#departure-detail'),/按 B.*装配龟甲护板/);
  assert.equal(await page.innerText('#depart-with-quest'),'领取并留港整备');
  await page.click('#depart-with-quest');
  await page.click('#quest-next');
  await page.click('#quest-next');
  await page.locator('#scene[data-phase=port] #quest-preparation').waitFor();
  assert.ok(await page.locator('#quest-outfit').isVisible());
});

test('旧档在南帆港可从任务卡补领护板，领取和装配分开提示',async t=>{
  const w=harbor('南帆港');
  w.progress.quests['main-inner']='active';
  w.ship.credited.push('quest/main-first');
  w.ship.inventory.turtle=0;
  const page=await resume(t,w);
  const prep=page.locator('#quest-preparation');
  assert.ok(await prep.isVisible());
  assert.match(await prep.innerText(),/免费补领.*龟甲护板/);
  await prep.getByRole('button',{name:'去补领'}).click();
  await page.click('#take-passage-spare');
  await page.click('#backpack-close');
  assert.match(await prep.innerText(),/出航前.*装配龟甲护板/);
  assert.equal(await page.innerText('#quest-outfit'),'去装配');
});

test('第二章续航时提示北风灯对两岸的作用，亲手点灯后主线卡同步更新，浮标群岛仍在警戒',async t=>{
  const w=harbor('引航港'),lamp=regions['潮门湾'].places.find(p=>p.id==='北风灯')!;
  w.progress.quests['main-inner']='active';
  w.progress.visited.push('潮门湾');
  assert.ok(depart(w));
  Object.assign(w.ship,{phase:'ashore',berth:'青帆集',latch:'青帆集',region:'潮门湾',point:[...lamp.point],anchorUntil:60000});
  const page=await resume(t,w);
  await page.getByRole('button',{name:'返回船上',exact:true}).click();
  await page.clock.pauseAt(10000);
  await page.getByRole('button',{name:'离岸续航',exact:true}).click();
  await page.clock.fastForward(2000);
  const cue=page.locator('#lamp-water');
  assert.ok(await cue.isVisible());
  assert.match(await cue.innerText(),/前哨/);
  assert.match(await cue.innerText(),/两岸|两侧|潮门湾.*北汊水道|北汊水道.*潮门湾/);
  await page.keyboard.press('Space');
  const feedback=await page.innerText('#feedback');
  assert.match(feedback,/前哨/);
  assert.match(feedback,/常驻/);
  await page.click('#quest-track');
  await checkInnerOutposts(page,['潮门湾','北汊水道']);
});

test('黑帆护邮接单时点明铁钩前哨与锁链礁的差异，第二页教玩家避炮和脱离追击',async t=>{
  const w=harbor('燕尾渡'),p=w.progress;
  p.firstPost={route:'east',collected:true};
  for(const id of ['main-inner','main-four','main-far'])p.quests[id]='claimed';
  for(const q of outerChapters){
    if(q.id==='main-black-sail')break;
    p.quests[q.id]='claimed';
  }
  p.lights['燕尾灯']='lit';
  p.crossings.push('燕尾灯');
  const page=await resume(t,w);
  await readBriefing(page,'黑帆护邮',[/铁钩/,/锁链礁/],[/红圈/,/725/]);
  const report=page.locator('#quest-outposts');
  await report.waitFor();
  assert.match(await report.locator('[data-sea="海燕水道"]').innerText(),/永久中立/);
  assert.match(await report.locator('[data-sea="黑帆海峡"]').innerText(),/警戒/);
  assert.match(await report.locator('#outpost-advice').innerText(),/红圈.*725/s);
});

test('先探索再补领第二章时，说明已有记录并引导直接交付',async t=>{
  const w=harbor('引航港');
  w.progress.visited.push('潮门湾','北汊水道','浮标群岛');
  Object.assign(w.progress.lights,{'北风灯':'lit','双帆灯':'perfect'});
  const page=await resume(t,w);
  assert.ok(await page.locator('#quest-preparation').isHidden());
  await readBriefing(page,'两路通邮',[/记录已经齐了/,/常驻敌岛/],[/交付并领奖/]);
  await checkInnerOutposts(page,['潮门湾','北汊水道','浮标群岛']);
  await page.click('#quest-action');
  assert.ok(await page.locator('#quest-outposts').isHidden());
});
