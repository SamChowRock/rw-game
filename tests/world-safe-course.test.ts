import assert from 'node:assert/strict';
import test from 'node:test';
import { dockRadius, portLocation, regions, routeDistance } from '../src/world/atlas.ts';
import { depart, fit, newWorld } from '../src/world/harbor.ts';
import { cast, step } from '../src/world/sailing.ts';
import { addMarker, observe, setDestination } from '../src/world/survey.ts';

test('所有航道都避开敌占岛的自动靠岸范围',()=>{
  const unsafe:string[]=[];
  for(const region of Object.values(regions))for(const site of region.places){
    if(site.kind!=='pirate'&&site.kind!=='fort')continue;
    if(routeDistance(region,site.point)<=dockRadius)unsafe.push(site.id);
  }
  assert.deepEqual(unsafe,[]);
});

for(const [from,to] of [['南帆港','浮标站'],['浮标站','南帆港'],['鹰嘴渡','月牙港'],['月牙港','鹰嘴渡']]){
  test(from+' 至 '+to+' 的已测航路可巡航到港',()=>{
    const w=newWorld('normal'),{progress:p,ship:s}=w;
    const start=portLocation(from),end=portLocation(to);
    const exit=regions[start.region].exits.find(e=>e.to===end.region)!;
    Object.assign(s,{region:start.region,point:[...start.place.point],berth:from,lastPort:from,seed:1});
    p.tutorial=true;
    p.quests['main-first']='claimed';
    p.ports.push(from,to);
    p.crossings.push(exit.id);
    p.lights[exit.id]='lit';
    for(const id of [start.region,end.region]){
      p.visited.push(id);
      observe(p,id,[0,0],Math.hypot(regions[id].width,regions[id].height));
    }
    const marker=addMarker(p,end.region,end.place.point)!;
    setDestination(p,marker.id);
    assert.ok(fit(w,0,'cruise'));
    assert.ok(depart(w));
    assert.ok(cast(w,0));
    step(w,390000);
    assert.equal(s.berth,to,s.message);
  });
}
