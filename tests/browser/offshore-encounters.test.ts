import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { chromium } from 'playwright-core';
import { regions } from '../../src/world/atlas.ts';
import { depart, newWorld } from '../../src/world/harbor.ts';
import type { PassageEvent } from '../../src/world/passage-events.ts';
import type { Point, World } from '../../src/world/types.ts';

async function sail(t:TestContext,point:Point,active:PassageEvent[]=[],seed=3,anchorUntil=6000,prepare?:(w:World)=>void){
  const browser=await chromium.launch({channel:'chrome',executablePath:process.env.CHROME_PATH});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:1280,height:800},reducedMotion:'reduce'});
  page.setDefaultTimeout(5000);
  const w=newWorld('normal');
  depart(w);
  w.progress.tutorial=true;
  w.progress.visited.push('潮门湾');
  w.progress.shop.grappleBought=true;
  w.progress.aids.push('grapple');
  Object.assign(w.ship,{phase:'ashore',region:'潮门湾',berth:'青帆集',latch:'青帆集',point,
    seed,hp:9,supplies:24,heading:0,anchorUntil,loadout:['dolphin','grapple']});
  w.ship.inventory.dolphin=1;
  w.ship.voyage.passage={random:181,remaining:2000,bag:[],recent:[],active};
  prepare?.(w);
  await page.clock.install({time:0});
  await page.addInitScript(save=>{
    const key='fog-harbor-world-v1';
    if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(save));
  },w);
  await page.goto(new URL('../../dist/index.html',import.meta.url).href);
  await page.click('#continue-game:enabled');
  await page.getByRole('button',{name:'返回船上',exact:true}).click();
  await page.clock.pauseAt(10000);
  await page.getByRole('button',{name:'离岸续航',exact:true}).click();
  await page.clock.fastForward(200);
  return page;
}

test('定点抛锚能提前收锚，R 不占槽，水囊显示当下能补多少',async t=>{
  const page=await sail(t,[1500,1400],[],84,0,({ship:s,progress:p})=>{
    p.quests['main-first']='claimed';
    s.loadout=['seaBrake','waterBag'];s.inventory.waterBag=1;
  });
  const brake=page.locator('#use-0'),turn=page.locator('#turn-around');
  assert.ok(await turn.isEnabled());
  await page.keyboard.down('ArrowRight');
  await page.keyboard.press('Shift+1');
  await page.clock.fastForward(1350);
  assert.equal(await page.locator('#ground-speed').innerText(),'0.00');
  assert.match(await brake.innerText(),/收锚.*4 秒/);
  assert.ok(await turn.isDisabled());
  await brake.click();
  assert.match(await brake.innerText(),/冷却 24 秒/);
  assert.match(await page.locator('#steering-mode').innerText(),/手动掌舵/);
  await page.keyboard.up('ArrowRight');
  await page.keyboard.press('r');
  assert.match(await page.locator('#steering-mode').innerText(),/收帆掉头/);
  assert.match(await turn.innerText(),/18/);
  const water=page.locator('#use-1');
  const gain=Number((await water.innerText()).match(/补给 \+(\d+)/)?.[1]);
  assert.ok([3,5,8].includes(gain));
  await water.click();
  assert.equal(await page.locator('#supplies').innerText(),(24+gain)+'/36');
  assert.match(await water.innerText(),/待补回/);
});

test('抢风时抛锚显示停船原因，自动收锚后仍按住的方向键会重新掌舵',async t=>{
  const page=await sail(t,[1500,1400],[],84,0,({ship:s,progress:p})=>{
    p.quests['main-first']='claimed';s.loadout=['seaBrake',null];
  });
  await page.keyboard.press('t');
  await page.keyboard.press('Shift+1');
  await page.keyboard.down('ArrowRight');
  assert.match(await page.locator('#tack-state').innerText(),/抛锚/);
  await page.clock.fastForward(5100);
  assert.match(await page.locator('#steering-mode').innerText(),/手动掌舵/);
  await page.keyboard.up('ArrowRight');
});

test('在海上按 B 预览补漏开支，回旗可把用光的快帆补回且保留冷却',async t=>{
  const page=await sail(t,[1500,1400],[{kind:'fisher',point:[1520,1400],expiresAt:45000}],3,0,({ship:s,progress:p})=>{
    p.quests['side-shanmu']='claimed';p.aids.push('patchHull');
    s.loadout=['patchHull','sailfish'];s.inventory.sailfish=1;
  });
  await page.keyboard.press('b');
  await page.selectOption('#patch-limit','1');
  assert.match(await page.locator('#patch-preview').innerText(),/船体 9 → 10.*补给 24 → 23/);
  await page.click('#backpack-close');
  await page.keyboard.press('Shift+1');
  assert.equal(await page.locator('#hp').innerText(),'10/12');
  await page.keyboard.press('Shift+2');
  const fast=page.locator('#use-1');
  assert.match(await fast.innerText(),/待补回/);
  await page.keyboard.press('f');
  assert.match(await fast.innerText(),/旗鱼快帆 ×1.*冷却 8 秒/);
  assert.ok(await fast.isDisabled());
  await page.clock.fastForward(8100);
  assert.ok(await fast.isEnabled());
});

test('装配收帆掉头，追回邮袋后可直接点折返，保留原冷却',async t=>{
  const page=await sail(t,[1500,1400],[{kind:'mailbag',point:[1470,1400],expiresAt:45000}],3,6000,({ship:s,progress:p})=>{
    p.quests['main-first']='claimed';s.loadout=['aboutFace',null];
  });
  await page.keyboard.press('r');
  await page.clock.fastForward(1050);
  const slot=page.locator('#use-0'),turn=page.locator('#turn-around');
  assert.match(await slot.innerText(),/接人.*打捞.*8 秒/);
  await page.keyboard.press('f');
  assert.match(await turn.innerText(),/折返/);
  assert.ok(await slot.isEnabled());
  await slot.click();await page.clock.fastForward(1020);
  assert.match(await slot.innerText(),/冷却 16 秒/);
  assert.ok(await turn.isDisabled());
  assert.match(await page.locator('#heading').innerText(),/090°/);
});

test('抢风标出两侧可用航向，手动斜行并稳住后才生效，点击可关闭',async t=>{
  const page=await sail(t,[1500,1400],[],84,0);
  const toggle=page.locator('#tack-toggle'),readout=page.locator('#tack-readout');
  assert.ok(await toggle.isVisible());
  await page.keyboard.press('t');
  assert.equal(await toggle.getAttribute('aria-pressed'),'true');
  assert.match(await readout.innerText(),/东北.*东南/);
  await page.keyboard.down('ArrowRight');
  await page.keyboard.down('ArrowUp');
  await page.clock.fastForward(900);
  assert.doesNotMatch(await readout.innerText(),/已吃满风/);
  await page.clock.fastForward(1600);
  assert.match(await readout.innerText(),/已吃满风.*迎风推进/s);
  await page.keyboard.up('ArrowUp');
  await page.clock.fastForward(1000);
  assert.doesNotMatch(await readout.innerText(),/已吃满风/);
  await toggle.click();
  assert.equal(await toggle.getAttribute('aria-pressed'),'false');
  assert.ok(await readout.isHidden());
});

test('投锤探礁在转身后刷新扇区提示，八秒后切回冷却读数',async t=>{
  const page=await sail(t,[893,812],[],3,6000,({ship:s,progress:p})=>{
    p.quests['main-first']='claimed';p.quests['main-porcelain']='claimed';
    p.aids.push('soundReefs');
    s.loadout=['soundReefs',null];
  });
  const scan=page.locator('#use-0');
  await page.keyboard.press('Shift+1');
  assert.match(await scan.innerText(),/前方有礁.*8 秒/);
  await page.keyboard.press('r');
  await page.clock.fastForward(1010);
  assert.match(await scan.innerText(),/探测中.*7 秒/);
  await page.clock.fastForward(7000);
  assert.match(await scan.innerText(),/冷却 16 秒/);
});

test('打捞后能在海面追踪邮袋去向，引航员说明下一港的加奖条件',async t=>{
  const page=await sail(t,[1500,1400],[{kind:'mailbag',point:[1510,1400],expiresAt:45000}]);
  assert.match(await page.locator('#passage-cue').innerText(),/南帆港/);
  await page.keyboard.press('f');
  const route=page.locator('#mail-course');
  assert.ok(await route.isVisible());
  assert.match(await route.innerText(),/南帆港.*东南.*460 单位/);
  await page.click('#pilot-consult');
  await page.locator('#pilot-dialog').getByText('我现在该去哪？',{exact:true}).click();
  assert.match(await page.locator('#pilot-answer').innerText(),/南帆港.*1 金币.*120 分/);
});

test('用抛钩取袋后直接进港，签收加奖计入本航次，读档不再发钱',async t=>{
  const page=await sail(t,[355,1000],[{kind:'mailbag',point:[295,1000],expiresAt:45000}]);
  const coins=page.locator('#coins'),before=Number(await coins.innerText());
  await page.keyboard.press('Shift+2');
  assert.match(await page.locator('#mail-course').innerText(),/潮门港/);
  assert.equal(Number(await coins.innerText()),before);
  await page.keyboard.down('ArrowRight');
  await page.clock.fastForward(5450);
  await page.keyboard.up('ArrowRight');
  const receipt=page.locator('#result');
  assert.match(await receipt.textContent()??'',/本航次 160 分.*邮袋已签收.*1 金币和 120 分/);
  assert.equal(Number(await coins.innerText()),before+1);
  assert.ok(await page.locator('#mail-course').isHidden());
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem('fog-harbor-world-v1')!).ship.phase==='port');
  await page.clock.resume();
  await page.reload();
  await page.click('#continue-game:enabled');
  await page.waitForSelector('#scene[data-phase=port]');
  assert.equal(Number(await coins.innerText()),before+1);
  assert.match(await receipt.textContent()??'',/邮袋已签收/);
});

test('船匠在救援范围外先提示修复量和续航，吹哨接人后兑现',async t=>{
  const page=await sail(t,[1000,220]);
  const offer=page.locator('#rescue-offer');
  assert.match(await offer.innerText(),/落水船匠 · 西 95 单位.*可修复 2 点船体.*4 分钟 → 2 分 40 秒.*Shift\+1/s);
  assert.ok(await page.locator('#rescue').isDisabled());
  await page.keyboard.press('Shift+1');
  await page.keyboard.press('e');
  await page.clock.fastForward(150);
  assert.ok(await offer.isHidden());
  assert.equal(await page.locator('#hp').innerText(),'11/12');
  assert.match(await page.locator('#ration-rate').innerText(),/1\.5 点/);
});

test('偏航货匣提前显示缺页，F 够不到时可用抛钩取得同一页',async t=>{
  const page=await sail(t,[1500,1400],[{kind:'cargo',point:[1620,1470],expiresAt:45000,fragment:'bracing'}]);
  const cue=page.locator('#passage-cue');
  assert.match(await cue.innerText(),/铜扣货匣 · 东南.*船腹斜撑.*抛钩打捞 Shift\+2/s);
  assert.ok(await page.locator('#passage-use').isHidden());
  await page.keyboard.press('f');
  assert.ok(await cue.isVisible());
  await page.keyboard.press('Shift+2');
  await page.clock.fastForward(150);
  assert.ok(await cue.isHidden());
  assert.match(await page.locator('#feedback').innerText(),/「船腹斜撑」潮门湾图页/);
});

test('稳船停在两簇中间也会被漂木撞上，整组随即散去',async t=>{
  const page=await sail(t,[1500,1400],[{kind:'logs',point:[1500,1400],expiresAt:14000,
    drift:{angle:Math.PI/2,startedAt:0,offset:0}}]);
  const cue=page.locator('#passage-cue');
  assert.match(await cue.innerText(),/两簇之间的空隙/);
  assert.equal(await page.locator('#hp').innerText(),'9/12');
  await page.clock.fastForward(2500);
  assert.ok(await cue.isHidden());
  assert.equal(await page.locator('#hp').innerText(),'8/12');
});

test('海上发信指针按帧移动，查阅引航台时停住，离开金区后按普通点亮计分',async t=>{
  const lamp=regions['潮门湾'].places.find(p=>p.id==='北风灯')!;
  const page=await sail(t,lamp.point,[],3,60000,w=>{w.ship.difficulty='hard';});
  const needle=page.locator('#needle');
  assert.ok(await needle.isVisible());
  const position=()=>needle.evaluate(n=>parseFloat(n.style.left));
  await page.clock.fastForward(2000);
  const gold=await position();
  assert.ok(gold>54&&gold<=55.25);
  await page.clock.runFor(32);
  const green=await position();
  assert.ok(green>55.25&&green<56,'两帧内离开金区，无需等待整套读数更新');
  await page.keyboard.press('j');
  const paused=await position();
  await page.clock.runFor(200);
  assert.equal(await position(),paused);
  await page.keyboard.press('j');
  await page.keyboard.press('Space');
  assert.match(await page.innerText('#feedback'),/航标已点亮 \+100 分/);
});

test('潮门湾暗灯时临时敌岛出击，停船中弹、掌舵驶离第二个红圈',async t=>{
  const page=await sail(t,[1110,2585],[],3,60000,w=>{
    w.progress.quests['main-first']='claimed';
    w.ship.heading=Math.PI/2;
  });
  const alert=page.locator('#alert'),hp=page.locator('#hp'),cue=page.locator('#danger-cue');
  await page.clock.fastForward(1200);
  assert.match(await alert.innerText(),/海盗炮击.*海盗夹击.*145\/725/);
  assert.doesNotMatch(await alert.innerText(),/相撞|敌船 −1|点灯可转中立|Shift|落弹/);
  assert.match(await cue.innerText(),/^\d\.\d 秒后落弹，驶离红圈$/);
  const box=await cue.boundingBox(),status=await alert.boundingBox();
  assert.ok(box&&box.y>450&&box.height<40,'倒计时在船体下方单独一行');
  assert.ok(status&&status.x+status.width<500,'左上警报为船位留出空间');
  const before=await cue.innerText();
  await page.click('#alert-open');
  assert.ok(await cue.isHidden());
  assert.match(await page.innerText('#alert-details'),/海盗炮击.*驶离红圈.*海盗夹击.*145\/725.*点灯可转中立.*敌船 −1/s);
  await page.clock.fastForward(1000);
  await page.keyboard.press('j');
  assert.equal(await cue.innerText(),before);
  assert.ok(await cue.isVisible());
  assert.equal(await hp.innerText(),'9/12');
  await page.clock.fastForward(2300);
  assert.equal(await hp.innerText(),'8/12');
  assert.ok(await cue.isHidden());
  assert.match(await page.locator('#feedback').innerText(),/海盗炮击命中/);
  await page.clock.fastForward(1000);
  assert.match(await alert.innerText(),/海盗炮击/);
  assert.ok(await cue.isVisible());
  await page.keyboard.down('ArrowUp');
  await page.clock.fastForward(2000);
  assert.match(await alert.innerText(),/海盗炮击.*已在圈外/);
  assert.ok(await cue.isHidden(),'已驶出红圈，落弹前就应撤下船旁警报');
  await page.clock.fastForward(500);
  await page.keyboard.up('ArrowUp');
  assert.equal(await hp.innerText(),'8/12');
});

test('北风灯已亮的存档经过相同前哨时不再遇袭',async t=>{
  const page=await sail(t,[1110,2585],[],3,60000,w=>{
    w.progress.quests['main-first']='claimed';
    w.progress.lights['北风灯']='lit';
  });
  await page.clock.fastForward(7300);
  assert.doesNotMatch(await page.locator('#alert').innerText(),/海盗/);
  assert.equal(await page.locator('#hp').innerText(),'9/12');
});
