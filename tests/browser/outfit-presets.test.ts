import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { chromium } from 'playwright-core';
import { newWorld } from '../../src/world/harbor.ts';
import type { World } from '../../src/world/types.ts';

async function play(t:TestContext,w:World){
  const browser=await chromium.launch({channel:'chrome',executablePath:process.env.CHROME_PATH});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:1366,height:768},reducedMotion:'reduce'});
  page.setDefaultTimeout(5000);
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  t.after(()=>assert.deepEqual(errors,[]));
  await page.goto(new URL('../../dist/index.html',import.meta.url).href);
  await page.evaluate(save=>localStorage.setItem('fog-harbor-world-v1',JSON.stringify(save)),w);
  await page.reload();await page.click('#continue-game:enabled');
  await page.locator('#scene[data-phase='+w.ship.phase+']').waitFor();
  await page.keyboard.press('b');
  await page.click('#outfit-presets-toggle');
  return page;
}

test('推荐配装可一键套用，自定义数量、空槽、取消与确认覆盖都随本局存档',async t=>{
  const w=newWorld('normal');
  delete w.progress.pilotIntroPending;delete w.progress.firstSailLesson;
  w.progress.pilotLessons={outfit:true};w.progress.quests['main-first']='active';
  const page=await play(t,w);
  const panel=page.locator('#outfit-presets'),result=panel.getByRole('status');
  const click=(name:string)=>panel.getByRole('button',{name,exact:true}).click();
  const preset=(key:string)=>panel.locator('[data-outfit='+key+']').click();
  await preset('voyage');
  assert.equal(await page.inputValue('#equip-0'),'cruise');
  assert.equal(await page.inputValue('#equip-1'),'sailfish');
  assert.equal(await page.inputValue('#equip-count-1'),'2');
  assert.match(await result.innerText(),/已套用.*自动巡航.*旗鱼快帆 ×2/);
  await page.selectOption('#equip-count-1','1');
  await page.selectOption('#equip-0','');
  await click('保存当前到自定义 1');
  assert.match(await result.innerText(),/已保存.*空槽.*旗鱼快帆 ×1/);
  await preset('danger');
  assert.match(await result.innerText(),/部分套用.*龟甲护板.*海上补漏未学/);
  await click('覆盖自定义 1');await click('取消');await click('套用自定义 1');
  assert.equal(await page.inputValue('#equip-0'),'');
  assert.equal(await page.inputValue('#equip-count-1'),'1');
  await preset('voyage');await click('覆盖自定义 1');await click('确认覆盖自定义 1');
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem('fog-harbor-world-v1')!).progress.outfitPresets?.[0]?.[1]?.quantity===2);
  await page.reload();await page.click('#continue-game:enabled');
  await page.locator('#scene[data-phase=port]').waitFor();
  await page.keyboard.press('b');await page.click('#outfit-presets-toggle');
  await preset('danger');await click('套用自定义 1');
  assert.equal(await page.inputValue('#equip-0'),'cruise');
  assert.equal(await page.inputValue('#equip-count-1'),'2');
  assert.ok(await panel.evaluate(node=>node.scrollWidth===node.clientWidth&&
    node.getBoundingClientRect().bottom<=document.getElementById('backpack-body')!.getBoundingClientRect().bottom));
  await page.keyboard.press('b');await page.click('#action');
  await page.locator('#scene[data-phase=sailing]').waitFor();
  await page.keyboard.press('b');await page.click('#outfit-presets-toggle');
  assert.equal(await panel.locator('button:enabled').count(),0);
  assert.match(await panel.innerText(),/航行中仅可查看/);
});

test('友岛上套用方案时拖艇保留锁定，余下两槽可正常调整',async t=>{
  const w=newWorld('normal');
  w.progress.tutorial=true;w.progress.visited.push('潮门湾');
  w.progress.blueprints.push('instrumentRack');
  w.progress.quests['side-shuangwei']='claimed';w.progress.aids.push('rescueBoat');
  w.progress.rescued.push('西湾救生圈0','西湾救生圈1','西湾救生圈2');
  Object.assign(w.ship,{phase:'ashore',region:'潮门湾',berth:'青帆集',latch:'青帆集',point:[440,2600],
    aboard:2,loadout:['rescueBoat',null,null],rounds:[0,0,0],slotReserves:[0,0,0]});
  w.ship.inventory.waterBag=2;
  w.ship.voyage.towedSurvivor='西湾救生圈2';
  const page=await play(t,w);
  await page.click('[data-outfit=voyage]');
  assert.equal(await page.inputValue('#equip-0'),'rescueBoat');
  assert.equal(await page.inputValue('#equip-1'),'sailfish');
  assert.equal(await page.inputValue('#equip-2'),'waterBag');
  assert.match(await page.locator('#outfit-presets [role=status]').innerText(),/拖艇/);
  assert.ok(await page.locator('#equip-0').isDisabled());
});
