import test from 'node:test';
import assert from 'node:assert/strict';
import { regions, village } from '../src/world/atlas.ts';
import { newWorld } from '../src/world/harbor.ts';
import { chooseItinerary, finaleLead, routePlans, routeTip, trackedItinerary } from '../src/world/itineraries.ts';
import { collectDispatch, outerChapters } from '../src/world/outer-chapters.ts';
import { questJournal } from '../src/world/quests.ts';
import { buySpecial, claimSail, equippedSail, restoreShipping } from '../src/world/shipping.ts';
import { loadWorld, saveWorld } from '../src/world/storage.ts';
import { oceanLights, oceanRegions } from '../src/world/survey.ts';
import type { World } from '../src/world/types.ts';

function port(w:World,id:string){
  const r=regions[id],port=r.places.find(p=>p.kind==='port')!;
  Object.assign(w.ship,{region:id,phase:'port',berth:port.id,lastPort:port.id,point:[...port.point]});
}
function journey(quest:string){
  const w=newWorld('normal');
  Object.assign(w.progress.quests,{'main-first':'claimed','main-inner':'claimed','main-four':'claimed','main-far':'claimed'});
  for(const chapter of outerChapters){
    if(chapter.id===quest)break;
    w.progress.quests[chapter.id]='claimed';
  }
  w.progress.quests[quest]='active';
  return w;
}

test('all ten dispatch itineraries track real consecutive straits and release the route on pickup',()=>{
  for(const [id,start] of [
    ['main-north-post','远星洋'],['main-fog-post','裂冰峡'],['main-south-post','黑帆海峡'],
    ['main-moon-post','碎浪群礁'],['main-island-post','长雷洋'],
  ]){
    const from=outerChapters.find(c=>c.id===id)!.dispatch!.from;
    for(const n of [0,1]){
      const w=journey(id);
      port(w,start);
      const plans=routePlans(w);
      assert.equal(plans.length,2,id);
      assert.equal(chooseItinerary(w,'unknown'),false);
      assert.ok(chooseItinerary(w,plans[n].id));
      assert.equal(chooseItinerary(w,plans[n].id),false);
      assert.equal(routePlans(w)[n].selected,true);
      restoreShipping(w.progress,JSON.parse(JSON.stringify(w.progress.trade)));
      const next=()=>questJournal(w).find(q=>q.id===id)!;
      let hops=0;
      while(trackedItinerary(w)){
        assert.ok(hops++<8);
        const r=regions[w.ship.region],leg=r.exits.find(e=>e.id===next().nextStop);
        assert.ok(leg);
        assert.ok(next().hint.includes(plans[n].name)&&next().hint.includes(leg.to));
        port(w,leg.to);
      }
      assert.equal(hops,parseInt(plans[n].detail));
      assert.equal(next().nextStop,from);
      assert.ok(regions[w.ship.region].places.some(p=>p.id===from));
      w.ship.berth=from;
      assert.ok(collectDispatch(w));
      assert.equal(w.progress.trade?.route,undefined);
      assert.deepEqual(routePlans(w),[]);
    }
  }
});

test('a captain can change or ignore the suggested fork without surveying a tile or changing chapter requirements',()=>{
  const id='main-south-post',w=journey(id),p=w.progress;
  port(w,'长礁海');
  const chartBefore=structuredClone(p.charts);
  p.lights['礁门灯']=p.lights['红树灯']='lit';
  const [direct,detour]=routePlans(w);
  assert.match(direct.detail,/2 峡 · 0 盏暗灯/);
  assert.match(detour.detail,/3 峡 · 2 盏暗灯/);
  assert.match(routeTip(w),/礁门灯.*落霞灯.*暮色浅滩.*晚潮灯/);
  assert.ok(chooseItinerary(w,direct.id));
  assert.equal(trackedItinerary(w)?.nextStop,'礁门灯');
  assert.ok(chooseItinerary(w,detour.id));
  assert.equal(trackedItinerary(w)?.nextStop,'落霞灯');
  assert.ok(chooseItinerary(w,null));
  assert.equal(questJournal(w).find(q=>q.id===id)?.nextStop,'红树渡');
  assert.ok(chooseItinerary(w,detour.id));
  w.ship.phase='sailing';
  assert.equal(chooseItinerary(w,direct.id),false);
  assert.deepEqual(routePlans(w),[]);
  port(w,'浮标群岛');
  assert.equal(trackedItinerary(w)?.nextStop,'红树灯');
  port(w,'红树水巷');
  assert.ok(collectDispatch(w));
  assert.equal(p.dispatch,id);
  assert.deepEqual(p.charts,chartBefore);
  assert.deepEqual(p.lights,{'礁门灯':'lit','红树灯':'lit'});
});

test('port autosave retains the chosen fork, discounted supplies and festival sail in the same world',()=>{
  const w=journey('main-south-post'),p=w.progress;
  port(w,'长礁海');
  p.tutorial=true;
  p.visited.push(w.ship.region);
  p.ports.push(w.ship.lastPort);
  for(const r of oceanRegions)if(r.group==='东部外海')for(const e of r.exits)p.lights[e.id]='lit';
  const choice=routePlans(w)[1].id;
  w.ship.coins=12;
  assert.ok(chooseItinerary(w,choice));
  assert.ok(claimSail(w,'东部外海'));
  assert.ok(buySpecial(w));
  const data=new Map<string,string>();
  const store:Storage={
    get length(){return data.size;},key:i=>[...data.keys()][i]??null,
    getItem:id=>data.get(id)??null,setItem:(id,v)=>data.set(id,v),
    removeItem:id=>data.delete(id),clear:()=>data.clear(),
  };
  assert.ok(saveWorld(store,w));
  const reloaded=loadWorld(store);
  assert.equal(reloaded.id,w.id);
  assert.equal(reloaded.ship.inventory.waterBag,1);
  assert.equal(equippedSail(reloaded.progress)?.name,'雷云紫帆');
  assert.equal(trackedItinerary(reloaded)?.nextStop,'落霞灯');
  assert.equal(routePlans(reloaded).find(b=>b.selected)?.id,choice);
});

test('finale prioritizes nearby dark lights from either shore, groups local leads and still points to an unvisited sea once lit',()=>{
  const w=journey('main-world'),p=w.progress;
  p.visited=[village,...oceanRegions.map(r=>r.id)];
  for(const id of oceanLights)p.lights[id]='lit';
  delete p.lights['归帆灯'];delete p.lights['寒鸦灯'];delete p.lights['松针灯'];
  port(w,'远星洋');
  w.ship.point=regions['远星洋'].places.find(site=>site.id==='归帆灯')!.point;
  const before=structuredClone(p);
  assert.equal(finaleLead(w).nextStop,'归帆灯');
  assert.deepEqual(p,before);
  delete p.lights['望星灯'];
  assert.match(finaleLead(w).hint,/归帆灯.*望星灯/);
  for(const id of oceanLights)p.lights[id]='lit';
  p.visited=p.visited.filter(id=>id!=='暮色浅滩');
  port(w,'长礁海');
  assert.equal(finaleLead(w).nextStop,'落霞灯');
  assert.match(finaleLead(w).hint,/驶入相邻海区/);
  delete p.lights['落霞灯'];
  assert.match(finaleLead(w).hint,/落霞灯.*新海区/);
});

test('只探过入口的险海仍有终章指引，出港能找到航口，入境后引导直穿',()=>{
  const w=journey('main-world'),p=w.progress;
  p.visited=oceanRegions.map(r=>r.id);
  for(const id of oceanLights)p.lights[id]='lit';
  p.unfinishedSeas=['回风海'];
  port(w,'月牙环礁');
  assert.equal(finaleLead(w).nextStop,'帆羽灯');
  assert.match(finaleLead(w).hint,/逆浪/);
  w.ship.region='回风海';w.ship.voyage.headSea='帆羽灯';
  assert.match(finaleLead(w).hint,/逆浪/);
});
