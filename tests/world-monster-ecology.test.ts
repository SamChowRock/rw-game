import assert from 'node:assert/strict';
import test from 'node:test';
import { regions } from '../src/world/atlas.ts';
import { depart, newWorld } from '../src/world/harbor.ts';
import { step, steer } from '../src/world/sailing.ts';
import { seaAlerts } from '../src/world/sea-alerts.ts';
import { activeSeaMonster, recentSurfacing } from '../src/world/sea-monster.ts';
import { loadWorld } from '../src/world/storage.ts';
import { isMapped } from '../src/world/survey.ts';
import type { Point, World } from '../src/world/types.ts';
import { windFor } from '../src/world/wind.ts';

function offshore(region='鲸脊海沟',point:Point=[4000,1500]){
  const w=newWorld('normal');
  w.progress.tutorial=true;
  w.progress.visited.push(region);
  assert.ok(depart(w));
  Object.assign(w.ship,{region,point,seed:234,anchorUntil:120000});
  return w;
}
function wake(w:World){
  for(let i=0;i<150&&!activeSeaMonster(w.ship);i++)step(w,100);
  const a=activeSeaMonster(w.ship);
  assert.ok(a?.phase==='wake');
  return a;
}
function alert(w:World){
  return seaAlerts(w,{wind:windFor(w),ready:()=>'',offCourse:true});
}

test('逐浪鲛在内湾和东部出没，只有顺风脱身才记下习性',()=>{
  const w=offshore(),s=w.ship;
  assert.equal(wake(w).kind,'shark');
  assert.match(alert(w).summary,/逐浪鲛.*顺风/);
  const second=structuredClone(w);
  second.ship.point=[4000,1100];step(second,100);
  assert.deepEqual(second.progress.monsterNotes,[{kind:'shark',region:'鲸脊海沟'}]);
  assert.equal(second.ship.coins,0);
  s.anchorUntil=0;steer(w,0);step(w,2000);
  assert.equal(s.coins,1);
  assert.deepEqual(w.progress.monsterNotes,[{kind:'shark',region:'鲸脊海沟',observed:true}]);
  assert.equal(wake(offshore('潮门湾',[350,700])).kind,'shark');
});

test('北岸和南部的听潮鳐听见操舵会警觉，连续松舵两秒才安静离开',()=>{
  for(const [sea,point] of [['松门峡',[200,1000]],['红树水巷',[1300,1935]]] as [string,Point][]){
    const w=offshore(sea,point),s=w.ship;
    assert.equal(wake(w).kind,'ray');
    assert.match(alert(w).summary,/听潮鳐.*松舵/);
    step(w,1800);steer(w,0);step(w,50);steer(w,null);step(w,1900);
    assert.equal(s.coins,0);
    step(w,150);
    assert.equal(s.voyage.seaMonster?.phase,'cooldown');
    assert.equal(s.coins,1);
    assert.equal(s.hp,12);
  }
});

test('夜间亮灯引来逐光乌贼，熄灯期间暂停不计时，重新点亮会中断',()=>{
  const w=offshore(),s=w.ship;
  w.progress.sunMs=300000;
  assert.equal(wake(w).kind,'squid');
  assert.match(alert(w).summary,/逐光乌贼.*熄灯/);
  const lit=structuredClone(w);step(lit,11000);
  assert.equal(lit.ship.hp,10);
  assert.equal(lit.ship.coins,0);
  w.progress.lampOff=true;step(w,1300);s.phase='paused';step(w,10000);s.phase='sailing';
  assert.equal(s.voyage.seaMonster?.phase,'wake');
  delete w.progress.lampOff;step(w,100);
  w.progress.lampOff=true;step(w,1900);
  assert.equal(s.coins,0);
  step(w,100);
  assert.equal(s.voyage.seaMonster?.phase,'cooldown');
  assert.equal(s.coins,1);
  assert.equal(s.hp,12);
});

test('夜里熄灯遇到星灯鲸，选择点亮回应才补绘海图，多次回应不重复发钱',()=>{
  const w=offshore(),s=w.ship;
  w.progress.sunMs=300000;w.progress.lampOff=true;
  assert.equal(wake(w).kind,'whale');
  assert.match(alert(w).summary,/星灯鲸.*点亮/);
  const unchecked=structuredClone(w);
  step(unchecked,14000);
  assert.equal(unchecked.ship.hp,12);
  assert.equal(unchecked.ship.coins,0);
  assert.equal(unchecked.ship.voyage.seaMonster?.phase,'cooldown');
  const reveal:Point=[4200,1500];
  assert.equal(isMapped(w.progress,s.region,reveal),false);
  delete w.progress.lampOff;step(w,1900);
  assert.equal(isMapped(w.progress,s.region,reveal),false);
  step(w,100);
  assert.equal(isMapped(w.progress,s.region,reveal),true);
  assert.equal(isMapped(w.progress,s.region,[4320,1500]),false);
  assert.match(s.message,/星灯鲸.*补绘/);
  assert.equal(s.coins,1);
  w.progress.lampOff=true;step(w,30000);
  assert.equal(wake(w).kind,'whale');
  delete w.progress.lampOff;step(w,2000);
  assert.equal(s.coins,1);
  assert.deepEqual(w.progress.monsterNotes,[{kind:'whale',region:'鲸脊海沟',observed:true}]);
});

test('黎明时仍可回应夜里出现的星灯鲸，错过时机后不再提示点灯',()=>{
  const w=offshore();
  w.progress.sunMs=425000;w.progress.lampOff=true;
  assert.equal(wake(w).kind,'whale');
  step(w,6000);
  const late=structuredClone(w);
  step(late,100);
  assert.doesNotMatch(alert(late).summary,/按 L/);
  delete w.progress.lampOff;step(w,2000);
  assert.equal(w.ship.coins,1);
  assert.equal(recentSurfacing(w.ship)?.kind,'whale');
  w.ship.phase='paused';step(w,5000);
  assert.equal(recentSurfacing(w.ship)?.kind,'whale');
  w.ship.phase='sailing';step(w,3600);
  assert.equal(recentSurfacing(w.ship),undefined);
});

test('续玩保留已记录的习性，忽略损坏和重复条目，不计入普通生物委托',()=>{
  const w=offshore('潮门湾',[350,700]),s=w.ship;
  w.progress.sunMs=300000;w.progress.lampOff=true;
  wake(w);delete w.progress.lampOff;step(w,2000);
  assert.equal(s.coins,1);
  const quay=regions['潮门湾'].places.find(site=>site.id==='青帆集')!;
  Object.assign(s,{phase:'ashore',point:quay.point,berth:quay.id,latch:quay.id});
  const raw=JSON.parse(JSON.stringify(w));
  raw.progress.monsterNotes.push(null,{kind:'bogus',region:'潮门湾'},{kind:'whale',region:'潮门湾'},{kind:'ray',region:'西湾新手村'});
  const entries=new Map<string,string>([['fog-harbor-world-v1',JSON.stringify(raw)]]);
  const resumed=loadWorld({getItem:k=>entries.get(k)??null,setItem:(k,v)=>{entries.set(k,v);},removeItem:k=>{entries.delete(k);},clear:()=>entries.clear(),key:()=>null,length:1});
  assert.equal(resumed.id,w.id);
  assert.equal(resumed.ship.coins,1);
  assert.deepEqual(resumed.progress.monsterNotes,[{kind:'whale',region:'潮门湾',observed:true}]);
  assert.deepEqual(resumed.progress.sightings,[]);
});
