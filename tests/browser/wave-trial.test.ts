import assert from 'node:assert/strict';
import test,{type TestContext} from 'node:test';
import { chromium,type Page } from 'playwright-core';
import { portLocation, regions } from '../../src/world/atlas.ts';
import { fit, newWorld } from '../../src/world/harbor.ts';
import { creditQuestRewards, mainChapters } from '../../src/world/quests.ts';
import { addMarker, observe, setDestination } from '../../src/world/survey.ts';
import type { World } from '../../src/world/types.ts';

function harbor(port='霜桥港',completed=7){
  const w=newWorld('normal'),{progress:p,ship:s}=w,{region,place}=portLocation(port);
  p.tutorial=true;
  delete p.pilotIntroPending;delete p.firstSailLesson;delete p.pilotLessons;
  for(const {id} of mainChapters.slice(0,completed))p.quests[id]='claimed';
  p.quests[mainChapters[completed].id]='active';
  p.quests['route-east']='claimed';
  p.firstPost={route:'north',collected:true};
  p.visited.push(region);p.ports.push(port);
  Object.assign(s,{region,berth:port,lastPort:port,point:[...place.point],seed:205});
  creditQuestRewards(w);
  observe(p,region,place.point,5000);
  return w;
}

async function resume(page:Page){
  await page.click('#continue-game:enabled');
  await page.locator('#scene[data-phase=port]').waitFor();
}

async function play(t:TestContext,w:World){
  const browser=await chromium.launch({channel:'chrome',executablePath:process.env.CHROME_PATH});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:1366,height:768},reducedMotion:'reduce'});
  const errors:string[]=[];
  page.on('pageerror',error=>errors.push(error.message));
  t.after(()=>assert.deepEqual(errors,[]));
  page.setDefaultTimeout(4500);
  await page.clock.install({time:0});
  await page.addInitScript(save=>{
    const key='fog-harbor-world-v1';
    if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(save));
  },w);
  await page.goto(new URL('../../dist/index.html',import.meta.url).href);
  await page.clock.pauseAt(10000);
  await resume(page);
  return page;
}

const order=(page:Page,sea:string)=>page.locator('#wave-desk button[data-wave-sea="'+sea+'"]');

async function saved(page:Page){
  return page.evaluate(()=>JSON.parse(localStorage.getItem('fog-harbor-world-v1')!) as World);
}

test('霜桥港逆浪试航可接单、续玩和撤单，不会替换冰缝试航主线',async t=>{
  const page=await play(t,harbor());
  await page.click('#wave-cue');
  const desk=page.locator('#wave-desk');
  assert.match(await desk.innerText(),/裂冰灯/);
  assert.match(await desk.innerText(),/180.*360.*540/s);
  await order(page,'裂冰峡').click();
  await page.locator('#wave-cancel').waitFor();
  await page.reload();await resume(page);
  await page.click('#wave-cue');
  await page.click('#wave-cancel');
  assert.ok(await order(page,'裂冰峡').isEnabled());
  assert.match(await page.innerText('#pane-overview'),/冰缝试航/);
});

test('燕尾渡两条试航许可各自独立，第十一章后可去黑帆海峡，长雷洋仍需许可',async t=>{
  const page=await play(t,harbor('燕尾渡',11));
  const desk=page.locator('#wave-desk');
  assert.match(await desk.innerText(),/黑帆海峡/);
  assert.match(await desk.innerText(),/长雷洋.*第 19 章.*许可/s);
  assert.ok(await order(page,'长雷洋').isHidden());
  await order(page,'黑帆海峡').click();
  assert.match(await desk.innerText(),/黑旗灯/);
  await page.click('#wave-cancel');
  assert.ok(await order(page,'黑帆海峡').isEnabled());
});

test('取得两片海的许可后，燕尾渡可以先去长雷洋，撤单后再选黑帆海峡',async t=>{
  const page=await play(t,harbor('燕尾渡',19));
  const cue=page.locator('#wave-cue');
  assert.match(await cue.innerText(),/2 份委托/);
  await cue.click();
  await order(page,'长雷洋').click();
  assert.match(await cue.innerText(),/雷鸣灯.*长雷洋/);
  assert.ok(await order(page,'黑帆海峡').isHidden());
  await page.click('#wave-cancel');
  await order(page,'黑帆海峡').click();
  assert.match(await cue.innerText(),/黑旗灯.*黑帆海峡/);
});

test('36 点补给舱在裂冰灯确认风险，取 180 单位读数后原口返航并在霜桥港结算',async t=>{
  const w=harbor(),{progress:p,ship:s}=w;
  p.lights['裂冰灯']='lit';
  const gate=regions[s.region].exits.find(e=>e.to==='裂冰峡')!;
  const target=addMarker(p,s.region,gate.point,'北上裂冰灯');
  assert.ok(target);setDestination(p,target.id);
  assert.ok(fit(w,0,'cruise'));
  const page=await play(t,w);
  const before=Number(await page.innerText('#coins'));
  await order(page,'裂冰峡').click();
  await page.click('#action');
  await page.keyboard.press('Shift+1');
  await page.clock.fastForward(90000);
  assert.equal(await page.innerText('#map-title'),'霜桥水道');
  assert.ok(await page.isVisible('#passage-dialog'));
  const warning=await page.innerText('#passage-warning');
  assert.match(warning,/无法穿越/);
  assert.match(warning,/180/);
  await page.click('#passage-next');
  assert.match(await page.innerText('#map-title'),/^裂冰峡/);
  assert.match(await page.innerText('#wave-cue'),/180/);
  await page.keyboard.down('ArrowUp');
  await page.clock.fastForward(8000);
  await page.keyboard.up('ArrowUp');
  assert.match(await page.innerText('#wave-cue'),/180/);
  assert.match(await page.innerText('#wave-cue'),/掉头|返航|折返|原口/);
  await page.click('#wave-cue');
  await page.click('#wave-cancel');
  assert.match(await page.innerText('#confirm-detail'),/测浪记录.*丢失/);
  await page.click('#confirm-cancel');
  await page.keyboard.press('j');
  assert.match(await page.innerText('#wave-cue'),/已测 180/);
  await page.keyboard.press('r');
  await page.clock.fastForward(1100);
  await page.keyboard.down('ArrowDown');
  await page.clock.fastForward(14500);
  await page.keyboard.up('ArrowDown');
  assert.equal(await page.innerText('#map-title'),'霜桥水道');
  assert.match(await page.innerText('#wave-cue'),/霜桥港/);
  assert.ok(await page.isHidden('#head-sea'));
  await page.keyboard.press('m');
  await page.selectOption('#atlas-place','霜桥港');
  await page.click('#atlas-destination');
  await page.keyboard.press('m');
  await page.keyboard.press('Shift+1');
  await page.clock.fastForward(85000);
  assert.equal(await page.getAttribute('#scene','data-phase'),'port');
  assert.equal(Number(await page.innerText('#coins')),before+2);
  await page.reload();await resume(page);
  assert.match(await page.innerText('#wave-total'),/已交付 1\/5/);
  const state=await saved(page);
  assert.equal(state.ship.coins,before+2);
  assert.deepEqual(state.ship.settlement?.waveReceipt,{sea:'裂冰峡',depth:180,coins:2});
  assert.equal(state.progress.waveRecords?.['裂冰峡'],180);
  assert.equal(state.ship.waveTrial,undefined);
  assert.ok(state.progress.unfinishedSeas?.includes('裂冰峡'));
});
