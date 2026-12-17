import assert from 'node:assert/strict';
import test from 'node:test';
import { chromium, type Page } from 'playwright-core';
import { depart, newWorld } from '../../src/world/harbor.ts';

async function night(page:Page,lit:boolean){
  page.setDefaultTimeout(4000);
  const errors:string[]=[];
  page.on('pageerror',error=>errors.push(error.message));
  const w=newWorld('normal');
  w.progress.tutorial=true;w.progress.quests['main-first']='claimed';
  w.progress.sunMs=300000;
  if(!lit)w.progress.lampOff=true;
  w.progress.visited.push('潮门湾');
  depart(w);
  Object.assign(w.ship,{phase:'ashore',region:'潮门湾',berth:'青帆集',latch:'青帆集',
    point:[440,650],heading:0,seed:234,anchorUntil:60000});
  await page.clock.install({time:0});
  await page.goto(new URL('../../dist/index.html',import.meta.url).href);
  await page.evaluate(w=>localStorage.setItem('fog-harbor-world-v1',JSON.stringify(w)),w);
  await page.reload();
  await page.clock.pauseAt(5000);
  await sail(page);
  return errors;
}
async function sail(page:Page){
  await page.click('#continue-game:enabled');
  await page.getByRole('button',{name:'返回船上',exact:true}).click();
  await page.getByRole('button',{name:'离岸续航',exact:true}).click();
}

for(const lit of [true,false])test(lit?'夜里熄灯躲过逐光乌贼，手记可读':'回应星灯鲸并查看图文手记',async t=>{
  const browser=await chromium.launch({channel:'chrome',executablePath:process.env.CHROME_PATH});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:1366,height:768}});
  const errors=await night(page,lit);
  await page.clock.fastForward(10000);
  assert.match(await page.innerText('#alert-summary'),lit?/逐光乌贼.*L 熄灯/:/星灯鲸.*L 点亮/);
  await page.keyboard.press('l');
  await page.clock.fastForward(2900);
  assert.match(await page.innerText('#feedback'),lit?/逐光乌贼.*1 金币/:/星灯鲸.*补绘.*1 金币/);
  await page.keyboard.press('j');await page.click('#station-notebook');
  await page.click('#notebook-monsters summary');
  const notes=page.locator('#notebook-monsters');
  const text=await notes.innerText();
  assert.match(text,lit?/逐光乌贼/:/星灯鲸/);
  assert.match(text,/初见于潮门湾/);
  assert.match(text,/已记录习性/);
  assert.doesNotMatch(text,lit?/星灯鲸/:/逐光乌贼/);
  assert.ok(await notes.locator('canvas').isVisible());
  assert.equal(await page.locator('#notebook-species input').count(),0);
  assert.deepEqual(errors,[]);
});

test('星灯鲸只在初见与跃出时发声，查图立即停声，单独静音在重开后保留',async t=>{
  const browser=await chromium.launch({channel:'chrome',executablePath:process.env.CHROME_PATH});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:1366,height:768}});
  await page.addInitScript(()=>{
    const node=AudioBufferSourceNode.prototype,{start,stop}=node;
    node.start=function(...args){
      const samples=this.buffer!.getChannelData(0);
      const peak=samples.reduce((max,value)=>Math.max(max,Math.abs(value)),0);
      if(!this.loop&&peak>.025&&peak<.35&&this.buffer!.duration<3)document.body.dataset.song=(document.body.dataset.song??'')+'♪';
      return start.apply(this,args);
    };
    node.stop=function(...args){
      document.body.dataset.stopped='true';
      return stop.apply(this,args);
    };
  });
  const errors=await night(page,false);
  const songs=()=>page.locator('body').getAttribute('data-song');
  assert.equal(await songs(),null);
  await page.clock.fastForward(10000);
  assert.equal(await songs(),'♪');
  await page.keyboard.press('m');
  assert.equal(await page.locator('body').getAttribute('data-stopped'),'true');
  await page.keyboard.press('Escape');await page.clock.fastForward(250);
  assert.equal(await songs(),'♪');
  await page.keyboard.press('l');await page.clock.fastForward(2600);
  assert.equal(await songs(),'♪♪');
  await page.keyboard.press('j');await page.click('#station-guide');
  await page.click('#whale-sound');
  assert.equal(await page.innerText('#whale-sound'),'鲸歌音 关');
  assert.equal(await page.evaluate(()=>localStorage.getItem('fog-harbor-heartbeat-muted')),null);
  await page.reload();
  assert.equal(await page.getAttribute('#whale-sound','aria-pressed'),'false');
  await sail(page);await page.clock.fastForward(10000);
  assert.match(await page.innerText('#alert-summary'),/星灯鲸/);
  await page.keyboard.press('l');await page.clock.fastForward(2600);
  assert.equal(await songs(),null);
  assert.deepEqual(errors,[]);
});

test('无音频设备也能点灯回应星灯鲸',async t=>{
  const browser=await chromium.launch({channel:'chrome',executablePath:process.env.CHROME_PATH});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:1366,height:768}});
  await page.addInitScript(()=>Object.defineProperty(window,'AudioContext',{value:class {constructor(){throw Error('no device');}}}));
  const errors=await night(page,false);
  await page.clock.fastForward(10000);
  assert.ok(await page.locator('#whale-sound').evaluate(el=>el.hasAttribute('hidden')));
  await page.keyboard.press('l');await page.clock.fastForward(2600);
  assert.match(await page.innerText('#feedback'),/星灯鲸.*补绘/);
  assert.deepEqual(errors,[]);
});
