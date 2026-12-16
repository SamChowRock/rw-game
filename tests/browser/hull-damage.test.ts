import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { chromium } from 'playwright-core';
import { depart, newWorld } from '../../src/world/harbor.ts';
import type { Point } from '../../src/world/types.ts';

async function launch(t:TestContext,point:Point,logs:number[]=[],hp=12){
  const browser=await chromium.launch({channel:'chrome',headless:true,executablePath:process.env.CHROME_PATH});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:1366,height:768}});
  page.setDefaultTimeout(6000);
  const w=newWorld('normal');
  depart(w);
  w.progress.tutorial=true;
  w.progress.visited.push('潮门湾');
  // Resume near the feature under test, with crosswind and random encounters
  // suppressed. Damage still comes from sailing through the real collision zone.
  Object.assign(w.ship,{phase:'ashore',region:'潮门湾',berth:'青帆集',latch:'青帆集',point,
    seed:3,heading:0,hp,anchorUntil:60000,loadout:['turtle',null]});
  w.ship.voyage.passage={random:181,remaining:2000,bag:[],recent:[],
    active:logs.map(x=>({kind:'logs',point:[x,point[1]],expiresAt:45000}))};
  await page.clock.install({time:0});
  await page.addInitScript(save=>localStorage.setItem('fog-harbor-world-v1',JSON.stringify(save)),w);
  await page.goto(new URL('../../dist/index.html',import.meta.url).href);
  await page.click('#continue-game:enabled');
  await page.getByRole('button',{name:'返回船上',exact:true}).click();
  await page.clock.pauseAt(10000);
  await page.getByRole('button',{name:'离岸续航',exact:true}).click();
  const damage=page.locator('#hull-damage'),hull=page.locator('#hp');
  assert.equal(await hull.innerText(),hp+'/12');
  assert.equal(await damage.count(),1);
  assert.ok(await damage.isHidden(),'载入时已有的伤势不触发受损效果');
  return {page,damage,hull};
}

test('船体连续受损后重新计时，约两秒半后消退，受损层不拦截点击',async t=>{
  const {page,damage,hull}=await launch(t,[1500,1400],[1522,1541],9);
  // Two log patches are reached after about 1.1 and 3.0 sailing seconds.
  await page.keyboard.down('ArrowRight');
  await page.clock.fastForward(1300);
  assert.equal(await hull.innerText(),'8/12');
  assert.ok(await damage.isVisible());
  assert.equal(await damage.evaluate(el=>getComputedStyle(el).pointerEvents),'none');
  const painted=await damage.evaluate(el=>{
    const canvas=el as HTMLCanvasElement;
    const {width,height}=canvas;
    const pixels=canvas.getContext('2d')!.getImageData(0,0,width,height).data;
    let visible=0;
    for(let i=3;i<pixels.length;i+=4)if(pixels[i])visible++;
    return {visible,area:width*height};
  });
  assert.ok(painted.visible>100&&painted.visible<painted.area/2,'裂纹必须实际绘出，并为海面留出透明区域');
  await page.clock.fastForward(1900);
  await page.keyboard.up('ArrowRight');
  assert.equal(await hull.innerText(),'7/12');
  await page.clock.fastForward(2000);
  assert.ok(await damage.isVisible(),'第一次受损已超过 4 秒，第二次的效果仍在');
  await page.clock.fastForward(750);
  assert.ok(await damage.isHidden());
  assert.equal(await hull.innerText(),'7/12');
});

test('撞上同一处暗礁，龟甲完全抵挡时不显示受损效果',async t=>{
  const {page,damage,hull}=await launch(t,[1000,840]);
  await page.keyboard.press('Shift+1');
  await page.keyboard.down('ArrowRight');
  await page.clock.fastForward(2450);
  assert.match(await page.locator('#feedback').innerText(),/护板挡住暗礁/);
  assert.equal(await hull.innerText(),'12/12');
  assert.ok(await damage.isHidden());
});

test('触礁有实际损失时显示效果，查阅手册和暂停时让出画面',async t=>{
  const {page,damage,hull}=await launch(t,[1000,840]);
  await page.keyboard.down('ArrowRight');
  await page.clock.fastForward(2450);
  await page.keyboard.up('ArrowRight');
  assert.equal(await hull.innerText(),'6/12');
  assert.ok(await damage.isVisible());
  assert.ok(await page.locator('#reef-impact').isVisible());
  await page.keyboard.press('j');
  await page.click('#station-guide');
  assert.ok(await page.locator('#pane-guide').isVisible());
  assert.ok(await damage.isHidden());
  await page.keyboard.press('Escape');
  await page.keyboard.press('p');
  assert.equal(await page.locator('#scene').getAttribute('data-phase'),'paused');
  assert.ok(await damage.isHidden());
});

test('离岸续航后再撞同一处中立岛岸，再次搁浅、扣两点船体并显示裂纹',async t=>{
  // 潮门湾/岸/7 的西岸在 y=470 处约为 x=1080.37。
  const {page,damage,hull}=await launch(t,[1070,470]);
  const scene=page.locator('#scene');
  async function hitBank(expectedHull:string) {
    await page.keyboard.down('ArrowRight');
    await page.clock.fastForward(2300);
    await page.keyboard.up('ArrowRight');
    assert.equal(await hull.innerText(),expectedHull);
    assert.equal(await scene.getAttribute('data-phase'),'moored');
    assert.ok(await damage.isVisible());
  }
  await hitBank('10/12');
  await page.clock.fastForward(2800);
  assert.ok(await damage.isHidden());
  await page.getByRole('button',{name:'离岸续航',exact:true}).click();
  assert.equal(await scene.getAttribute('data-phase'),'sailing');
  assert.equal(await hull.innerText(),'10/12');
  await hitBank('8/12');
});

test('受损后立即进港，船体修复时清除效果',async t=>{
  const {page,damage,hull}=await launch(t,[355,1000],[410]);
  await page.keyboard.down('ArrowRight');
  await page.clock.fastForward(4100);
  assert.equal(await hull.innerText(),'11/12');
  assert.ok(await damage.isVisible());
  await page.clock.fastForward(950);
  assert.equal(await page.locator('#scene').getAttribute('data-phase'),'port');
  assert.equal(await hull.innerText(),'12/12');
  assert.ok(await damage.isHidden());
});
