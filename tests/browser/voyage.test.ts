import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { chromium, type Page } from 'playwright-core';
import { portLocation, regions } from '../../src/world/atlas.ts';
import { depart, newWorld } from '../../src/world/harbor.ts';
import { outerChapters } from '../../src/world/outer-chapters.ts';
import { creditQuestRewards } from '../../src/world/quests.ts';
import { addMarker, observe, oceanLights, oceanRegions, setDestination } from '../../src/world/survey.ts';
import type { World } from '../../src/world/types.ts';

function harbor(port:string){
  const w=newWorld('normal'),{region,place}=portLocation(port),p=w.progress;
  p.tutorial=true;
  delete p.pilotIntroPending;delete p.firstSailLesson;delete p.pilotLessons;
  p.quests['main-first']='claimed';
  Object.assign(w.ship,{region,berth:port,lastPort:port,point:[...place.point],seed:32,coins:30});
  p.visited.push(region);p.ports.push(port);
  observe(p,region,place.point);
  return w;
}
async function open(t:TestContext,w:World,controlled=false){
  const browser=await chromium.launch({channel:'chrome',executablePath:process.env.CHROME_PATH});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:1366,height:768},reducedMotion:'reduce'});
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  t.after(()=>assert.deepEqual(errors,[]));
  page.setDefaultTimeout(5000);
  if(controlled)await page.clock.install({time:0});
  await page.addInitScript(save=>{
    const key='fog-harbor-world-v1';
    if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(save));
  },w);
  await page.goto(new URL('../../dist/index.html',import.meta.url).href);
  if(controlled)await page.clock.pauseAt(10000);
  await page.click('#continue-game:enabled');
  await page.locator('#scene:visible').waitFor();
  return page;
}
async function saved(page:Page){
  return page.evaluate(()=>JSON.parse(localStorage.getItem('fog-harbor-world-v1')!) as World);
}

test('已发现地标可在海图中直接导航，改选或取消后复用原标记',async t=>{
  const w=harbor('旧桅港'),p=w.progress;
  p.quests['route-east']='claimed';
  observe(p,w.ship.region,w.ship.point,1000);
  const page=await open(t,w);
  await page.keyboard.press('m');
  const direct=page.locator('#atlas-destination'),markers=page.locator('#marker-list .marker-record');
  await page.selectOption('#atlas-place','断桅灯');
  await direct.click();
  assert.match(await page.innerText('#atlas-selection'),/已设为目的地「断桅灯」.*本船常速.*预计耗粮/);
  assert.equal(await direct.innerText(),'取消目的地');
  assert.equal(await markers.count(),1);
  await direct.click();
  assert.equal(await direct.innerText(),'设为目的地');
  await page.selectOption('#atlas-place','旧桅港');
  await direct.click();
  assert.equal(await markers.count(),2);
  await page.selectOption('#atlas-place','缆绳岛');
  await direct.click();
  assert.match(await page.innerText('#atlas-selection'),/已设为目的地「缆绳岛/);
  await page.selectOption('#atlas-place','断桅灯');
  await direct.click();
  assert.equal(await markers.count(),3);
  await page.waitForFunction(()=>{
    const p=JSON.parse(localStorage.getItem('fog-harbor-world-v1')!).progress as World['progress'];
    return p.markers.length===3&&p.markers.find(m=>m.id===p.destination)?.label==='断桅灯';
  });
  await page.reload();
  await page.click('#continue-game:enabled');
  await page.locator('#scene[data-phase=port]:visible').waitFor();
  await page.keyboard.press('m');
  await page.selectOption('#atlas-place','断桅灯');
  assert.equal(await direct.innerText(),'取消目的地');
  assert.equal(await markers.count(),3);
  await page.keyboard.press('m');
  await page.click('#action');
  await page.click('#depart-skip');
  await page.locator('#scene[data-phase=sailing]').waitFor();
  assert.match(await page.innerText('#destination-compass'),/断桅灯.*\n常速约.*预计耗粮.*余/);
});

function collectionFork(){
  const w=harbor('礁南站'),p=w.progress;
  p.firstPost={route:'south',collected:true};
  for(const id of ['main-inner','main-four','main-far',...outerChapters.slice(0,8).map(c=>c.id)])p.quests[id]='claimed';
  p.quests['main-south-post']='active';
  return w;
}

test('取件追踪、改选和取消不改任务，预报与实际出港风况一致',async t=>{
  const w=collectionFork(),p=w.progress;
  for(const e of regions[w.ship.region].exits)observe(p,w.ship.region,e.point);
  const page=await open(t,w),plans=page.locator('#voyage-plans button');
  await plans.first().click();
  assert.match(await page.innerText('#quest-hint'),/礁门灯直返/);
  await plans.last().click();
  assert.match(await page.innerText('#forecast-mouths'),/^落霞灯/);
  assert.match(await page.innerText('#plan-advice'),/未测通/);
  assert.ok(await page.isHidden('#plan-follow'));
  assert.ok(await page.isHidden('#plan-keep'));
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem('fog-harbor-world-v1')!).progress.trade?.route?.plan==='暮色浅滩绕行');
  await page.reload();
  await page.click('#continue-game:enabled');
  await plans.last().waitFor();
  assert.equal(await plans.last().getAttribute('aria-pressed'),'true');
  await plans.last().click();
  await page.waitForFunction(()=>!JSON.parse(localStorage.getItem('fog-harbor-world-v1')!).progress.trade?.route);
  assert.equal((await saved(page)).progress.trade?.route,undefined);
  assert.match(await page.innerText('#quest-hint'),/红树渡/);
  await page.click('#forecast-outfit');
  await page.locator('#backpack-dialog').waitFor();
  await page.keyboard.press('b');
  const [sky,direction,speed]=(await page.innerText('#forecast-wind')).split(' · ');
  await page.click('#action');
  await page.locator('#scene[data-phase=sailing]').waitFor();
  assert.equal(await page.innerText('#weather-label'),sky+' · '+speed);
  assert.ok((await page.innerText('#wind-heading')).startsWith(direction));
});

test('选线可保留原导航，手动切换后预报与巡航跟随本段，J 改道复用旧标记',async t=>{
  const w=collectionFork(),{ship:s,progress:p}=w;
  p.quests['route-east']='claimed';
  s.loadout[0]='cruise';
  observe(p,s.region,s.point,5000);
  const lamp=regions[s.region].places.find(site=>site.id==='礁门灯')!;
  const marker=addMarker(p,s.region,lamp.point,'我的旧航标')!;
  setDestination(p,marker.id);
  const page=await open(t,w),plans=page.locator('#voyage-plans button');
  await plans.last().click();
  assert.match(await page.innerText('#plan-advice'),/我的旧航标.*保留原标记/);
  assert.equal(await page.innerText('#plan-follow'),'导航至落霞灯');
  await page.click('#plan-keep');
  assert.match(await page.innerText('#plan-advice'),/已保留原导航.*我的旧航标/);
  assert.match(await page.innerText('#forecast-mouths'),/^礁门灯/);
  await page.click('#plan-follow');
  assert.match(await page.innerText('#forecast-mouths'),/^落霞灯/);
  assert.match(await page.innerText('#plan-advice'),/已导航至落霞灯/);
  await page.waitForFunction(()=>{
    const p=JSON.parse(localStorage.getItem('fog-harbor-world-v1')!).progress as World['progress'];
    return p.markers.length===2&&p.markers.find(m=>m.id===p.destination)?.label==='落霞灯';
  });
  await page.click('#action');
  await page.locator('#scene[data-phase=sailing]').waitFor();
  await page.keyboard.press('Shift+1');
  assert.match(await page.innerText('#feedback'),/巡航.*落霞灯/);
  await page.keyboard.press('j');
  await plans.first().click();
  assert.match(await page.innerText('#plan-advice'),/落霞灯.*切换目的地将停止巡航/);
  assert.equal(await page.innerText('#plan-follow'),'导航至礁门灯');
  await page.click('#plan-follow');
  assert.match(await page.innerText('#feedback'),/重新发动巡航/);
  await page.keyboard.press('j');
  assert.match(await page.innerText('#destination-compass'),/我的旧航标/);
  await page.keyboard.press('m');
  assert.equal(await page.locator('#marker-list .marker-record').count(),2);
});

test('缺粮入境明示试航风险，浪中按航速持续更新出浪与返航估算，J 可查看算法',async t=>{
  const w=harbor('弦月渡'),{ship:s,progress:p}=w;
  s.tier=2;
  for(const id of ['main-inner','main-four','main-far',...outerChapters.slice(0,18).map(c=>c.id)])p.quests[id]='claimed';
  p.lights['帆羽灯']='lit';
  creditQuestRewards(w);
  assert.ok(depart(w));
  const [x,y]=regions[s.region].exits.find(e=>e.to==='回风海')!.point;
  Object.assign(s,{phase:'ashore',berth:'弦沙岛',latch:'弦沙岛',point:[x-12,y],seed:20,heading:0,supplies:60,anchorUntil:60000});
  const page=await open(t,w,true);
  await page.click('#action');
  await page.click('#action');
  await page.keyboard.down('ArrowRight');
  await page.clock.fastForward(3500);
  await page.keyboard.up('ArrowRight');
  assert.match(await page.innerText('#passage-warning'),/本次无法穿越.*必定断粮.*试航请提前掉头/);
  assert.match(await page.innerText('#passage-warning'),/至少多耗 90 点。\s*常速直穿预计耗粮 92.4 点（含航时）/);
  await page.click('#passage-next');
  const waves=page.locator('#head-sea');
  assert.ok(await waves.isVisible());
  const first=await waves.innerText();
  assert.match(first,/当前航迹出浪差.*常速返至航口余/);
  assert.match(first,/无法穿越.*最迟约 \d+ 秒后掉头/);
  await page.keyboard.down('ArrowRight');
  await page.clock.fastForward(1200);
  await page.keyboard.up('ArrowRight');
  const next=await waves.innerText();
  assert.notEqual(first.match(/逆浪还剩 \d+/)?.[0],next.match(/逆浪还剩 \d+/)?.[0]);
  assert.notEqual(first.match(/返至航口余 \d+/)?.[0],next.match(/返至航口余 \d+/)?.[0]);
  await page.keyboard.press('j');
  assert.match(await page.innerText('#alert-report'),/横移.*返程按常速.*预留 1 秒转向/);
});

test('港口整备两次升舱后预报逐个解除舱容警告，并提示剩余图页',async t=>{
  const w=harbor('燕尾渡'),p=w.progress;
  for(const port of ['潮门港','北汊口','浮标站','镜湾港','礁南站','红树渡']){
    p.ports.push(port);p.visited.push(portLocation(port).region);
  }
  for(const exit of regions[w.ship.region].exits)observe(p,w.ship.region,exit.point);
  const page=await open(t,w);
  const forecast=page.locator('#departure-weather');
  assert.match(await forecast.innerText(),/黑旗灯.*建议补给舱 60 点.*36 点.*危险/);
  assert.doesNotMatch(await forecast.innerText(),/黑帆海峡|长雷洋/);
  await page.click('#station-services');
  const guide=page.locator('#refit-hold li');
  assert.match(await page.innerText('#refit-hold + p'),/进入试航/);
  const coins=Number(await page.innerText('#coins'));
  assert.match(await guide.filter({hasText:'回风海'}).innerText(),/120 点\s*回风海\s*断粮危险/);
  await page.click('#upgrade');
  assert.match(await forecast.innerText(),/黑旗灯.*建议补给舱 60 点.*60 点.*达到建议值/);
  assert.match(await forecast.innerText(),/雷鸣灯.*建议补给舱 90 点.*60 点.*危险/);
  await page.click('#upgrade');
  assert.match(await forecast.innerText(),/雷鸣灯.*建议补给舱 90 点.*90 点.*达到建议值/);
  assert.match(await guide.filter({hasText:'长雷洋'}).innerText(),/90 点\s*长雷洋\s*达到建议值/);
  assert.match(await page.innerText('#upgrade-terms'),/远航储粮架.*图页/);
  assert.equal(Number(await page.innerText('#coins')),coins-15);
});

test('友岛满级补给舱仍会收到余粮不足提醒，补给后再看预报',async t=>{
  const w=harbor('弦月渡'),p=w.progress,s=w.ship,r=regions[s.region];
  p.blueprints.push('deepHold');
  s.tier=2;
  const island=r.places.find(site=>site.id==='弦沙岛')!;
  Object.assign(s,{phase:'ashore',berth:island.id,latch:island.id,point:[...island.point],supplies:90});
  observe(p,s.region,s.point,20000);
  const page=await open(t,w);
  const forecast=page.locator('#forecast-hold');
  assert.match(await forecast.innerText(),/帆羽灯.*余粮不足.*90 点/);
  assert.doesNotMatch(await forecast.innerText(),/达到建议值|升级/);
  await page.click('#station-services');
  await page.click('#buy-supplies');
  assert.match(await forecast.innerText(),/帆羽灯.*达到建议值/);
});

test('全球通航后能领帆、购买本地特供、查看世界总览与预约渡客',async t=>{
  const w=harbor('潮门港'),p=w.progress;
  for(const r of oceanRegions){
    if(!p.visited.includes(r.id))p.visited.push(r.id);
    for(const e of r.exits)observe(p,r.id,e.point);
  }
  for(const lamp of oceanLights)p.lights[lamp]='lit';
  const page=await open(t,w);
  await page.click('#shipping-badge');
  await page.getByRole('button',{name:'领取潮门青帆'}).click();
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem('fog-harbor-world-v1')!).progress.trade?.sail);
  assert.equal((await saved(page)).progress.trade?.sail,'内湾诸港');
  await page.click('#station-shop');
  await page.click('#shop-filters [value=chart]');
  assert.equal(await page.isVisible('#shop-special'),false);
  await page.click('#shop-filters [value=gear]');
  const before=(await saved(page)).ship.coins;
  await page.click('#bundle-buy');
  await page.waitForFunction(n=>JSON.parse(localStorage.getItem('fog-harbor-world-v1')!).ship.coins!==n,before);
  assert.equal((await saved(page)).ship.coins,before-5);
  await page.keyboard.press('m');
  await page.click('#atlas-world');
  assert.match(await page.innerText('#atlas-network'),/全球通航 · 40 条邮路.*\n26 片海区全亮 · 4 区庆典/);
  await page.keyboard.press('m');
  await page.click('#station-overview');
  await page.click('#ferry-book');
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem('fog-harbor-world-v1')!).ship.voyage.requests?.ferry===2);
  await page.reload();
  await page.click('#continue-game:enabled');
  await page.locator('#ferry-book').waitFor();
  assert.equal(await page.innerText('#ferry-book'),'取消渡客预约');
  await page.click('#action');
  await page.click('#depart-skip');
  await page.locator('#scene[data-phase=sailing]').waitFor();
  assert.match(await page.innerText('#aboard'),/^2\//);
});

test('友岛续航后按 G 接残图，查海区图并在 J 中看气象员和放弃委托',async t=>{
  const w=harbor('潮门港'),{ship:s,progress:p}=w;
  p.visited.push('北汊水道');p.crossings.push('北风灯');p.lights['北风灯']='lit';
  const id='潮门湾/raft/5';
  p.rescued.push(id);
  Object.assign(s,{phase:'ashore',berth:'青帆集',latch:'青帆集',point:[1500,1400],anchorUntil:60000,aboard:1});
  observe(p,s.region,s.point);
  s.voyage.requests={riders:[{id}],offer:{point:[1535,1400],until:45000,
    job:{kind:'chart',center:[1750,1400],point:[1650,1400]}}};
  const page=await open(t,w);
  await page.getByRole('button',{name:'返回船上',exact:true}).click();
  await page.getByRole('button',{name:'离岸续航',exact:true}).click();
  await page.locator('#order-action:enabled').waitFor();
  await page.keyboard.press('g');
  assert.match(await page.innerText('#order-detail'),/圈心西侧/);
  await page.keyboard.press('m');
  await page.locator('#atlas-dialog').waitFor();
  assert.match(await page.innerText('#atlas-selection'),/寻找补给点.*圈心西侧/);
  await page.keyboard.press('m');
  await page.keyboard.press('j');
  assert.match(await page.innerText('#crew-detail'),/北汊水道入口/);
  assert.match(await page.innerText('#order-log'),/寻找补给点/);
  await page.click('#order-abandon');
  assert.equal(await page.isVisible('#order-log'),false);
  await page.keyboard.press('j');
  assert.equal(await page.isVisible('#sea-order'),false);
});

test('同一地标有两个名字时，地标按钮跟随实际目的地并能取消',async t=>{
  const w=harbor('潮门港'),p=w.progress;
  observe(p,w.ship.region,w.ship.point,3000);
  const page=await open(t,w);
  await page.keyboard.press('m');
  await page.selectOption('#atlas-place','北风灯');
  await page.click('#add-marker');
  await page.fill('#marker-name','返程交接');
  await page.click('#add-marker');
  const second=page.locator('#marker-list .marker-record').last();
  await second.locator('[aria-pressed]').click();
  await page.selectOption('#atlas-place','潮门港');
  await page.selectOption('#atlas-place','北风灯');
  assert.equal(await page.getAttribute('#atlas-destination','aria-pressed'),'true');
  await page.click('#atlas-destination');
  await page.waitForFunction(()=>{
    const p=JSON.parse(localStorage.getItem('fog-harbor-world-v1')!).progress;
    return p.markers.length===2&&p.destination===null;
  });
  assert.equal(await page.locator('#marker-list [aria-pressed=true]').count(),0);
});

test('弦月渡至长帆渡分段显示外环埠补给，海图和罗盘不会误报全程缺粮',async t=>{
  const w=harbor('弦月渡'),p=w.progress;
  p.quests['main-inner']='active';
  p.quests['route-south']='claimed';
  p.visited.push('远星洋');
  p.crossings.push('月轮灯');
  p.lights['月轮灯']='lit';
  for(const id of [w.ship.region,'远星洋'])observe(p,id,[0,0],30000);
  const page=await open(t,w);
  await page.keyboard.press('m');
  await page.selectOption('#atlas-region','远星洋');
  await page.selectOption('#atlas-place','长帆渡');
  await page.click('#atlas-destination');
  assert.match(await page.innerText('#atlas-selection'),/外环埠/);
  assert.doesNotMatch(await page.innerText('#atlas-selection'),/还差/);
  const legs=page.locator('#atlas-legs li');
  assert.equal(await legs.count(),2);
  assert.match(await legs.first().innerText(),/外环埠.*耗粮.*余/);
  assert.match(await legs.last().innerText(),/长帆渡.*耗粮.*余/);
  await page.keyboard.press('m');
  await page.click('#action');
  await page.locator('#scene[data-phase=sailing]').waitFor();
  assert.match(await page.innerText('#destination-compass'),/外环埠.*补满/);
  assert.equal(await page.getAttribute('#destination-compass','data-shortage'),null);
});

test('同一地标有两个别名时，查看与切换目的地按所选标记操作',async t=>{
  const w=harbor('潮门港');
  observe(w.progress,w.ship.region,w.ship.point,3000);
  const page=await open(t,w);
  await page.keyboard.press('m');
  await page.selectOption('#atlas-place','北风灯');
  for(const label of ['北风甲','北风乙']){
    await page.fill('#marker-name',label);
    await page.click('#add-marker');
  }
  const rows=page.locator('#marker-list .marker-record');
  await rows.last().locator('[aria-pressed]').click();
  await rows.first().getByText('查看').click();
  assert.match(await page.innerText('#atlas-selection'),/^北风甲/);
  assert.equal(await page.innerText('#atlas-destination'),'设为目的地');
  await page.click('#atlas-destination');
  assert.equal(await rows.first().locator('[aria-pressed]').getAttribute('aria-pressed'),'true');
  assert.equal(await rows.last().locator('[aria-pressed]').getAttribute('aria-pressed'),'false');
  await page.selectOption('#atlas-place','北风灯');
  assert.equal(await page.innerText('#atlas-destination'),'取消目的地');
  assert.equal(await rows.count(),2);
});

test('把本港设为目的地再解缆，罗盘与巡航均提示已抵达',async t=>{
  const w=harbor('潮门港');
  w.progress.quests['main-inner']='active';
  w.progress.quests['route-east']='active';
  w.ship.loadout[0]='cruise';
  const page=await open(t,w);
  await page.keyboard.press('m');
  await page.selectOption('#atlas-place','潮门港');
  await page.click('#atlas-destination');
  assert.match(await page.innerText('#atlas-selection'),/潮门港.*已抵达/);
  await page.keyboard.press('m');
  await page.click('#action');
  await page.locator('#scene[data-phase=sailing]').waitFor();
  await page.keyboard.press('Shift+1');
  assert.match(await page.innerText('#feedback'),/已抵达/);
  assert.match(await page.innerText('#destination-compass'),/潮门港 · 已抵达$/);
});
