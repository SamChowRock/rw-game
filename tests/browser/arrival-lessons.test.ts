import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { chromium } from 'playwright-core';
import { portLocation } from '../../src/world/atlas.ts';
import { arrive, newWorld } from '../../src/world/harbor.ts';
import type { World } from '../../src/world/types.ts';

async function continueAt(t:TestContext,world:World,simulatedTime=false){
  const browser=await chromium.launch({channel:'chrome',executablePath:process.env.CHROME_PATH});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:1366,height:768},reducedMotion:'reduce'});
  page.setDefaultTimeout(5000);
  if(simulatedTime)await page.clock.install();
  await page.goto(new URL('../../index.html',import.meta.url).href);
  await page.evaluate(w=>localStorage.setItem('fog-harbor-world-v1',JSON.stringify(w)),world);
  await page.reload();
  await page.click('#continue-game:enabled');
  return page;
}

for(const accepted of [true,false]){
  test(accepted?'抵港可收起任务卡，再循箭头亲手交付':'漏领先抵港可以现场补领、读对话并交付',async t=>{
    const world=newWorld('normal');
    if(accepted)world.progress.quests['main-first']='active';
    const {place}=portLocation('引航港');
    world.ship.phase='sailing';world.ship.point=[...place.point];
    assert.ok(arrive(world,place.id));
    const page=await continueAt(t,world);
    const coach=page.locator('#pilot-coach');
    await page.locator(accepted?'#pilot-coach[data-step=hand-in-claim]':'#pilot-coach[data-step=hand-in-accept]').waitFor();
    assert.ok(await page.locator('#chart-commission').isHidden());
    await page.click('#station-close');
    const entry=page.locator('#quest-track.coach-arrow');
    await entry.waitFor();
    assert.match(await entry.evaluate(node=>getComputedStyle(node,'::before').content),/⬅/);
    await page.click('#action',{force:true});
    assert.equal(await page.locator('#scene').getAttribute('data-phase'),'port');
    await page.keyboard.press('j');
    await page.locator('#quest-action.coach-target').waitFor();
    if(!accepted){
      await page.click('#quest-action');
      await page.click('#quest-next');
      await page.getByRole('button',{name:'去交付'}).click();
      await page.locator('#pilot-coach[data-step=hand-in-claim]').waitFor();
    }
    assert.equal(await page.locator('#quest-action').innerText(),'交付并领奖');
    await page.keyboard.press('Enter');
    await page.locator('#pilot-coach[data-step=hand-in-receipt]').waitFor();
    assert.match(await coach.innerText(),/潮门湾小地图/);
    assert.match(await coach.innerText(),/分区绘图/);
    await page.click('#coach-action');
    assert.ok(await page.locator('#chart-commission').isVisible());
    await page.waitForFunction(()=>JSON.parse(localStorage.getItem('fog-harbor-world-v1')!).progress.pilotLessons['first-hand-in']);
    const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('fog-harbor-world-v1')!) as World);
    assert.equal(saved.progress.quests['main-first'],'claimed');
    assert.equal(saved.ship.berth,'引航港');
    if(accepted){
      // The first chapter also unlocks the captain's first permanent skill.
      await page.locator('#pilot-coach[data-step=equip-skill-open]').waitFor();
      await page.keyboard.press('b');
      await page.getByRole('button',{name:'已找到技能'}).click();
      await page.keyboard.press('b');
      await page.locator('#backpack-dialog').waitFor({state:'hidden'});
      await page.click('#quest-action');
      await page.click('#quest-next');
      await page.click('#quest-next');
      await page.locator('#quest-dialog').waitFor({state:'hidden'});
      assert.match(await page.innerText('#quest-track'),/两路通邮/);
      assert.match(await page.locator('#chart-commission').evaluate(b=>getComputedStyle(b,'::before').content),/⬅/);
      await page.click('#action');
      await page.click('#depart-with-quest');
      await page.locator('#quest-routes[open]').waitFor();
      await page.click('#action');
      await page.locator('#scene[data-phase=sailing]').waitFor();
    }
  });
}

test('未接人也能在湾口灯练习，重试时航程停住，命中立即实际点灯',async t=>{
  const w=newWorld('normal');
  delete w.progress.firstSailLesson;delete w.progress.pilotIntroPending;
  w.progress.pilotLessons={outfit:true,lookout:true};
  w.progress.quests['main-first']='active';
  w.ship.seed=2;
  const page=await continueAt(t,w,true);
  await page.click('#action');
  await page.keyboard.down('ArrowRight');
  const practice=page.locator('#pilot-coach[data-step=bay-lamp]');
  for(let seconds=0;seconds<95&&!(await practice.isVisible());seconds++){
    // This seed carries the ship north of the lamp. Correct south after the first net.
    if(seconds===44)await page.keyboard.down('ArrowDown');
    if(seconds===46)await page.keyboard.up('ArrowDown');
    await page.clock.fastForward(1000);
  }
  assert.ok(await practice.isVisible(),await page.locator('#scene').innerText());
  await page.keyboard.up('ArrowRight');
  const before=await page.locator('#ship-readings,#sailing-readings,#needle').allInnerTexts();
  const actualNeedle=await page.locator('#needle').getAttribute('style');
  const position=()=>page.locator('.pilot-lamp-meter .needle').evaluate(el=>parseFloat((el as HTMLElement).style.left));
  for(let i=0;i<10&&await position()>9&&await position()<91;i++)await page.clock.fastForward(400);
  await page.keyboard.press('Space');
  assert.match(await practice.innerText(),/再试一次/);
  await page.clock.fastForward(12000);
  assert.deepEqual(await page.locator('#ship-readings,#sailing-readings,#needle').allInnerTexts(),before);
  assert.equal(await page.locator('#needle').getAttribute('style'),actualNeedle);
  for(let i=0;i<20&&Math.abs(await position()-50)>8;i++)await page.clock.fastForward(200);
  await page.click('#coach-action');
  await practice.waitFor({state:'hidden'});
  assert.ok(await page.locator('#instruments').isHidden(),'点亮后无需再次发信');
  assert.match(await page.locator('#aboard').innerText(),/^0\//);
  assert.match(await page.locator('#feedback').innerText(),/完美点亮/);
  await page.keyboard.press('b');
  await page.reload();
  await page.click('#continue-game:enabled');
  assert.equal(await page.locator('#port-name').innerText(),'西湾邮埠');
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('fog-harbor-world-v1')!) as World);
  assert.equal(saved.progress.pilotLessons?.['bay-lamp'],true);
  assert.equal(saved.progress.lights['湾口灯'],undefined);
});

test('旧档在引航港解缆前补领首章会留港交差',async t=>{
  const world=newWorld('normal');
  delete world.progress.pilotLessons;
  world.ship.phase='sailing';world.ship.point=[...portLocation('引航港').place.point];
  assert.ok(arrive(world,'引航港'));
  const page=await continueAt(t,world);
  await page.click('#station-close');
  await page.click('#action');
  await page.getByRole('button',{name:'补领并留港交付'}).click();
  await page.click('#quest-next');
  await page.getByRole('button',{name:'去交付'}).click();
  assert.equal(await page.locator('#scene').getAttribute('data-phase'),'port');
  await page.click('#station-close');
  await page.click('#action');
  await page.getByRole('button',{name:'返回交付并领奖'}).click();
  await page.getByRole('button',{name:'交付并领奖',exact:true}).click();
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem('fog-harbor-world-v1')!).progress.quests['main-first']==='claimed');
});
