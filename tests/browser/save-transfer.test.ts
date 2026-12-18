import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { chromium, type Page } from 'playwright-core';
import { newWorld } from '../../src/world/harbor.ts';

const key='fog-harbor-world-v1';
const url=new URL('../../dist/index.html',import.meta.url).href;
const options={viewport:{width:1366,height:768},offline:true};
const saved=(page:Page)=>page.evaluate(key=>localStorage.getItem(key),key);

async function choose(page:Page,buffer:Buffer){
  const picker=page.waitForEvent('filechooser');
  await page.click('#import-save');
  await (await picker).setFiles({name:'航程.json',mimeType:'application/json',buffer});
}

test('离线导出到另一份浏览器配置，预览、取消及读取损坏文件都不会替换进度',async t=>{
  const browser=await chromium.launch({channel:'chrome',executablePath:process.env.CHROME_PATH});
  t.after(()=>browser.close());
  const source=await browser.newPage(options);
  const target=await browser.newPage(options);
  const errors:string[]=[];
  for(const page of [source,target]){
    page.setDefaultTimeout(6000);
    page.on('pageerror',error=>errors.push(error.message));
  }
  const w=newWorld('hard');
  w.ship.coins=99;
  w.progress.playtime!.totalMs=923000;
  await source.addInitScript(({key,w})=>localStorage.setItem(key,JSON.stringify(w)),{key,w});
  await source.goto(url);
  await source.click('#save-manager');
  const download=source.waitForEvent('download');
  await source.click('#export-save');
  const file=await download;
  assert.equal(file.suggestedFilename(),'雾港引航-存档.json');
  const buffer=await readFile(await file.path());
  assert.equal(JSON.parse(buffer.toString()).ship.coins,99);

  await target.goto(url);
  await target.click('#save-manager');
  await target.locator('#save-dialog').waitFor();
  assert.ok(await target.isDisabled('#export-save'));
  const initial=await saved(target);
  await choose(target,Buffer.from('{'));
  await target.locator('#save-feedback:not(:empty)').waitFor();
  assert.match(await target.innerText('#save-feedback'),/无法读取/);
  assert.equal(await saved(target),initial);
  await choose(target,buffer);
  await target.locator('#confirm-dialog').waitFor();
  assert.match(await target.innerText('#confirm-detail'),/西湾邮埠.*困难.*99.*00:15:23/);
  await target.click('#confirm-cancel');
  assert.equal(await saved(target),initial);
  await target.click('#save-manager');
  await choose(target,buffer);
  await target.click('#confirm-proceed');
  await target.locator('#continue-game:enabled').waitFor();
  const imported=await saved(target);
  assert.notEqual(JSON.parse(imported!).id,w.id);
  assert.equal(JSON.parse(imported!).progress.playtime.totalMs,923000);
  await target.click('#save-manager');
  await choose(target,buffer);
  await target.locator('#confirm-dialog').waitFor();
  assert.match(await target.innerText('#confirm-detail'),/替换本地存档/);
  await target.click('#confirm-cancel');
  assert.equal(await saved(target),imported);
  await target.reload();
  await target.click('#continue-game:enabled');
  await target.locator('#scene[data-phase=port]').waitFor();
  assert.equal(await target.innerText('#coins'),'99');
  assert.deepEqual(errors,[]);
});

test('预览后其他窗口改过进度，确认导入会取消并载入最新存档',async t=>{
  const browser=await chromium.launch({channel:'chrome',executablePath:process.env.CHROME_PATH});
  t.after(()=>browser.close());
  const context=await browser.newContext(options);
  context.setDefaultTimeout(6000);
  const page=await context.newPage();
  await page.goto(url);
  await page.click('#save-manager');
  await choose(page,Buffer.from(JSON.stringify(newWorld('easy'))));
  await page.locator('#confirm-dialog').waitFor();
  const other=await context.newPage();
  await other.goto(url);
  await other.click('#choose-game');
  await other.click('#start-game');
  await other.locator('#scene[data-phase=port]').waitFor();
  await other.waitForFunction(key=>JSON.parse(localStorage.getItem(key)!).ship.phase==='port',key);
  const latest=JSON.parse((await saved(other))!);
  await page.click('#confirm-proceed');
  await page.waitForFunction(()=>document.querySelector('#start-status')!.textContent!.includes('已载入最新进度'));
  const stillCurrent=JSON.parse((await saved(page))!);
  assert.equal(stillCurrent.id,latest.id);
  assert.equal(stillCurrent.ship.difficulty,'normal');
});
