import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test, { type TestContext } from 'node:test';
import { chromium } from 'playwright-core';
import { regions } from '../../src/world/atlas.ts';
import { newWorld } from '../../src/world/harbor.ts';

const primary='fog-harbor-world-v1',backup='fog-harbor-world-backup-v1';
const damaged='{"version":1,';
async function openTitle(t:TestContext,recoverable:boolean){
  const browser=await chromium.launch({channel:'chrome',executablePath:process.env.CHROME_PATH});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:1366,height:768},reducedMotion:'reduce'});
  page.setDefaultTimeout(5000);
  const world=newWorld('hard');
  world.ship.coins=143;
  delete world.progress.pilotIntroPending;
  delete world.progress.pilotLessons;
  await page.addInitScript(({primary,backup,damaged,world,recoverable})=>{
    if(sessionStorage.getItem('recovery-fixture')||localStorage.getItem(primary)!==null)return;
    sessionStorage.setItem('recovery-fixture','1');
    localStorage.setItem(primary,damaged);
    if(recoverable){
      localStorage.setItem('fog-harbor-world-id',world.id);
      localStorage.setItem(backup,JSON.stringify(world));
    }
  },{primary,backup,damaged,world,recoverable});
  await page.goto(new URL('../../index.html',import.meta.url).href);
  await page.locator('#save-recovery').waitFor();
  return page;
}

test('标题页可以下载原档、取消恢复，确认后从备份继续',async t=>{
  const page=await openTitle(t,true);
  assert.equal(await page.innerText('#continue-game'),'恢复备份');
  assert.match(await page.innerText('#continue-detail'),/西湾邮埠.*困难/);
  const downloaded=page.waitForEvent('download');
  await page.click('#export-damaged');
  const file=await downloaded;
  assert.equal(await readFile(await file.path(),'utf8'),damaged);
  await page.click('#continue-game');
  await page.click('#confirm-cancel');
  assert.equal(await page.evaluate(key=>localStorage.getItem(key),primary),damaged);
  await page.click('#continue-game');
  await page.click('#confirm-proceed');
  await page.locator('#scene[data-phase=port]').waitFor();
  assert.equal(await page.innerText('#coins'),'143');
  const restored=await page.evaluate(key=>localStorage.getItem(key),primary);
  assert.equal(JSON.parse(restored!).ship.coins,143);
  assert.equal(await page.evaluate(key=>localStorage.getItem(key),backup),restored);
  await page.reload();
  await page.locator('#continue-game:enabled').waitFor();
  assert.equal(await page.innerText('#continue-game'),'继续游戏');
  assert.ok(await page.locator('#save-recovery').isHidden());
  await page.click('#continue-game');
  await page.locator('#scene[data-phase=port]').waitFor();
  assert.equal(await page.innerText('#coins'),'143');
});

test('无备份时标题页明确提示，开始新游戏前保留损坏的记录并要求确认',async t=>{
  const page=await openTitle(t,false);
  assert.ok(await page.isDisabled('#continue-game'));
  assert.match(await page.innerText('#continue-detail'),/未找到同一局的有效备份/);
  await page.click('#choose-game');
  await page.click('#start-game');
  await page.click('#confirm-cancel');
  assert.equal(await page.evaluate(key=>localStorage.getItem(key),primary),damaged);
  await page.click('#start-game');
  await page.click('#confirm-proceed');
  await page.locator('#scene[data-phase=port]').waitFor();
  assert.equal(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)!).ship.difficulty,primary),'normal');
  assert.ok(await page.evaluate(original=>Object.entries(localStorage).some(([key,value])=>
    key.startsWith('fog-harbor-world-damaged/')&&value===original),damaged));
});

test('同局两页切换后立即显示较长计时，连续两次装配和刷新都保留该时长',async t=>{
  const browser=await chromium.launch({channel:'chrome',executablePath:process.env.CHROME_PATH});
  t.after(()=>browser.close());
  const context=await browser.newContext({viewport:{width:1366,height:768},reducedMotion:'reduce'});
  context.setDefaultTimeout(6000);
  await context.clock.install({time:0});
  const world=newWorld('normal');
  delete world.progress.pilotIntroPending;
  delete world.progress.firstSailLesson;
  delete world.progress.pilotLessons;
  const first=await context.newPage(),second=await context.newPage();
  const url=new URL('../../dist/index.html',import.meta.url).href;
  await first.addInitScript(({primary,world})=>{
    if(!localStorage.getItem(primary))localStorage.setItem(primary,JSON.stringify(world));
  },{primary,world});
  for(const page of [first,second]){
    await page.goto(url);
    await page.locator('#continue-game:enabled').waitFor();
  }
  await context.clock.pauseAt(10000);
  await first.click('#continue-game');
  await first.click('#station-guide');
  assert.equal(await first.innerText('#active-time'),'00:00:00');
  await first.evaluate(()=>window.dispatchEvent(new Event('blur')));
  await second.click('#continue-game');
  await second.locator('#scene:visible').waitFor();
  await context.clock.fastForward(60200);
  await second.evaluate(()=>window.dispatchEvent(new Event('blur')));
  await second.waitForFunction(()=>JSON.parse(localStorage.getItem('fog-harbor-world-clock-v1')??'null')?.playtime.totalMs>=60000);
  await first.bringToFront();
  await first.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await first.locator('#active-time').filter({hasText:'00:01:00'}).waitFor();
  await first.keyboard.press('b');
  for(const [slot,id] of ['sailfish','turtle'].entries()){
    await context.clock.fastForward(1000);
    await first.click('#bag-items [data-gear='+id+']');
    await first.waitForFunction(({primary,slot,id})=>JSON.parse(localStorage.getItem(primary)!).ship.loadout[slot]===id,{primary,slot,id});
    const time=await first.evaluate(key=>JSON.parse(localStorage.getItem(key)!).progress.playtime.totalMs,primary);
    assert.ok(time>=61000+slot*1000);
  }
  assert.ok(await first.locator('#save-status').isHidden());
  await first.reload();
  await first.click('#continue-game:enabled');
  await first.click('#station-guide');
  assert.equal(await first.innerText('#active-time'),'00:01:02');
});

test('自动计时写盘前读取旧友岛档，前台用时在界面和新存档中都不回退',async t=>{
  const browser=await chromium.launch({channel:'chrome',executablePath:process.env.CHROME_PATH});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:1366,height:768},reducedMotion:'reduce'});
  page.setDefaultTimeout(5000);
  await page.clock.install({time:0});
  const world=newWorld('normal');
  delete world.progress.pilotIntroPending;
  delete world.progress.firstSailLesson;
  delete world.progress.pilotLessons;
  const region=regions['潮门湾'],place=region.places.find(p=>p.id==='青帆集')!;
  world.progress.visited.push(region.id);
  const old=structuredClone(world);
  Object.assign(old.ship,{region:region.id,phase:'ashore',berth:place.id,point:[...place.point]});
  delete old.progress.playtime;
  world.progress.playtime={totalMs:100000,chapters:[100000]};
  await page.addInitScript(({primary,world,old})=>{
    localStorage.setItem(primary,JSON.stringify(world));
    localStorage.setItem('fog-harbor-world-island-v1',JSON.stringify(old));
  },{primary,world,old});
  await page.goto(new URL('../../dist/index.html',import.meta.url).href);
  await page.locator('#continue-game:enabled').waitFor();
  await page.clock.pauseAt(10000);
  await page.click('#continue-game');
  await page.locator('#scene[data-phase=port]').waitFor();
  // A full save starts a fresh 2.5-second interval before the next timer write.
  await page.keyboard.press('b');
  await page.click('#bag-items [data-gear=sailfish]');
  await page.waitForFunction(key=>JSON.parse(localStorage.getItem(key)!).ship.loadout[0]==='sailfish',primary);
  await page.click('#backpack-close');
  await page.click('#station-guide');
  await page.clock.fastForward(2200);
  assert.equal(await page.innerText('#active-time'),'00:01:42');
  assert.equal(await page.evaluate(()=>localStorage.getItem('fog-harbor-world-clock-v1')),null);
  await page.click('#restore');
  await page.click('#confirm-proceed');
  await page.locator('#scene[data-phase=ashore]').waitFor();
  await page.click('#station-guide');
  assert.equal(await page.innerText('#active-time'),'00:01:42');
  const time=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)!).progress.playtime,primary);
  assert.ok(time.totalMs>=102000);
  assert.deepEqual(time.chapters,[time.totalMs]);
});
