import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { chromium } from 'playwright-core';
import { village } from '../../src/world/atlas.ts';
import { newWorld } from '../../src/world/harbor.ts';
import type { Sighting } from '../../src/world/passage-events.ts';

async function openNotebook(t:TestContext,sightings:Sighting[]){
  const browser=await chromium.launch({channel:'chrome',executablePath:process.env.CHROME_PATH});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:1366,height:768},reducedMotion:'reduce'});
  page.setDefaultTimeout(5000);
  const w=newWorld('normal');
  w.progress.tutorial=true;
  delete w.progress.pilotIntroPending;
  delete w.progress.pilotLessons;
  w.progress.quests['main-first']='active';
  w.ship.seed=2;
  w.progress.sightings=sightings;
  await page.addInitScript(save=>localStorage.setItem('fog-harbor-world-v1',JSON.stringify(save)),w);
  await page.goto(new URL('../../dist/index.html',import.meta.url).href);
  await page.click('#continue-game:enabled');
  await page.click('#station-notebook');
  return page.locator('#pane-notebook');
}

test('首航图鉴按海域给出航行建议，画面和读屏都不透露未见生物的数量',async t=>{
  const pane=await openNotebook(t,[]);
  const seas=pane.locator('#notebook-habitats button');
  assert.equal(await seas.filter({hasText:'西湾'}).getAttribute('aria-pressed'),'true');
  assert.doesNotMatch(await pane.locator('#notebook-habitats').innerText(),/\d/);
  const west=await pane.locator('#notebook-tip').innerText();
  for(const tab of await seas.all()){
    await tab.click();
    assert.equal(await pane.getByRole('radio').count(),0);
    assert.ok(await pane.locator('#notebook-pages').isHidden());
    assert.doesNotMatch(await pane.ariaSnapshot(),/待发现|剪影|共\s*\d+|\d+\s*[/／]\s*\d+|\d+\s*种/);
    assert.match(await pane.innerText(),/偏航.*补给.*翻倍/);
  }
  assert.notEqual(await pane.locator('#notebook-tip').innerText(),west);
});

test('出发前翻过别的海域，实航中发现生物后重新打开会看到本地的新记录',async t=>{
  const pane=await openNotebook(t,[]),page=pane.page();
  await pane.getByRole('button',{name:/北岸峡湾/}).click();
  await page.clock.install({time:0});
  await page.clock.pauseAt(10000);
  await page.click('#action');
  await page.keyboard.down('ArrowRight');
  await page.clock.fastForward(8500);
  await page.keyboard.up('ArrowRight');
  await page.keyboard.press('j');
  await page.click('#station-notebook');
  assert.equal(await pane.locator('#notebook-count').innerText(),'1 种');
  assert.equal(await pane.getByRole('radio').count(),1);
  assert.equal(await pane.locator('#notebook-location').innerText(),'初见于西湾新手村');
});

test('只在西湾目击三种生物的旧档，内湾不显示数字、插图或读屏计数',async t=>{
  const pane=await openNotebook(t,[
    {kind:'blueCrab',region:village},{kind:'shoal',region:village},{kind:'mullet',region:village},
  ]);
  assert.equal(await pane.getByRole('radio').count(),3);
  assert.equal(await pane.locator('#notebook-count').innerText(),'3 种');
  await pane.getByText('银鳞鱼群',{exact:true}).click();
  assert.equal(await pane.locator('#notebook-entry-status').innerText(),'西湾');
  const inner=pane.locator('#notebook-habitats button').filter({hasText:'内湾诸港'});
  assert.equal(await inner.innerText(),'内湾诸港');
  assert.equal(await inner.getAttribute('aria-label'),'内湾诸港');
  await inner.click();
  assert.equal(await pane.getByRole('radio').count(),0);
  assert.ok(await pane.locator('#notebook-empty').isVisible());
});

test('新旧图鉴记录可混读，昼夜限定标在已发现的物种上，切换条目时同步更新',async t=>{
  const pane=await openNotebook(t,[
    {kind:'shoal',region:'潮门湾'},{kind:'kingfisher',region:'潮门湾'},{kind:'fireflySquid',region:'潮门湾'},
  ]);
  await pane.getByRole('button',{name:/内湾诸港/}).click();
  assert.equal(await pane.locator('#notebook-count').innerText(),'3 种');
  const status=pane.locator('#notebook-entry-status');
  assert.match(await status.innerText(),/内湾诸港.*夜间限定/);
  await pane.locator('#notebook-species label').filter({hasText:'蓝背翠鸟'}).click();
  assert.match(await status.innerText(),/内湾诸港.*白天限定/);
  await pane.locator('#notebook-species label').filter({hasText:'银鳞鱼群'}).click();
  assert.equal(await status.innerText(),'内湾诸港');
  assert.doesNotMatch(await pane.ariaSnapshot(),/极光水母|金帆旗鱼|星砂虾/);
});

test('图鉴只展示亲眼所见，切换海域和键盘翻看时保留初见地和沿途见闻',async t=>{
  const pane=await openNotebook(t,[
    {kind:'terns',region:village},{kind:'fisher',region:village},{kind:'shoal',region:'潮门湾',otherSeas:['西湾']},
    {kind:'seals',region:'冰镜湾'},
  ]);
  assert.equal(await pane.locator('#notebook-count').innerText(),'3 种');
  const tabs=await pane.locator('#notebook-habitats button').allInnerTexts();
  assert.deepEqual(tabs.map(text=>text.replace(/\s/g,'')),['全部海域3','西湾2','内湾诸港1','北岸峡湾1','东部外海','南部群岛']);
  assert.doesNotMatch(await pane.ariaSnapshot(),/待发现|剪影|共\s*\d+|\d+\s*[/／]\s*\d+/);
  const names=pane.getByRole('radio');
  assert.equal(await names.count(),2);
  assert.equal(await pane.locator('#notebook-location').innerText(),'初见于潮门湾');
  await names.first().press('ArrowRight');
  assert.equal(await pane.locator('#notebook-name').innerText(),'湾口燕鸥');
  assert.equal(await pane.locator('#notebook-location').innerText(),'初见于西湾新手村');
  await pane.getByRole('button',{name:/南部群岛/}).click();
  assert.equal(await names.count(),0);
  assert.ok(await pane.locator('#notebook-empty').isVisible());
  await pane.getByRole('button',{name:/全部海域/}).click();
  assert.equal(await names.count(),3);
  assert.equal(await pane.locator('#notebook-name').innerText(),'峡湾海豹');
  await pane.locator('#notebook-observations summary').click();
  assert.match(await pane.innerText(),/旗语渔舟/);
  assert.ok(await pane.getByRole('button',{name:'领取支线'}).isVisible());
});

test('记录第十一种生物时出现下一页，切换到记录较少的海域后收起分页',async t=>{
  const kinds=['terns','shoal','mullet','sandpiper','moonJelly','pipefish','blueCrab','porpoise','anchovy','seaHare','starfish'] as const;
  const pane=await openNotebook(t,kinds.map(kind=>({kind,region:village})));
  assert.equal(await pane.getByRole('radio').count(),10);
  assert.match(await pane.locator('#notebook-entry').innerText(),/偏航/);
  assert.equal(await pane.locator('#notebook-page option').count(),2);
  await pane.locator('#notebook-next').click();
  assert.equal(await pane.getByRole('radio').count(),1);
  assert.equal(await pane.locator('#notebook-name').innerText(),'湾口燕鸥');
  await pane.getByRole('button',{name:/内湾诸港/}).click();
  assert.equal(await pane.getByRole('radio').count(),0);
  assert.ok(await pane.locator('#notebook-pages').isHidden());
});
