import assert from 'node:assert/strict';
import test,{type TestContext} from 'node:test';
import { chromium } from 'playwright-core';
import {portLocation} from '../../src/world/atlas.ts';
import {depart,newWorld} from '../../src/world/harbor.ts';
import {acceptInlet} from '../../src/world/inlet-rescue.ts';
import type {World} from '../../src/world/types.ts';

function home(){
  const w=newWorld('normal'),p=w.progress,{region,place}=portLocation('南帆港');
  p.tutorial=true;
  delete p.pilotIntroPending;delete p.pilotLessons;delete p.firstSailLesson;
  p.visited.push(region);p.ports.push('南帆港');p.quests['main-first']='claimed';
  Object.assign(w.ship,{region,berth:'南帆港',lastPort:'南帆港',point:[...place.point],seed:2});
  return w;
}
async function play(t:TestContext,w:World){
  const browser=await chromium.launch({channel:'chrome',executablePath:process.env.CHROME_PATH});
  t.after(()=>browser.close());
  const p=await browser.newPage({viewport:{width:1366,height:768},reducedMotion:'reduce'});
  p.setDefaultTimeout(4000);
  const errors:string[]=[];
  p.on('pageerror',e=>errors.push(e.message));
  await p.clock.install({time:0});
  await p.goto(new URL('../../dist/index.html',import.meta.url).href);
  await p.evaluate(save=>localStorage.setItem('fog-harbor-world-v1',JSON.stringify(save)),w);
  await p.reload();
  await p.clock.pauseAt(5000);
  await p.click('#continue-game:enabled');
  await p.locator('#scene[data-phase='+w.ship.phase+']').waitFor();
  t.after(()=>assert.deepEqual(errors,[]));
  return p;
}

test('南帆港能一键查看岛后搜救、接报、查蓝白浮标，续玩后也可撤下',async t=>{
  const p=await play(t,home());
  const cue=p.locator('#inlet-cue'),desk=p.locator('#inlet-desk');
  assert.match(await cue.innerText(),/岛后搜救/);
  await cue.click();
  assert.ok(await desk.evaluate(n=>n.getBoundingClientRect().bottom<=document.querySelector('#station-scroll')!.getBoundingClientRect().bottom+1));
  await p.click('#inlet-action');
  assert.match(await cue.innerText(),/浮标/);
  await p.keyboard.press('m');
  assert.match(await p.innerText('#atlas-dialog'),/线索浮标/);
  await p.keyboard.press('m');
  await p.reload();
  await p.click('#continue-game:enabled');await p.locator('#inlet-cue').waitFor();
  assert.match(await cue.innerText(),/浮标/);
  await cue.click();await p.click('#inlet-action');
  assert.match(await cue.innerText(),/岛后搜救/);
});

for(const via of ['键盘','点击'])test('夜航发现补帆匠，'+via+'接上船后提示返程',async t=>{
  const w=home();
  acceptInlet(w);depart(w);w.progress.sunMs=300000;
  Object.assign(w.ship,{phase:'ashore',berth:'青帆集',point:[1325,1935],anchorUntil:60000});
  w.ship.inlet!.trail=1;
  const p=await play(t,w);
  await p.getByRole('button',{name:'返回船上',exact:true}).click();
  await p.getByRole('button',{name:'离岸续航',exact:true}).click();
  const cue=p.locator('#inlet-cue');
  assert.match(await cue.innerText(),/补帆匠.*E/s);
  if(via==='点击')await cue.click();
  else await p.keyboard.press('e');
  assert.equal(await p.innerText('#aboard'),'1/2');
  assert.match(await cue.innerText(),/回程|交接/);
  assert.ok(await p.isHidden('#rescue-offer'));
});

test('夜间视野外的求救红旗只在船头灯内显示，熄灯后海图和提示也不泄露位置',async t=>{
  const w=home();
  acceptInlet(w);depart(w);w.progress.sunMs=300000;
  Object.assign(w.ship,{phase:'ashore',berth:'青帆集',point:[1390,1855],heading:Math.atan2(80,-90),anchorUntil:60000});
  w.ship.inlet!.trail=1;
  const p=await play(t,w);
  await p.getByRole('button',{name:'返回船上',exact:true}).click();
  await p.getByRole('button',{name:'离岸续航',exact:true}).click();
  const flag=()=>p.locator('canvas#chart').evaluate((canvas:HTMLCanvasElement)=>{
    // 1.92 pixels per unit at 1366 × 768, red pennant just above the raft.
    const pixels=canvas.getContext('2d')!.getImageData(canvas.width/2-195,canvas.height/2+95,45,48).data;
    let red=0;
    for(let i=0;i<pixels.length;i+=4)if(pixels[i]>220&&pixels[i+1]<100&&pixels[i+2]<80)red++;
    return red;
  });
  assert.ok(await flag()>40);
  assert.match(await p.innerText('#inlet-cue'),/补帆匠/);
  await p.keyboard.press('l');await p.clock.fastForward(100);
  assert.equal(await flag(),0);
  assert.doesNotMatch(await p.innerText('#inlet-cue'),/补帆匠/);
  await p.keyboard.press('m');
  assert.doesNotMatch(await p.innerText('#atlas-dialog'),/补帆匠/);
});

test('小桌面窗口夜航绕岛遇上逐光乌贼时，能同时接人和熄灯，救援乘客留在船上',async t=>{
  const w=home();
  acceptInlet(w);depart(w);w.progress.sunMs=286000;
  Object.assign(w.ship,{phase:'ashore',berth:'青帆集',point:[1333,1914],
    heading:Math.atan2(80,-90),seed:2,anchorUntil:60000});
  w.ship.inlet!.trail=1;
  const p=await play(t,w);
  await p.setViewportSize({width:1024,height:660});
  await p.getByRole('button',{name:'返回船上',exact:true}).click();
  await p.getByRole('button',{name:'离岸续航',exact:true}).click();
  await p.clock.fastForward(14600);
  assert.match(await p.innerText('#alert-summary'),/逐光乌贼.*熄灯/);
  assert.match(await p.innerText('#inlet-cue'),/补帆匠.*接人/s);
  await p.click('#inlet-cue');
  await p.click('#bow-lamp');
  await p.clock.fastForward(2300);
  assert.equal(await p.innerText('#aboard'),'1/2');
  assert.match(await p.innerText('#inlet-cue'),/补帆匠在船上/);
  assert.match(await p.innerText('#feedback'),/逐光乌贼.*1 金币/);
  assert.equal(await p.getAttribute('#bow-lamp','aria-pressed'),'false');
});
