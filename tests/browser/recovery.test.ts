import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test, { type TestContext } from 'node:test';
import { chromium } from 'playwright-core';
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
    if(localStorage.getItem(primary)!==null)return;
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
  await page.reload();
  await page.locator('#continue-game:enabled').waitFor();
  assert.equal(await page.innerText('#continue-game'),'继续游戏');
  assert.ok(await page.locator('#save-recovery').isHidden());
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
