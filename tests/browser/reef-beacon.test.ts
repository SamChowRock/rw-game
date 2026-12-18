import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { chromium } from 'playwright-core';
import { regions } from '../../src/world/atlas.ts';
import { depart, newWorld } from '../../src/world/harbor.ts';

async function atReefBeacon(t:TestContext,equipped:boolean){
  const browser=await chromium.launch({channel:'chrome',executablePath:process.env.CHROME_PATH});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:1366,height:768},reducedMotion:'reduce'});
  page.setDefaultTimeout(5000);
  const w=newWorld('normal'),s=w.ship;
  w.progress.tutorial=true;
  w.progress.quests['main-first']='claimed';
  w.progress.quests['main-inner']='active';
  w.progress.visited.push('潮门湾');
  assert.ok(depart(w));
  const lamp=regions['潮门湾'].places.find(p=>p.id==='双帆灯')!;
  Object.assign(s,{phase:'ashore',region:'潮门湾',berth:'青帆集',latch:'青帆集',
    point:[...lamp.point],seed:3,anchorUntil:60000});
  s.inventory.turtle=1;
  s.loadout=[null,equipped?'turtle':null];
  s.readyAt.turtle=3000;
  await page.clock.install({time:0});
  await page.addInitScript(save=>localStorage.setItem('fog-harbor-world-v1',JSON.stringify(save)),w);
  await page.goto(new URL('../../dist/index.html',import.meta.url).href);
  await page.click('#continue-game:enabled');
  await page.getByRole('button',{name:'返回船上',exact:true}).click();
  await page.clock.pauseAt(10000);
  await page.getByRole('button',{name:'离岸续航',exact:true}).click();
  await page.clock.fastForward(200);
  assert.ok(await page.locator('#signal-timing').isVisible());
  assert.match(await page.innerText('#target'),/双帆灯/);
  return page;
}

test('双帆灯区分护板冷却、可用和已展开，冷却结束后提示实际装备槽',async t=>{
  const page=await atReefBeacon(t,true),timing=page.locator('#signal-timing');
  assert.match(await page.innerText('#use-1'),/龟甲护板.*冷却 3 秒/);
  assert.match(await timing.innerText(),/龟甲护板.*冷却 3 秒/);
  await page.clock.fastForward(1000);
  assert.match(await timing.innerText(),/冷却 2 秒/);
  await page.clock.fastForward(2000);
  assert.match(await timing.innerText(),/龟甲护板 Shift\+2/);
  await page.keyboard.press('Shift+2');
  assert.match(await timing.innerText(),/绿区按空格/);
});

test('背包有护板但未装配时双帆灯仍提示先装配',async t=>{
  const page=await atReefBeacon(t,false);
  assert.match(await page.innerText('#signal-timing'),/先装配龟甲护板/);
});
