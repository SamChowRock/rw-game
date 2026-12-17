import {test} from 'node:test';
import assert from 'node:assert/strict';
import {worldGearTuning} from '../src/game/campaign.ts';
import {bearing,distance,harborReef,landAt,lampBranch,portLocation,reefAt,regions,routeDistance,village} from '../src/world/atlas.ts';
import {board,castOff,depart,fit,goAshore,mail,newWorld,upgrade} from '../src/world/harbor.ts';
import {breakableReef,cast,flash as signalLamp,moor,nearbyBeacon,steer,step as advance} from '../src/world/sailing.ts';
import {batteryShot,enemyRange} from '../src/world/encounters.ts';
import {chargedBeacon,harborReefOpen} from '../src/world/passage-gear.ts';
import {lowSupplies,passageCue,usePassageFind} from '../src/world/passage-events.ts';
import {stormPassageRisk} from '../src/world/storm-passage.ts';
import {hasPage,shipLimit} from '../src/world/ship-upgrades.ts';
import {buyAtShop} from '../src/world/shop.ts';
import {acceptQuest,claimQuest,questJournal} from '../src/world/quests.ts';
import {choosePostRoute} from '../src/world/post.ts';
import {dangerousSeaClearance,outerChapters} from '../src/world/outer-chapters.ts';
import {oceanLights,oceanRegions} from '../src/world/survey.ts';
import type {Exit,Place,Point,Region} from '../src/world/types.ts';
import {fairPassageWinds,steerAlong} from './world-pilot.ts';

// A chart-reading test pilot selects waypoints. All position, time, resources,
// encounters, lighthouse ratings and world progress come from normal gameplay.
function course(r:Region,from:Point,to:Point,allow:string[],openHarbor:boolean,avoidBatteries=true):Point[]{
  const obstacles=r.places.filter(p=>!allow.includes(p.id)&&['island','port','shore','pirate','fort'].includes(p.kind));
  function safe(p:Point){
    if(p[0]<4||p[1]<4||p[0]>r.width-4||p[1]>r.height-4)return false;
    if(obstacles.some(site=>{
      if(site.kind==='fort'&&avoidBatteries&&r.id!==village)return distance(p,site.point)<Math.max(106,enemyRange(site.id)+12);
      return distance(p,site.point)<(site.kind==='pirate'||site.kind==='fort'?106:62);
    }))return false;
    return ![[0,0],[10,0],[-10,0],[0,10],[0,-10]].some(([x,y])=>{
      const sample:Point=[p[0]+x,p[1]+y];
      const reef=reefAt(r,sample);
      return landAt(r,sample)||(reef&&!(openHarbor&&reef.id===harborReef.id));
    });
  }
  function clear(a:Point,b:Point){
    const count=Math.ceil(distance(a,b)/18);
    for(let i=1;i<count;i++){
      const p:Point=[a[0]+(b[0]-a[0])*i/count,a[1]+(b[1]-a[1])*i/count];
      if(!safe(p)||routeDistance(r,p)>165)return false;
    }
    return true;
  }
  if(clear(from,to))return [to];
  const grid=42,cols=Math.ceil(r.width/grid),rows=Math.ceil(r.height/grid);
  const point=(k:number):Point=>[(k%cols+.5)*grid,(Math.floor(k/cols)+.5)*grid];
  const nearest=(p:Point)=>Math.floor(p[1]/grid)*cols+Math.floor(p[0]/grid);
  const first=nearest(from),queue=[first],prev=new Map([[first,-1]]);
  const directions=[-1,1,-cols,cols,cols+1,cols-1,1-cols,-cols-1];
  for(let i=0;i<queue.length;i++){
    const k=queue[i],a=k===first?from:point(k);
    if(distance(a,to)<105&&clear(a,to)){
      const path:Point[]=[to];
      for(let j=k;j!==first;j=prev.get(j)!)path.push(point(j));
      path.reverse();
      const result:Point[]=[];
      let source=from;
      for(let j=0;j<path.length;){
        let next=j;
        while(next+1<path.length&&clear(source,path[next+1]))next++;
        source=path[next];result.push(source);j=next+1;
      }
      return result;
    }
    for(const delta of directions){
      const next=k+delta,b=point(next);
      if(next<0||next>=rows*cols||prev.has(next)||distance(a,b)>104)continue;
      if(!safe(b)||routeDistance(r,b)>165||!clear(a,b))continue;
      prev.set(next,k);queue.push(next);
    }
  }
  if(avoidBatteries&&r.places.some(p=>p.kind==='fort'))return course(r,from,to,allow,openHarbor,false);
  assert.fail('No charted course in '+r.id+' from '+from+' to '+to);
}

// The fixed test pilot needs different departure forecasts on six hard-mode legs.
// Only the weather seeds change. Fittings, supplies and rewards come from play.
const hardForecasts:Readonly<Partial<Record<number,number>>>={
  1:2,2:4,4:5,8:10,47:48,70:11,
};
for(const difficulty of ['easy','normal','hard'] as const)test(difficulty+' captain sails all 24 chapters, earns each dangerous passage and lights the entire world',t=>{
  const w=newWorld(difficulty),s=w.ship;
  let sailedMs=0,departures=0,passages=0,victory='',plateUses=0,reefUses=0,chargeUses=0;
  const completed:string[]=[];
  const gearUses=new Map<string,number>(),voyagesWithGearUse=new Set<number>();
  function use(slot:0|1){
    const id=s.loadout[slot];
    if(!id||!cast(w,slot))return false;
    gearUses.set(id,(gearUses.get(id)??0)+1);
    voyagesWithGearUse.add(departures);
    return true;
  }
  function checkJournal(){
    const current=()=>questJournal(w).find(q=>q.kind==='main'&&q.state!=='claimed');
    for(let q=current();q;q=current()){
      if(q.canAccept)assert.ok(acceptQuest(w,q.id));
      if(!claimQuest(w,q.id))break;
      completed.push(q.id);
    }
    const reply=questJournal(w).find(q=>q.id==='side-post-reply');
    if(reply?.canAccept)assert.ok(acceptQuest(w,reply.id));
    if(reply?.canClaim)assert.ok(claimQuest(w,reply.id));
  }
  function checkWin(action:string){
    if(!victory&&w.progress.won){
      assert.equal(s.phase,'sailing');
      victory=s.region+' · '+action+' · '+Math.round(sailedMs/1000)+' simulated seconds to first victory';
    }
  }
  function tick(ms:number){advance(w,ms);sailedMs+=ms;checkWin('crossing');}
  function signal(){
    const lamp=nearbyBeacon(w);
    if(lamp?.id==='双帆灯'&&!w.progress.lights[lamp.id]&&!s.shield){
      if(s.loadout[0]!=='turtle')return;
      assert.ok(use(0));plateUses++;
    }
    if(lamp?.id===chargedBeacon&&!w.progress.lights[lamp.id]&&!s.charge){
      if(s.loadout[1]!=='ray')return;
      assert.ok(use(1));chargeUses++;
    }
    signalLamp(w);checkWin(lamp?.id??'lamp');
  }
  function launch(seed=departures+1){
    checkJournal();
    // Prepare for the long round trips to the storm beacons. The itinerary
    // has already called at all three suppliers and earned the purchase price.
    if(s.tier===1&&w.progress.quests['main-star-meridian']==='claimed'){
      assert.ok(upgrade(w));assert.equal(s.supplies,90);
    }
    // Chapters 3 and 4 supply the 白夜海 and 远星洋 pages. Buy the remaining
    // pages en route, finishing the rack on the return leg after the 90-point refit.
    const buyPage=s.region==='鲸脊海沟'||(s.region==='月牙环礁'&&s.tier===2);
    if(buyPage&&!hasPage(w,'deepHold',s.region)){
      assert.ok(buyAtShop(w,'page:deepHold'),s.message);
    }
    if(w.progress.quests['main-first']==='claimed'&&!w.progress.lights['双帆灯'])assert.ok(fit(w,0,'turtle'));
    if(w.progress.quests['main-inner']==='claimed'){
      // Release any spare sails before assigning the next pair of slots.
      if(s.slotReserves[1])assert.ok(fit(w,1,null));
      const ice=s.lastPort==='霜桥港'&&w.progress.quests['main-ice']==='active';
      const reef=w.progress.quests['main-shoal-marks']==='claimed'&&!harborReefOpen(w.progress);
      if(ice)assert.ok(buyAtShop(w,'gear:waterBag'),s.message);
      assert.ok(fit(w,0,ice?'waterBag':reef?'breaker':s.inventory.turtle?'turtle':'sailfish'));
      if(w.progress.quests['main-thunder']==='claimed'&&!w.progress.lights[chargedBeacon])assert.ok(fit(w,1,'ray'));
      else assert.ok(fit(w,1,'sailfish',ice||reef?2:1));
    }
    assert.ok(depart(w));departures++;
    s.seed=difficulty==='hard'?(hardForecasts[departures]??seed):seed;
  }
  function drive(to:Point,done:()=>boolean,context:string){
    const from=s.point;
    for(let i=0;i<4000;i++){
      if(done())return;
      if(s.phase==='moored')assert.ok(castOff(w));
      assert.equal(s.phase,'sailing',context+' '+s.region+' '+s.point+' '+s.message);
      // Top up on the approach to the ice passage, before the waves stop collection.
      if(s.loadout[0]==='waterBag'&&!s.voyage.headSea&&shipLimit(w,'supplies')-s.supplies>=worldGearTuning.waterBag.storm)
        assert.ok(use(0));
      const nearby=passageCue(w);
      if(s.supplies<=lowSupplies&&nearby?.ready&&nearby.event.kind==='supplyBarrel')assert.ok(usePassageFind(w));
      const incoming=batteryShot(w);
      const locked=s.region!==village&&incoming?.phase==='locked';
      const pursued=s.region==='黑帆海峡'&&s.pirates.some(p=>p.phase==='chase');
      // Save the port's spare fast sail for a long adverse leg or an exposed
      // approach. Recompute the heading with the active sail before advancing.
      const slow=s.supplies<=30&&distance(s.point,to)>300&&s.speed>=30&&
        s.voyage.velocity&&Math.hypot(...s.voyage.velocity)<5;
      if(s.loadout[1]==='sailfish'&&(locked||slow||pursued))use(1);
      steerAlong(w,from,to);
      if(locked||pursued){
        if(!s.shield&&(s.loadout[0]==='turtle'||s.loadout[0]==='sailfish'))use(0);
      }
      const lamp=nearbyBeacon(w);
      if(lamp&&!w.progress.lights[lamp.id])signal();
      tick(250);
    }
    assert.fail('Unreached '+context+' '+s.point+' heading '+s.heading);
  }
  function navigate(to:Point,allow:string[],done:()=>boolean,context:string){
    const r=regions[s.region],path=course(r,s.point,to,allow,harborReefOpen(w.progress));
    for(let i=0;i<path.length;i++){
      const p=path[i],last=i===path.length-1;
      drive(p,()=>done()||(!last && distance(s.point,p)<12),context);
      if(done())return;
    }
  }
  function clearHarborReef(){
    assert.equal(s.region,harborReef.region);
    assert.ok(!harborReefOpen(w.progress));
    const approach:Point=[harborReef.point[0]-20,harborReef.point[1]-68];
    navigate(approach,[s.latch??'',harborReef.port],()=>distance(s.point,approach)<10,harborReef.id);
    for(let i=0;i<20&&breakableReef(w)?.id!==harborReef.id;i++){
      steer(w,bearing(s.point,harborReef.point));tick(50);
    }
    assert.equal(breakableReef(w)?.id,harborReef.id);
    assert.ok(use(0));assert.ok(harborReefOpen(w.progress));reefUses++;
  }
  function visit(port:Place){
    if(s.phase==='port'&&s.lastPort===port.id)return;
    if(s.phase==='port')launch();
    if(port.id===harborReef.port&&!harborReefOpen(w.progress))clearHarborReef();
    navigate(port.point,[s.latch??'',port.id],()=>s.phase==='port'&&s.lastPort===port.id,port.id);
  }
  function lightExit(e:Exit){
    const r=regions[s.region];
    if(e.id!=='引航水道'&&!w.progress.lights[e.id]){
      const branch=lampBranch(r,e.id)!;
      for(const p of branch)navigate(p,[s.latch??''],()=>distance(s.point,p)<11,e.id);
      assert.equal(s.fog,null);
      steer(w,null);
      for(let i=0;i<30&&!w.progress.lights[e.id];i++){signal();tick(125);}
      assert.ok(w.progress.lights[e.id],e.id+' at '+s.point);
      for(const p of branch.slice(0,-1).reverse())navigate(p,[],()=>distance(s.point,p)<11,e.id);
    }
  }
  function sailExit(e:Exit){
    if(e.to==='回风海')assert.equal(shipLimit(w,'supplies'),120);
    const r=regions[s.region];
    // Clear the eastern end of the quay before turning north in a crosswind.
    if(s.latch==='鲸背港'&&e.id==='青瓷灯'){
      const beyondQuay:Point=[715,819];
      drive(beyondQuay,()=>distance(s.point,beyondQuay)<12,e.id);
    }
    const approach:Point=[e.point[0]-66*e.normal[0],e.point[1]-66*e.normal[1]];
    lightExit(e);
    // A following wind can carry us through the mouth before we settle on
    // the approach waypoint. Do not steer to its coordinates on the next map.
    navigate(approach,[s.latch??''],()=>s.region!==r.id||distance(s.point,approach)<7,e.id);
    if(s.region!==r.id){assert.equal(s.region,e.to);passages++;return;}
    if(stormPassageRisk(w,e)&&r.id!=='长雷洋'){
      const [nx,ny]=e.normal;
      const shore:Point=[e.point[0]-24*nx-125*ny,e.point[1]-24*ny+125*nx];
      navigate(shore,[],()=>s.region!==r.id||distance(s.point,shore)<7||s.phase==='moored',e.id+' · 避风');
      if(s.region!==r.id){assert.equal(s.region,e.to);passages++;return;}
      if(s.phase==='sailing')assert.ok(moor(w));
      assert.equal(s.phase,'moored');
      for(let waits=0;waits<30&&stormPassageRisk(w,e);waits++)tick(20000);
      assert.equal(stormPassageRisk(w,e),0);assert.ok(castOff(w));
      const inland:Point=[e.point[0]-150*nx,e.point[1]-150*ny];
      navigate(inland,[],()=>distance(s.point,inland)<10,e.id);
      navigate(approach,[],()=>distance(s.point,approach)<7,e.id);
    }
    drive([e.point[0]+50*e.normal[0],e.point[1]+50*e.normal[1]],()=>s.region!==r.id,e.id);
    assert.equal(s.region,e.to);passages++;
  }
  launch();
  visit(portLocation('引航港').place);
  assert.ok(w.progress.tutorial);
  checkJournal();
  assert.equal(s.hp,12);assert.deepEqual(s.fragments.bracing,[village]);
  launch();sailExit(regions[village].exits[0]);
  const harbor=portLocation('潮门港').place;
  visit(harbor);
  // Sail both starter branches with the original hold, including each newly encountered lamp.
  for(const ports of [['风口渡','北汊口','风口渡','潮门港'],['南帆港','浮标站','南帆港','潮门港']]){
    for(const id of ports){
      const destination=portLocation(id),from=s.lastPort,r=regions[s.region];
      launch();
      if(destination.region!==r.id)sailExit(r.exits.find(e=>e.to===destination.region)!);
      visit(destination.place);
      assert.ok(s.voyage.ms<240000,from+' → '+id+' took '+s.voyage.ms/1000+'s');
      assert.ok(s.settlement!.supplies>=12,from+' → '+id+' left '+s.settlement!.supplies+' supplies');
      if(id==='浮标站'){
        checkJournal();assert.ok(choosePostRoute(w,'south'));
      }
    }
  }
  const market=regions[s.region].places.find(p=>p.id==='青帆集')!;
  checkJournal();const beforeMail=s.coins;
  for(let i=0;i<2;i++){
    launch();
    navigate(market.point,[harbor.id,market.id],()=>s.phase==='moored'&&s.berth===market.id,market.id);
    assert.ok(goAshore(w));assert.ok(mail(w,'market'));assert.ok(board(w));assert.ok(castOff(w));
    visit(harbor);
  }
  assert.equal(s.coins-beforeMail,6);
  assert.ok(['潮门港','北汊口','浮标站'].every(id=>w.progress.ports.includes(id)));
  assert.ok(upgrade(w));assert.equal(s.tier,1);assert.equal(s.supplies,60);
  const oceanExits=(r:string)=>regions[r].exits.filter(e=>e.to!==village&&dangerousSeaClearance(w.progress,e.to)?.cleared!==false);
  function closestPort(point:Point){
    return regions[s.region].places.filter(p=>p.kind==='port')
      .reduce((a,b)=>distance(point,a.point)<distance(point,b.point)?a:b);
  }
  function firstLeg(reached:(region:string)=>boolean){
    const queue:{r:string;first?:Exit}[]=[{r:s.region}],seen=new Set([s.region]);
    for(let i=0;i<queue.length;i++){
      const {r,first}=queue[i];
      if(reached(r))return first;
      for(const e of oceanExits(r))if(!seen.has(e.to)){seen.add(e.to);queue.push({r:e.to,first:first??e});}
    }
    assert.fail('No permitted route from '+s.region);
  }
  function sailLeg(e:Exit,cross=true){
    if(s.phase!=='port')visit(closestPort(s.point));
    visit(closestPort(e.point));
    launch(s.region==='远星洋'||e.to==='远星洋'?fairPassageWinds[s.lastPort]:undefined);
    if(cross)sailExit(e);else lightExit(e);
  }
  function sailTo(reached:(region:string)=>boolean){
    while(!reached(s.region))sailLeg(firstLeg(reached)!);
  }
  function callAt(id:string){
    const port=portLocation(id);
    sailTo(r=>r===port.region);
    if(s.phase==='sailing')visit(closestPort(s.point));
    visit(port.place);checkJournal();
  }
  callAt('红树渡');callAt('浮标站');callAt('观星港');
  assert.ok(completed.includes('main-far'));
  const portNames=new Set(Object.values(regions).flatMap(r=>r.places.filter(p=>p.kind==='port').map(p=>p.id)));
  for(const chapter of outerChapters){
    for(let moves=0;moves<18&&!completed.includes(chapter.id);moves++){
      checkJournal();
      if(completed.includes(chapter.id))break;
      const q=questJournal(w).find(q=>q.id===chapter.id)!;
      const target=q.nextStop??(portNames.has(q.location)?q.location:closestPort(s.point).id);
      if(target==='封港礁'){
        assert.equal(chapter.id,'main-breakers');
        assert.equal(q.state,'active');
        clearHarborReef();
        const ready=questJournal(w).find(q=>q.id===chapter.id)!;
        assert.equal(ready.state,'ready');
        assert.equal(ready.nextStop,harborReef.port);
        continue;
      }
      if(portNames.has(target)){callAt(target);continue;}
      const hasLight=(r:string)=>regions[r].exits.some(e=>e.id===target);
      sailTo(hasLight);
      const e=regions[s.region].exits.find(e=>e.id===target)!;
      const needsCrossing=chapter.checks.some(check=>check.kind==='crossings'&&check.names.includes(target)
        &&check.names.filter(id=>w.progress.crossings.includes(id)).length<check.needed);
      assert.ok(!needsCrossing||dangerousSeaClearance(w.progress,e.to)?.cleared!==false,chapter.id+' '+target);
      sailLeg(e,needsCrossing);
    }
    assert.ok(completed.includes(chapter.id),chapter.id+' · '+s.region+' '+JSON.stringify(questJournal(w).find(q=>q.id===chapter.id)));
  }
  const unexplored=(r:string)=>oceanExits(r).find(e=>!w.progress.crossings.includes(e.id));
  for(let legs=0;legs<oceanLights.length*3&&!w.progress.won;legs++){
    const e=unexplored(s.region)??firstLeg(r=>!!unexplored(r));assert.ok(e);
    sailLeg(e);
  }
  assert.equal(s.phase,'sailing');
  assert.ok(w.progress.won);assert.ok(victory);
  assert.deepEqual(w.progress.unfinishedSeas??[],[]);
  assert.equal(w.progress.visited.filter(id=>id!==village).length,oceanRegions.length);
  assert.equal(Object.keys(w.progress.lights).filter(id=>id!=='湾口灯').length,oceanLights.length);
  const finalPort=regions[s.region].places.filter(p=>p.kind==='port').reduce((a,b)=>distance(s.point,a.point)<distance(s.point,b.point)?a:b);
  visit(finalPort);checkJournal();
  assert.equal(w.progress.quests['side-post-reply'],'claimed');
  assert.deepEqual(completed,['main-first','main-inner','main-four','main-far',...outerChapters.map(q=>q.id),'main-world']);
  assert.equal(completed.length,24);
  assert.equal(plateUses,1);assert.equal(reefUses,1);assert.equal(chargeUses,1);
  t.diagnostic(voyagesWithGearUse.size+' voyages with gear activations: '+JSON.stringify(Object.fromEntries(gearUses)));
  t.diagnostic(departures+' departures, '+passages+' sea crossings, '+Math.round(sailedMs/1000)+' simulated seconds; victory at '+victory);
});
