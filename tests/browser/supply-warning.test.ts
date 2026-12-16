import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { chromium, type Locator } from 'playwright-core';
import { depart, newWorld } from '../../src/world/harbor.ts';
import type { Point } from '../../src/world/types.ts';

async function sail(t:TestContext,point:Point,supplies:number,barrel?:Point){
  const browser=await chromium.launch({channel:'chrome',headless:true,executablePath:process.env.CHROME_PATH});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:1366,height:768},reducedMotion:'no-preference'});
  page.setDefaultTimeout(6000);
  const w=newWorld('normal');
  depart(w);
  w.progress.tutorial=true;
  w.progress.visited.push('潮门湾');
  Object.assign(w.ship,{phase:'ashore',region:'潮门湾',berth:'青帆集',latch:'青帆集',
    point,supplies,heading:0,seed:3,anchorUntil:60000});
  w.ship.voyage.passage={random:181,remaining:2000,bag:[],recent:[],
    active:barrel?[{kind:'supplyBarrel',point:barrel,expiresAt:45000}]:[]};
  await page.clock.install({time:0});
  await page.addInitScript(save=>localStorage.setItem('fog-harbor-world-v1',JSON.stringify(save)),w);
  await page.goto(new URL('../../dist/index.html',import.meta.url).href);
  await page.click('#continue-game:enabled');
  await page.getByRole('button',{name:'返回船上',exact:true}).click();
  await page.clock.pauseAt(10000);
  const castOff=page.getByRole('button',{name:'离岸续航',exact:true});
  await castOff.click();
  return {page,castOff,scene:page.locator('#scene'),pulse:page.locator('#supply-pulse'),
    time:page.locator('#supply-time'),stock:page.locator('#supplies')};
}

function beatPeriod(node:Locator){
  return node.evaluate(el=>{
    const beat=el.getAnimations().find(a=>a.playState==='running'&&a.effect?.getTiming().iterations===Infinity);
    return Number(beat?.effect?.getComputedTiming().duration??0);
  });
}

test('偏航时按实际消耗倒数，补给从 6 降至 3 加快心跳，打捞补回 7 后停止',async t=>{
  const {page,scene,pulse,time,stock}=await sail(t,[600,300],7,[610,300]);
  assert.equal(await stock.innerText(),'7/36');
  assert.ok(await pulse.isHidden());
  // 偏航空载每 5 秒用 1 点，累计 35 秒耗尽。倒计时应计入尚未扣整点的消耗。
  await page.clock.fastForward(6200);
  assert.equal(await stock.innerText(),'6/36');
  assert.equal(await scene.getAttribute('data-supply-warning'),'low');
  assert.ok(await pulse.isVisible());
  assert.match(await page.innerText('#supply-help'),/按 F.*补给.*4/);
  assert.deepEqual(await pulse.boundingBox(),await scene.boundingBox());
  assert.equal(await pulse.evaluate(el=>getComputedStyle(el).pointerEvents),'none');
  assert.equal(await time.innerText(),'约 29 秒');
  const low=await beatPeriod(pulse);
  assert.ok(low>0,'低补给时心跳应持续循环');
  await page.clock.fastForward(10000);
  assert.equal(await stock.innerText(),'4/36');
  assert.equal(await scene.getAttribute('data-supply-warning'),'low');
  assert.equal(await beatPeriod(pulse),low);
  await page.clock.fastForward(5000);
  assert.equal(await stock.innerText(),'3/36');
  assert.equal(await scene.getAttribute('data-supply-warning'),'critical');
  assert.equal(await time.innerText(),'约 14 秒');
  const critical=await beatPeriod(pulse);
  assert.ok(critical>0&&critical<low,'危急时应缩短心跳周期');
  await page.keyboard.press('f');
  assert.equal(await stock.innerText(),'7/36');
  assert.ok(await pulse.isHidden());
  assert.ok(await time.isHidden());
});

test('阅读、暂停和靠岸时收起心跳，恢复航行后重现，减少动态效果时静态提示',async t=>{
  const {page,castOff,scene,pulse,time}=await sail(t,[1070,470],4);
  assert.ok(await pulse.isVisible());
  assert.equal(await time.innerText(),'约 40 秒');
  for(const key of ['j','m','b','p']){
    await page.keyboard.press(key);
    assert.ok(await pulse.isHidden(),key+' 打开时隐藏心跳');
    await page.keyboard.press(key);
    // Native dialogs dispatch their close event after the key handler returns.
    await pulse.waitFor({state:'visible'});
    assert.equal(await time.innerText(),'约 40 秒');
  }
  await page.keyboard.down('ArrowRight');
  await page.clock.fastForward(2300);
  await page.keyboard.up('ArrowRight');
  assert.equal(await scene.getAttribute('data-phase'),'moored');
  assert.ok(await pulse.isHidden());
  await castOff.click();
  assert.equal(await scene.getAttribute('data-supply-warning'),'low');
  assert.ok(await pulse.isVisible());
  await page.emulateMedia({reducedMotion:'reduce'});
  assert.ok(await time.isVisible());
  assert.equal(await beatPeriod(pulse),0);
  assert.equal(await beatPeriod(page.locator('#supply-warning svg')),0);
});

test('心跳音可独立关闭，续玩保留选择，补给耗尽后全部停止',async t=>{
  const {page,castOff,scene,pulse,time}=await sail(t,[1070,470],1);
  const sound=page.getByRole('button',{name:'心跳音'});
  assert.equal(await sound.getAttribute('aria-pressed'),'true');
  await sound.click();
  assert.equal(await sound.getAttribute('aria-pressed'),'false');
  assert.ok(await beatPeriod(pulse)>0);
  assert.ok(await time.isVisible());
  await page.reload();
  await page.click('#continue-game:enabled');
  await page.getByRole('button',{name:'返回船上',exact:true}).click();
  await castOff.click();
  assert.equal(await sound.getAttribute('aria-pressed'),'false');
  await sound.click();
  assert.equal(await sound.getAttribute('aria-pressed'),'true');
  await page.clock.fastForward(10200);
  assert.equal(await scene.getAttribute('data-phase'),'lost');
  assert.ok(await pulse.isHidden());
  assert.ok(await time.isHidden());
  assert.ok(await sound.isHidden());
});
