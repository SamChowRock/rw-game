import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { chromium } from 'playwright-core';
import { depart, newWorld } from '../../src/world/harbor.ts';

async function castOff(t:TestContext,heading:number,anchorUntil=0){
  const browser=await chromium.launch({channel:'chrome',executablePath:process.env.CHROME_PATH});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:980,height:720}});
  page.setDefaultTimeout(5000);
  const w=newWorld('normal');
  depart(w);
  w.progress.tutorial=true;
  w.progress.visited.push('潮门湾');
  // At this berth a storm blows due east, regardless of the bow.
  Object.assign(w.ship,{phase:'ashore',region:'潮门湾',berth:'青帆集',latch:'青帆集',
    point:[440,2600],seed:30,heading,anchorUntil});
  w.ship.voyage.passage={random:123,remaining:2000,bag:[],recent:[],active:[]};
  await page.clock.install({time:0});
  await page.addInitScript(save=>localStorage.setItem('fog-harbor-world-v1',JSON.stringify(save)),w);
  await page.goto(new URL('../../dist/index.html',import.meta.url).href);
  await page.click('#continue-game:enabled');
  await page.getByRole('button',{name:'返回船上',exact:true}).click();
  await page.clock.pauseAt(10000);
  await page.getByRole('button',{name:'离岸续航',exact:true}).click();
  return page;
}

test('逆风漂航明确显示倒退，掌舵后按实际对地速度判断减速',async t=>{
  const page=await castOff(t,Math.PI);
  const hud=page.locator('#sailing-readings');
  await page.clock.fastForward(1000);
  assert.match(await hud.innerText(),/船头 270°.*航迹 090°.*倒退/);
  await page.keyboard.down('ArrowLeft');
  await page.clock.runFor(120);
  const speed=Number(await page.locator('#ground-speed').innerText());
  assert.ok(speed>0&&speed<7);
  assert.match(await hud.innerText(),/减速/);
  assert.doesNotMatch(await hud.innerText(),/加速|贴岸/);
});

test('向北掌舵时，航迹与船头分开显示，并报告向右侧漂移',async t=>{
  const page=await castOff(t,-Math.PI/2);
  await page.keyboard.down('ArrowUp');
  await page.clock.runFor(900);
  const text=await page.locator('#sailing-readings').innerText();
  assert.match(text,/船头 000°.*航迹 0[0-8]\d°.*右偏/);
  assert.match(text,/加速/);
  assert.doesNotMatch(text,/贴岸|倒退/);
  // North at 30 with 28 eastward gives a track of 043°, at 41.04 units/s.
  assert.equal(await page.locator('#full-speed').innerText(),'41.04');
  await page.clock.fastForward(7800);
  await page.clock.runFor(200);
  assert.match(await page.locator('#sailing-readings').innerText(),/航迹 043°.*右偏 43°/);
  assert.equal(await page.locator('#ground-speed').innerText(),'41.04');
  assert.equal(await page.locator('#speed-trend').innerText(),'稳速');
  // Turning downwind raises the target before the hull catches up, in open water.
  await page.keyboard.down('ArrowRight');
  await page.clock.runFor(480);
  const speed=Number(await page.locator('#ground-speed').innerText());
  assert.ok(speed>41.04&&speed<Number(await page.locator('#full-speed').innerText()));
  assert.doesNotMatch(await page.locator('#sailing-readings').innerText(),/贴岸|全速航行/);
});

test('逆风锚稳船时没有航迹，朝码头行驶受阻才显示贴岸',async t=>{
  const page=await castOff(t,Math.PI/2,6000);
  const hud=page.locator('#sailing-readings');
  assert.match(await hud.innerText(),/航迹 —/);
  assert.doesNotMatch(await hud.innerText(),/贴岸/);
  await page.keyboard.down('ArrowDown');
  await page.clock.fastForward(2500);
  assert.equal(await page.locator('#ground-speed').innerText(),'0.00');
  assert.match(await hud.innerText(),/贴岸/);
  assert.doesNotMatch(await hud.innerText(),/加速|倒退/);
});
