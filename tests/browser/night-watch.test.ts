import assert from 'node:assert/strict';
import test,{type TestContext} from 'node:test';
import {chromium} from 'playwright-core';
import {depart,newWorld} from '../../src/world/harbor.ts';

async function play(t:TestContext,time=0){
  const browser=await chromium.launch({channel:'chrome',executablePath:process.env.CHROME_PATH});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:1366,height:768},reducedMotion:'reduce'});
  page.setDefaultTimeout(3500);
  const w=newWorld('normal');
  w.progress.tutorial=true;w.progress.visited.push('潮门湾');w.progress.sunMs=time;
  depart(w);
  Object.assign(w.ship,{phase:'ashore',region:'潮门湾',berth:'青帆集',latch:'青帆集',
    point:[1500,1400],seed:3,anchorUntil:60000,heading:0});
  await page.clock.install({time:0});
  await page.goto(new URL('../../dist/index.html',import.meta.url).href);
  await page.evaluate(w=>localStorage.setItem('fog-harbor-world-v1',JSON.stringify(w)),w);
  await page.reload();
  await page.clock.pauseAt(5000);
  await page.click('#continue-game:enabled');
  await page.locator('#scene[data-phase=ashore]').waitFor();
  return page;
}
test('友岛可候至入夜，刷新仍是夜晚，按 L 和罗盘按钮都能操作船灯',async t=>{
  const page=await play(t);
  assert.match(await page.innerText('#sun-watch'),/白昼/);
  await page.getByRole('button',{name:'等到入夜',exact:true}).click();
  assert.match(await page.innerText('#sun-watch'),/夜晚/);
  await page.reload();await page.click('#continue-game:enabled');
  await page.getByRole('button',{name:'等到天亮',exact:true}).waitFor();
  await page.click('#action');await page.click('#action');
  assert.equal(await page.getAttribute('#bow-lamp','aria-pressed'),'true');
  await page.keyboard.press('l');
  assert.equal(await page.getAttribute('#bow-lamp','aria-pressed'),'false');
  await page.click('#bow-lamp');
  assert.equal(await page.getAttribute('#bow-lamp','aria-pressed'),'true');
  await page.keyboard.press('p');const before=await page.innerText('#sun-watch');
  await page.clock.fastForward(20000);
  assert.equal(await page.innerText('#sun-watch'),before);
});
test('真实航行从白昼过渡到黄昏，查海图时天色冻结，天亮前仍能操作船灯',async t=>{
  const page=await play(t,208000);
  await page.click('#action');await page.click('#action');
  assert.ok(await page.isHidden('#bow-lamp'));
  await page.clock.fastForward(2700);
  assert.match(await page.innerText('#sun-watch'),/黄昏/);
  assert.ok(await page.isVisible('#bow-lamp'));
  await page.keyboard.press('m');await page.clock.fastForward(50000);await page.keyboard.press('m');
  assert.match(await page.innerText('#sun-watch'),/黄昏/);
  await page.clock.fastForward(45000);
  assert.match(await page.innerText('#sun-watch'),/夜晚/);
  assert.equal(await page.getAttribute('#scene','data-period'),'night');
});
