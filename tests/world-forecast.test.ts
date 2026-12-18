import assert from 'node:assert/strict';
import test from 'node:test';
import { portLocation, regions, sight } from '../src/world/atlas.ts';
import { sailingForecast } from '../src/world/forecast.ts';
import { arrive, board, castOff, depart, fit, newWorld } from '../src/world/harbor.ts';
import { netAdvice, passageCue } from '../src/world/passage-events.ts';
import { pilotAnswer } from '../src/world/pilot-advice.ts';
import { steer, step } from '../src/world/sailing.ts';
import { loadWorld, saveWorld } from '../src/world/storage.ts';
import { stormPassageRisk } from '../src/world/storm-passage.ts';
import { addMarker, observe, setDestination } from '../src/world/survey.ts';
import { windFor } from '../src/world/wind.ts';

function dock(port:string,seed=0){
  const w=newWorld('normal'),p=w.progress,{place,region}=portLocation(port);
  Object.assign(w.ship,{point:[...place.point],lastPort:port,berth:port,region,seed});
  p.visited.push(region);p.ports.push(port);
  p.quests['main-first']='claimed';p.quests['main-inner']='claimed';p.lights['湾口灯']='lit';
  observe(p,region,w.ship.point);
  return w;
}

test('抵港生成下次风况，保存续玩、调整配装和实际解缆都沿用预报',t=>{
  const data=new Map<string,string>();
  const store:Storage={get length(){return data.size;},key:i=>[...data.keys()][i]??null,
    clear:()=>data.clear(),getItem:k=>data.get(k)??null,setItem:(k,v)=>{data.set(k,v);},removeItem:k=>{data.delete(k);}};
  const w=newWorld('normal');
  w.ship.seed=0;
  const initial=sailingForecast(w);
  assert.equal(depart(w),true);
  assert.equal(w.ship.seed,0);
  assert.equal(initial.heading,windFor(w).heading);
  w.ship.point=[...portLocation('引航港').place.point];
  let seed=17;
  t.mock.method(Math,'random',()=>seed/0x100000000);
  assert.ok(arrive(w,'引航港'));
  assert.equal(w.ship.seed,17);
  const forecast=sailingForecast(w);
  assert.ok(saveWorld(store,w));
  const loaded=loadWorld(store);
  assert.equal(loaded.id,w.id);
  assert.deepEqual(sailingForecast(loaded),forecast);
  assert.ok(fit(loaded,1,'turtle'));
  seed=25;
  assert.ok(depart(loaded));
  assert.equal(loaded.ship.seed,17);
  assert.equal(windFor(loaded).heading,forecast.heading);
  assert.equal(sailingForecast(loaded).weather,forecast.weather);
});

test('友岛等风后刷新预报，登船离岸不重新抽天气',()=>{
  const w=dock('潮门港',2),s=w.ship;
  const island=regions[s.region].places.find(site=>site.kind==='island')!;
  Object.assign(s,{phase:'ashore',berth:island.id,point:[...island.point]});
  const initial=sailingForecast(w);
  step(w,20000);
  const later=sailingForecast(w);
  assert.notEqual(later.weather,initial.weather);
  assert.ok(board(w));assert.ok(castOff(w));
  assert.equal(windFor(w).heading,later.heading);
  assert.equal(sailingForecast(w).weather,later.weather);
});

test('只预报已知航口，气象员按穿越记录报告邻区，查询不改测绘',()=>{
  const w=dock('风口渡',12),s=w.ship,p=w.progress;
  const north=regions[s.region].exits.find(e=>e.id==='北风灯')!;
  assert.deepEqual(sailingForecast(w,true).passages,[]);
  observe(p,s.region,north.point);
  const forecast=sailingForecast(w,true);
  assert.equal(forecast.passages.length,1);
  assert.ok(forecast.passages[0].includes('遇浪 '+stormPassageRisk(w,north)+'%'));
  assert.deepEqual(forecast.adjacent,[]);
  assert.deepEqual(forecast.items,['ballast','waterBag']);
  p.visited.push(north.to);p.crossings.push(north.id);
  const before=structuredClone(w);
  assert.deepEqual(sailingForecast(w).adjacent,[]);
  assert.match(sailingForecast(w,true).adjacent.join(''),/^北汊水道入口/);
  assert.deepEqual(w,before);
});

test('航行进入逆浪段，暴雨中也不再推荐水囊',()=>{
  const w=dock('避雷港'),s=w.ship;
  const mouth=regions[s.region].exits.find(e=>e.id==='雷鸣灯')!;
  depart(w);
  s.point=mouth.point;
  observe(w.progress,s.region,s.point);
  s.voyage.headSea=mouth.id;
  assert.ok(!sailingForecast(w).items.includes('waterBag'));
  assert.doesNotMatch(pilotAnswer(w,2),/集雨水囊|接雨补给/);
});

test('已测航口按目的海区建议舱容，舱容合适但余粮不足时另行提示',()=>{
  const w=dock('霜桥港'),s=w.ship,p=w.progress;
  const ice=regions[s.region].exits.find(e=>e.id==='裂冰灯')!;
  assert.deepEqual(sailingForecast(w).holds,[]);
  observe(p,s.region,ice.point);
  assert.deepEqual(sailingForecast(w).holds,[{name:'裂冰灯',recommended:60,capacity:36,warning:''}]);
  p.blueprints.push('deepHold');
  s.supplies=2;
  const [hold]=sailingForecast(w).holds;
  assert.equal(hold.recommended,60);
  assert.equal(hold.capacity,60);
  assert.match(hold.warning,/余粮不足.*36 点/);
  s.supplies=60;
  assert.equal(sailingForecast(w).holds[0].warning,'');
  const back=dock('冰缝港');
  observe(back.progress,back.ship.region,back.ship.point,20000);
  assert.equal(sailingForecast(back).passages.length,2);
  assert.deepEqual(sailingForecast(back).holds,[]);
});

test('风况只报两处，同区另一个已知险海航口也要列出建议舱容',()=>{
  const w=dock('燕尾渡'),p=w.progress,s=w.ship;
  s.tier=1;
  s.supplies=60;
  observe(p,s.region,s.point,20000);
  const blue=regions[s.region].exits.find(e=>e.id==='燕尾灯')!;
  setDestination(p,addMarker(p,s.region,blue.point)!.id);
  const forecast=sailingForecast(w);
  assert.equal(forecast.passages.length,2);
  assert.match(forecast.passages[0],/^燕尾灯/);
  assert.deepEqual(new Set(forecast.holds),new Set([
    {name:'黑旗灯',recommended:60,capacity:60,warning:''},
    {name:'雷鸣灯',recommended:90,capacity:60,warning:''},
  ]));
});

test('追踪的已知航口优先，配装按风向、暗礁、长航段和待救人员变化',()=>{
  for(const [port,mouth,seed,items] of [
    ['潮门港','引航水道',2,['windlass','sailfish']],
    ['深水渡','望星灯',0,['soundReefs','breaker']],
    ['观星港','归帆灯',0,['cruise','patchHull']],
    ['珊瑚港','珊瑚灯',0,['dolphin','rescueBoat']],
  ] as const){
    const w=dock(port,seed),s=w.ship,p=w.progress,r=regions[s.region];
    for(const site of r.places)if(site.kind==='beacon')p.lights[site.id]='lit';
    observe(p,r.id,s.point,20000);
    const exit=r.exits.find(e=>e.id===mouth)!;
    setDestination(p,addMarker(p,r.id,exit.point)!.id);
    const forecast=sailingForecast(w);
    assert.ok(forecast.passages[0].startsWith(mouth));
    assert.deepEqual(forecast.items,items);
    if(items[0]==='dolphin'){
      p.rescued.push(...r.places.filter(site=>site.kind==='raft').map(site=>site.id));
      assert.ok(!sailingForecast(w).items.includes('dolphin'));
    }
  }
});

test('已经交付首章但湾口灯仍暗时，出港预报优先提醒双帆灯用的护板',()=>{
  const w=dock('引航港');
  delete w.progress.lights['湾口灯'];
  w.progress.quests['main-inner']='active';
  assert.match(sailingForecast(w).advice,/双帆灯.*龟甲护板/);
  w.progress.lights['双帆灯']='lit';
  assert.doesNotMatch(sailingForecast(w).advice,/双帆灯/);
});

test('第十六章出港前优先推荐破礁锤，缺货提示补领，已装显示槽位，清礁后不再提示',()=>{
  for(const port of ['珊瑚港','鹰嘴渡']){
    const w=dock(port);
    w.progress.quests['main-shoal-marks']='claimed';
    assert.equal(sailingForecast(w).items[0],'breaker');
    assert.match(pilotAnswer(w,2),/补领锤鲨破礁锤/);
    w.ship.inventory.breaker=1;
    assert.ok(fit(w,1,'breaker'));
    assert.match(pilotAnswer(w,2),/锤鲨破礁锤.*Shift\+2/);
    w.progress.harborReefCleared=true;
    assert.notEqual(sailingForecast(w).items[0],'breaker');
  }
});

test('暴雨正顺风对地 73 时渔网提前可见，留 0.8 秒反应后能正常转向绕过',()=>{
  const seeds=[190,707,2125,2203,3015,3113,3148,3200,3226,4080,4375,4976,5068,5115,5681,5684,6128,6138,6981,7275];
  for(const seed of seeds){
    const w=newWorld('normal'),s=w.ship;
    w.progress.blueprints=['lightRigging','oceanSails','stormRig'];
    depart(w);
    Object.assign(s,{region:'远星洋',point:[1340,1400],speed:45,helm:0,heading:0,latch:null,seed});
    while(!s.voyage.passage?.active.length&&s.voyage.ms<5000)step(w,50);
    const cue=passageCue(w);
    assert.ok(cue?.event.net);
    assert.ok(cue.gap>sight&&cue.gap<=cue.event.net.lookout!);
    assert.match(netAdvice(s,cue.event),/约 3\.\d 秒挂网/);
    const straight=structuredClone(w);
    step(straight,2950);assert.equal(straight.ship.hp,12);
    step(straight,300);assert.equal(straight.ship.hp,9);
    step(w,800);steer(w,Math.PI/2);
    for(let t=0;t<8000&&s.point[0]<cue.event.point[0]+40;t+=50){
      step(w,50);
      if(s.point[1]>1540)steer(w,0);
    }
    assert.ok(s.point[0]>=cue.event.point[0]+40);
    assert.equal(s.hp,12);
  }
});
