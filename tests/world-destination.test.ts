import assert from 'node:assert/strict';
import test from 'node:test';
import { distance, portLocation, regions } from '../src/world/atlas.ts';
import { sailingForecast } from '../src/world/forecast.ts';
import { depart, fit, newWorld } from '../src/world/harbor.ts';
import { destinationBearing, mailCourse } from '../src/world/labels.ts';
import { cast, step } from '../src/world/sailing.ts';
import { addMarker, destinationRoute, knownRoute, knownRouteSeconds, observe, setDestination } from '../src/world/survey.ts';

function oldMast(seed=2,local=false){
  const w=newWorld('normal'),{progress:p,ship:s}=w;
  const start=portLocation('旧桅港'),end=portLocation('鲸背港');
  Object.assign(s,{region:start.region,point:[...start.place.point],berth:'旧桅港',lastPort:'旧桅港',seed});
  p.tutorial=true;
  p.visited.push('长礁海','鲸脊海沟','远星洋','断桅群礁');
  p.ports.push(s.lastPort,end.place.id);
  p.crossings.push('归帆灯','望星灯','断桅灯','鲸骨灯');
  for(const id of p.crossings)p.lights[id]='lit';
  for(const id of p.visited)observe(p,id,[0,0],20000);
  const target=local?regions[s.region].places.find(p=>p.id==='断桅灯')!:end.place;
  const marker=addMarker(p,local?s.region:end.region,target.point)!;
  setDestination(p,marker.id);
  assert.ok(fit(w,0,'cruise'));
  return {w,p,s,marker};
}

test('旧桅港可直接接入断桅灯航道，不折返出发港',()=>{
  for(const delay of [0,500]){
    const {w,p,s,marker}=oldMast(2,true);
    assert.ok(depart(w));
    step(w,delay);
    assert.ok(cast(w,0));
    assert.ok(s.cruise?.every(node=>node.point[0]<700),'无需先到东侧枢纽再向西横穿港池');
    for(let n=0;n<900&&s.phase==='sailing'&&distance(s.point,marker.point)>45;n++)step(w,100);
    assert.equal(s.phase,'sailing');
    assert.ok(distance(s.point,marker.point)<=45);
    assert.equal(p.destination,marker.id);
  }
});

test('旧桅港前往鲸背港时，预报和罗盘与自动巡航均优先经断桅灯',()=>{
  const {w,p,s,marker}=oldMast();
  const path=knownRoute(p,s.region,s.point,marker)!;
  assert.equal(path.find(pt=>pt.region!==s.region)?.region,'长礁海');
  assert.match(sailingForecast(w).passages[0],/^断桅灯/);
  assert.match(destinationBearing(p,s.region,s.point),/西 /);
  const estimate=destinationRoute(p,s)!;
  assert.equal(estimate.exit?.id,'断桅灯');
  assert.equal(estimate.seconds,knownRouteSeconds(p,s,marker));
  assert.ok(estimate.seconds!<160);
  assert.ok(depart(w));
  assert.ok(cast(w,0));
  s.voyage.mailPort='鲸背港';
  assert.match(mailCourse(w),/先到断桅灯航口/);
  step(w,15000);
  assert.ok(destinationRoute(p,s)!.seconds!<estimate.seconds!);
  assert.match(destinationBearing(p,s),/断桅灯航口/);
  for(let n=0;n<900&&s.phase==='sailing'&&s.region==='断桅群礁';n++)step(w,100);
  assert.equal(s.region,'长礁海');
  assert.equal(destinationRoute(p,s)!.exit?.id,'鲸骨灯');
  assert.equal(destinationRoute(p,s)!.seconds,knownRouteSeconds(p,s,marker));
});

test('未测通时只给已知航口，补测后更新航时，取消后清除引导',()=>{
  const {w,p,s,marker}=oldMast();
  p.charts['长礁海'].cells={};
  p.charts['远星洋'].cells={};
  assert.equal(destinationRoute(p,s)!.seconds,null);
  assert.equal(destinationRoute(p,s)!.exit?.id,'归帆灯');
  observe(p,'长礁海',[0,0],5000);
  assert.equal(destinationRoute(p,s)!.exit?.id,'断桅灯');
  assert.equal(destinationRoute(p,s)!.seconds,knownRouteSeconds(p,s,marker));
  const initial=destinationRoute(p,s)!.seconds!;
  p.blueprints.push('lightRigging');
  assert.ok(destinationRoute(p,s)!.seconds!<initial);
  setDestination(p,null);
  assert.equal(destinationRoute(p,s),undefined);
  assert.equal(destinationBearing(p,w.ship),'');
});
