import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { chromium } from 'playwright-core';
import { depart, newWorld } from '../../src/world/harbor.ts';
import type { World } from '../../src/world/types.ts';
import { readPilotIntro } from './pilot-intro.ts';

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
    await readPilotIntro(page);
  }
  await page.locator('#scene[data-phase="'+(save?.ship.phase??'port')+'"]').waitFor();
  return page;
}

const sources=[
  ['cruise',/初始|开局/],
  ['survey',/两路通邮.*空海归航/],
  ['bearing',/第一条外海邮路.*五星连珠/],
  ['aboutFace',/第一章.*湾口试航/],
  ['seaBrake',/第一章.*湾口试航/],
  ['grapple',/青帆集.*帆具集市.*12\s*金币/],
  ['patchHull',/杉木坞.*船匠留的干衣/],
  ['rescueBoat',/双桅埠.*两碗热鱼汤/],
  ['soundReefs',/第十章.*青瓷测深/],
  ['ballast',/燕尾渡.*第十九章.*雷区报汛/],
  ['calmSeas',/避雷港.*第二十章.*长雷换防/],
] as const;

test('西湾邮埠提示在首航前装护板，航海快捷键可以展开一件护板',async t=>{
  const page=await enterGame(t);
  assert.match(await page.locator('#brief').innerText(),/龟甲护板/);
  await page.locator('#quest-action').click();
  await page.getByRole('button',{name:'下一步'}).click();
  await page.getByRole('button',{name:'知道了'}).click();
  await page.locator('#quest-dialog').waitFor({state:'hidden'});
  await page.keyboard.press('b');
  await page.locator('#bag-items [data-gear=turtle]').hover();
  assert.match(await page.getByRole('tooltip').innerText(),/岸炮命中或触礁/);
  assert.equal(await page.locator('#equip-0').inputValue(),'turtle');
  await page.locator('#backpack-close').click();
  await page.locator('#action').click();
  await page.locator('#sailing-guide[data-step=helm]').waitFor();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Shift+Digit1');
  assert.match(await page.locator('#feedback').innerText(),/龟甲护板已展开/);
  await page.keyboard.press('b');
  assert.equal(await page.locator('#bag-items [data-gear=turtle]').count(),0);
});

test('从风口渡买集雨水囊，背包显示天气收益，能装配并抛弃多余库存',async t=>{
  const save=newWorld('normal');
  save.progress.tutorial=true;save.progress.quests['main-first']='claimed';
  save.progress.visited.push('潮门湾');save.progress.ports.push('风口渡');
  Object.assign(save.ship,{region:'潮门湾',berth:'风口渡',lastPort:'风口渡',coins:10});
  const page=await enterGame(t,save);
  await page.click('#station-shop');
  const offer=page.locator('.shop-card[data-offer="gear:waterBag"]');
  assert.match(await offer.innerText(),/集雨水囊.*暴雨.*8/s);
  await offer.locator('.shop-buy').click();
  await offer.locator('.shop-buy').click();
  await page.keyboard.press('b');
  const bag=page.locator('#bag-items [data-gear=waterBag]');
  await bag.hover();
  assert.match(await page.getByRole('tooltip').innerText(),/晴天.*3.*阴天.*5.*暴雨.*8/s);
  await bag.click();
  assert.equal(await page.locator('#equip-0').inputValue(),'waterBag');
  await page.selectOption('#equip-count-0','1');
  await page.click('#discard-toggle');await bag.click();
  assert.equal(await page.locator('#discard-item').innerText(),'集雨水囊');
  await page.click('#discard-confirm');
  assert.match(await bag.innerText(),/×1/);
});

test('停港单击已获得的船具或技能可装进空槽，抛弃模式优先',async t=>{
  const save=newWorld('normal');
  delete save.progress.pilotIntroPending;
  delete save.progress.firstSailLesson;
  save.progress.pilotLessons={outfit:true};
  const page=await enterGame(t,save);
  await page.keyboard.press('b');
  const item=page.locator('#bag-items [data-gear=sailfish]');
  await page.locator('#discard-toggle').click();
  await item.click();
  assert.ok(await page.locator('#discard-dialog').isVisible());
  assert.equal(await page.locator('#equip-0').inputValue(),'');
  await page.locator('#discard-cancel').click();
  await page.locator('#discard-toggle').click();
  await item.click();
  assert.equal(await page.locator('#equip-0').inputValue(),'sailfish');
  assert.equal(await page.locator('#equip-count-0').inputValue(),'2');
  await page.locator('#bag-skills [data-gear=cruise]').click();
  assert.equal(await page.locator('#equip-1').inputValue(),'cruise');
});

test('开局可用鼠标和键盘查阅全部十一种技能的来源，只有已学技能可以装配',async t=>{
  const page=await enterGame(t);
  await page.keyboard.press('b');
  const tiles=page.locator('#bag-skills button');
  const ids=sources.map(([id])=>id);
  assert.deepEqual(await tiles.evaluateAll(nodes=>nodes.map(node=>node.dataset.gear)),ids);
  assert.equal(await page.locator('#bag-skills li').count(),ids.length);
  assert.match(await page.locator('#bag-skill-count').innerText(),/1\s*\/\s*11/);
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
  assert.equal(new Set(illustrations).size,ids.length,'每个技能有独立的图标');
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
  assert.ok(await grapple.evaluate(node=>node.classList.contains('coach-target')));
  await grapple.click();
  await page.locator('#pilot-coach').waitFor({state:'hidden'});
  assert.equal(await page.locator('#equip-1').inputValue(),'grapple','教学中点击新技能，实际装入空槽');
  await page.selectOption('#equip-1','');
  await page.selectOption('#equip-0','grapple');
  assert.equal(await page.locator('#equip-0').inputValue(),'grapple');
  assert.equal(await page.locator('#equip-1 option[value=grapple]').count(),0);
  assert.match(await grapple.innerText(),/槽一/);
  await page.locator('#bag-skills [data-gear=cruise]').click();
  assert.equal(await page.locator('#equip-1').inputValue(),'cruise');
  await page.click('#backpack-close');
  await page.getByRole('button',{name:'返回船上',exact:true}).click();
  await page.getByRole('button',{name:'离岸续航',exact:true}).click();
  await page.keyboard.press('b');
  assert.deepEqual(await page.locator('#bag-skills button').evaluateAll(nodes=>nodes.map(node=>node.dataset.gear)),before);
  for(const slot of [0,1])assert.ok(await page.locator('#equip-'+slot).isDisabled());
});

test('解缆提醒接单后可补领丢失的护板、替换满槽，随后按真槽位应对哨岛',async t=>{
  const w=newWorld('normal');
  delete w.progress.pilotIntroPending;
  delete w.progress.firstSailLesson;
  w.ship.loadout=['cruise','sailfish'];
  w.ship.inventory.turtle=0;
  // Start this isolated port snapshot at the edge of the battery to reach its real trigger on departure.
  w.ship.point=[1350,500];
  const page=await enterGame(t,w);
  await page.clock.install();
  await page.click('#action');
  await page.click('#depart-with-quest');
  await page.click('#quest-next');
  await page.getByRole('button',{name:'先配装，再出航'}).click();
  const guide=page.locator('#pilot-coach');
  await page.locator('#pilot-coach[data-step=equip-open]').waitFor();
  await page.keyboard.press('Escape');
  await page.keyboard.press('m');
  assert.ok(await page.locator('#atlas-dialog').isHidden());
  await page.click('#open-outfit');
  await page.click('#take-passage-spare');
  await page.locator('#pilot-coach[data-step=equip-fit]').waitFor();
  assert.match(await guide.innerText(),/槽位已经装满/);
  await page.selectOption('#equip-1','turtle');
  await page.keyboard.press('b');
  await page.locator('#pilot-coach[data-step=equip-fire]').waitFor();
  assert.equal(await page.locator('#scene').getAttribute('data-phase'),'sailing');
  assert.ok(await page.locator('#use-1').evaluate(el=>el.classList.contains('coach-target')));
  await page.keyboard.press('Shift+Digit1');
  await page.clock.fastForward(15000);
  assert.equal(await guide.getAttribute('data-step'),'equip-fire');
  assert.equal(await page.locator('#hp').innerText(),'12/12');
  assert.equal(await page.locator('#supplies').innerText(),'36/36');
  await page.keyboard.press('Shift+Digit2');
  await guide.waitFor({state:'hidden'});
  assert.match(await page.locator('#feedback').innerText(),/护板已展开/);
  await page.reload();
  await page.click('#continue-game:enabled');
  await page.locator('#scene[data-phase=port]').waitFor();
  await page.keyboard.press('b');
  assert.equal(await page.locator('#equip-1').inputValue(),'turtle','海上消耗不进入岸上存档');
  await page.click('#backpack-close');
  await page.click('#action');
  await page.locator('#scene[data-phase=sailing]').waitFor();
  assert.ok(await guide.isHidden(),'返回存档后已学的哨岛提示不重播');
});

for(const deployed of [false,true]){
  test('哨岛预警识别'+(deployed?'提前展开':'没有装配')+'的护板，确认避险提示后继续',async t=>{
    const w=newWorld('normal');
    delete w.progress.pilotIntroPending;
    delete w.progress.firstSailLesson;
    w.progress.quests['main-first']='active';
    w.progress.pilotLessons={outfit:true};
    w.ship.point=deployed?[1140,500]:[1350,500];
    if(deployed)w.ship.loadout[1]='turtle';
    const page=await enterGame(t,w);
    await page.evaluate(()=>{Math.random=()=>17/0x100000000;});
    await page.click('#action');
    if(deployed){
      await page.click('#use-1');
      await page.keyboard.down('ArrowRight');
    }
    await page.locator('#pilot-coach[data-step=equip-evade]').waitFor({timeout:12000});
    if(deployed)await page.keyboard.up('ArrowRight');
    assert.match(await page.locator('#coach-speech').innerText(),deployed?/护板已展开/:/没有可发动的护板/);
    await page.keyboard.press('Shift+Digit2');
    await page.keyboard.press('Escape');
    assert.ok(await page.locator('#pilot-coach').isVisible());
    await page.getByRole('button',{name:'看清炮区，继续掌舵'}).click();
    await page.locator('#pilot-coach').waitFor({state:'hidden'});
  });
}
