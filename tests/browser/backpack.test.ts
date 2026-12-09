import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { chromium } from 'playwright-core';
import { depart, newWorld } from '../../src/world/harbor.ts';
import type { World } from '../../src/world/types.ts';

async function enterGame(t:TestContext,save?:World){
  const browser=await chromium.launch({channel:'chrome',executablePath:process.env.CHROME_PATH});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  page.setDefaultTimeout(5000);
  await page.goto(new URL('../../dist/index.html',import.meta.url).href);
  if(save){
    await page.evaluate(world=>localStorage.setItem('fog-harbor-world-v1',JSON.stringify(world)),save);
    await page.reload();
    await page.click('#continue-game:enabled');
  }else{
    await page.click('#choose-game');
    await page.click('#start-game');
  }
  await page.locator('#scene[data-phase="'+(save?.ship.phase??'port')+'"]').waitFor();
  return page;
}

const sources=[
  ['cruise',/初始|开局/],
  ['survey',/两路通邮.*空海归航/],
  ['bearing',/第一条外海邮路.*五星连珠/],
  ['aboutFace',/第一章.*湾口试航/],
  ['grapple',/青帆集.*帆具集市.*12\s*金币/],
  ['patchHull',/杉木坞.*船匠留的干衣/],
  ['rescueBoat',/双桅埠.*两碗热鱼汤/],
  ['soundReefs',/第十章.*青瓷测深/],
  ['ballast',/燕尾渡.*第十九章.*雷区报汛/],
  ['calmSeas',/避雷港.*第二十章.*长雷换防/],
] as const;

test('开局可用鼠标和键盘查阅全部十种技能的来源，只有已学技能可以装配',async t=>{
  const page=await enterGame(t);
  await page.keyboard.press('b');
  const tiles=page.locator('#bag-skills button');
  const ids=sources.map(([id])=>id);
  assert.deepEqual(await tiles.evaluateAll(nodes=>nodes.map(node=>node.dataset.gear)),ids);
  assert.match(await page.locator('#bag-skill-count').innerText(),/1\s*\/\s*10/);
  for(const slot of [0,1]){
    const offered=await page.locator('#equip-'+slot+' option').evaluateAll(nodes=>nodes.map(node=>node.getAttribute('value')));
    assert.deepEqual(offered.filter(id=>ids.some(skill=>skill===id)),['cruise']);
  }
  const tip=page.getByRole('tooltip');
  await page.click('#backpack-nav [aria-controls=bag-skills-title]');
  for(const [id,source] of sources){
    await page.keyboard.press('Tab');
    const tile=page.locator('#bag-skills [data-gear="'+id+'"]');
    assert.ok(await tile.evaluate(node=>node===document.activeElement),id);
    assert.equal(await tile.getAttribute('aria-describedby'),await tip.getAttribute('id'));
    assert.match(await tip.innerText(),source);
    const art=tile.locator('[aria-hidden=true]').first();
    const filter=await art.evaluate(node=>getComputedStyle(node).filter);
    if(id==='cruise')assert.doesNotMatch(filter,/grayscale\(1\)/);
    else{
      assert.match(filter,/grayscale\(1\)/,id);
      assert.match(await tile.innerText(),/未学/);
    }
  }
  await page.locator('#bag-skills [data-gear=grapple]').hover();
  assert.match(await tip.innerText(),/抛钩打捞/);
  assert.match(await tip.innerText(),/青帆集.*帆具集市.*12\s*金币/);
  assert.match(await tip.innerText(),/冷却\s*20\s*秒/);
  const illustrations=await tiles.locator('.gear-art').evaluateAll(nodes=>nodes.map(node=>{
    const art=getComputedStyle(node);
    return art.backgroundImage+' '+art.backgroundPosition;
  }));
  assert.equal(new Set(illustrations).size,10,'每个技能有独立的图标');
});

test('友岛交接后可换下放艇救人，学到抛钩时原格点亮且两个槽只可择一装配',async t=>{
  const save=newWorld('normal');
  depart(save);
  save.progress.tutorial=true;
  save.progress.visited.push('潮门湾');
  save.progress.aids.push('rescueBoat');
  save.progress.quests['side-shuangwei']='claimed';
  save.progress.rescued.push('西湾救生圈0','西湾救生圈1','西湾救生圈2');
  Object.assign(save.ship,{phase:'ashore',region:'潮门湾',berth:'青帆集',latch:'青帆集',point:[440,2600],
    coins:12,aboard:2,loadout:['rescueBoat',null]});
  save.ship.voyage.towedSurvivor='西湾救生圈2';
  const page=await enterGame(t,save);
  await page.keyboard.press('b');
  assert.ok(await page.locator('#equip-0').isDisabled());
  assert.ok(await page.locator('#equip-1').isEnabled());
  assert.match(await page.locator('#outfit-note').innerText(),/拖艇.*交接/);
  const before=await page.locator('#bag-skills button').evaluateAll(nodes=>nodes.map(node=>node.dataset.gear));
  await page.click('#backpack-close');
  await page.click('#island-deliver');
  await page.click('#station-shop');
  const grappleOffer=page.locator('.shop-card').filter({hasText:'抛钩打捞'});
  await grappleOffer.locator('.shop-buy').click();
  assert.equal(await grappleOffer.locator('.shop-buy').getAttribute('aria-disabled'),'true');
  assert.match(await grappleOffer.innerText(),/已学会/);
  await page.keyboard.press('b');
  assert.ok(await page.locator('#equip-0').isEnabled());
  assert.ok(await page.locator('#outfit-note').isHidden());
  assert.deepEqual(await page.locator('#bag-skills button').evaluateAll(nodes=>nodes.map(node=>node.dataset.gear)),before);
  const grapple=page.locator('#bag-skills [data-gear=grapple]');
  assert.doesNotMatch(await grapple.innerText(),/未学/);
  assert.doesNotMatch(await grapple.locator('[aria-hidden=true]').first().evaluate(node=>getComputedStyle(node).filter),/grayscale\(1\)/);
  await page.selectOption('#equip-0','grapple');
  assert.equal(await page.locator('#equip-0').inputValue(),'grapple');
  assert.equal(await page.locator('#equip-1 option[value=grapple]').count(),0);
  assert.match(await grapple.innerText(),/槽一/);
  await page.click('#backpack-close');
  await page.getByRole('button',{name:'返回船上',exact:true}).click();
  await page.getByRole('button',{name:'离岸续航',exact:true}).click();
  await page.keyboard.press('b');
  assert.deepEqual(await page.locator('#bag-skills button').evaluateAll(nodes=>nodes.map(node=>node.dataset.gear)),before);
  for(const slot of [0,1])assert.ok(await page.locator('#equip-'+slot).isDisabled());
});
