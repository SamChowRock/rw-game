import assert from 'node:assert/strict';
import test, {type TestContext} from 'node:test';
import {chromium} from 'playwright-core';
import {depart,newWorld} from '../../src/world/harbor.ts';

async function setSail(t:TestContext,supplies:number,hp=12,anchorUntil=60000,heading=0){
  const browser=await chromium.launch({channel:'chrome',executablePath:process.env.CHROME_PATH});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:1366,height:768}});
  page.setDefaultTimeout(4000);
  const w=newWorld('normal');
  w.progress.tutorial=true;
  w.progress.visited.push('潮门湾');
  depart(w);
  Object.assign(w.ship,{phase:'ashore',region:'潮门湾',berth:'青帆集',latch:'青帆集',
    point:[1500,1400],supplies,hp,heading,seed:3,anchorUntil});
  w.ship.voyage.passage={random:181,remaining:2000,bag:[],recent:[],
    active:hp===1?[{kind:'logs',point:[1522,1400],expiresAt:45000}]:[]};
  await page.clock.install({time:0});
  await page.goto(new URL('../../dist/index.html',import.meta.url).href);
  await page.evaluate(w=>localStorage.setItem('fog-harbor-world-v1',JSON.stringify(w)),w);
  await page.reload();
  const resume=async()=>{
    await page.click('#continue-game:enabled');
    await page.getByRole('button',{name:'返回船上',exact:true}).click();
    await page.getByRole('button',{name:'离岸续航',exact:true}).click();
  };
  await page.clock.pauseAt(5000);
  await resume();
  return {page,resume};
}

test('平稳航行自动收起细节，H 可常显，续玩保持选择，余粮告急时自动展开',async t=>{
  const {page,resume}=await setSail(t,8);
  const heading=page.locator('#heading');
  assert.ok(await heading.isVisible());
  await page.clock.fastForward(9000);
  assert.ok(await heading.isHidden());
  for(const id of ['hp','supplies','steering-mode'])assert.ok(await page.isVisible('#'+id));
  await page.keyboard.press('h');
  assert.ok(await heading.isVisible());
  await page.reload();
  await resume();
  await page.clock.fastForward(9000);
  assert.ok(await heading.isVisible());
  await page.click('#instruments-mode');
  assert.ok(await heading.isHidden());
  await page.clock.fastForward(11500);
  assert.ok(await page.isVisible('#supply-warning'));
  assert.ok(await heading.isVisible());
});

test('断粮复盘列出实际航段和消耗，接受救援后退出复盘并补满',async t=>{
  const {page}=await setSail(t,1);
  await page.clock.fastForward(10500);
  assert.equal(await page.getAttribute('#scene','data-phase'),'lost');
  const report=page.locator('#loss-review');
  assert.ok(await report.isVisible());
  assert.match(await report.innerText(),/西湾邮埠.*潮门湾/);
  assert.match(await report.innerText(),/00:00:10/);
  assert.match(await report.innerText(),/航时 1 点/);
  assert.match(await report.innerText(),/补给桶|补满/);
  await page.keyboard.press('j');
  assert.ok(await report.isHidden());
  await page.keyboard.press('j');
  assert.ok(await report.isVisible());
  await page.click('#action');
  assert.equal(await page.getAttribute('#scene','data-phase'),'port');
  assert.ok(await report.isHidden());
  assert.equal(await page.innerText('#supplies'),'36/36');
});

test('查图不消耗收起仪表前的航时，收起后倒退会立即显示真实航迹',async t=>{
  // Bow north, wind south. When the anchor expires the boat drifts astern.
  const {page}=await setSail(t,25,12,10000,-Math.PI/2);
  await page.keyboard.press('m');
  await page.clock.fastForward(12000);
  await page.keyboard.press('m');
  assert.ok(await page.isVisible('#heading'));
  await page.clock.fastForward(9100);
  assert.ok(await page.isHidden('#heading'));
  await page.clock.fastForward(1500);
  assert.ok(await page.isVisible('#heading'));
  assert.match(await page.innerText('#drift-angle'),/倒退/);
});

test('漂木致沉时报告实际扣血与避让办法',async t=>{
  const {page}=await setSail(t,25,1);
  await page.keyboard.down('ArrowRight');
  await page.clock.fastForward(1600);
  await page.keyboard.up('ArrowRight');
  assert.equal(await page.getAttribute('#scene','data-phase'),'lost');
  assert.ok(await page.isVisible('#loss-review'));
  assert.match(await page.innerText('#loss-review'),/漂木 1 点/);
  assert.match(await page.innerText('#loss-review'),/虚线|橙圈/);
});
