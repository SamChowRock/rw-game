import {test} from 'node:test';
import assert from 'node:assert/strict';
import {regions,village,baseSpeed,distance,coastDistance,landAt,fogAt,lampBranch,portLocation,routeDistance} from '../src/world/atlas.ts';
import {observe,knownRoute,isMapped,addMarker,removeMarker,setDestination} from '../src/world/survey.ts';
import {cruisingSpeed} from '../src/world/ship-upgrades.ts';
import {newWorld} from '../src/world/harbor.ts';
import type {Point,Progress} from '../src/world/types.ts';

test('atlas has reciprocal navigable straits, safe light approaches, and actual waterfronts',()=>{
  const maps=Object.values(regions);
  assert.equal(maps.length,27);
  assert.equal(maps.flatMap(r=>r.places.filter(p=>p.kind==='port')).length,48);
  const lamps=new Set<string>();
  for(const r of maps){
    for(const e of r.exits){
      const other=regions[e.to].exits.find(x=>x.to===r.id && x.id===e.id);
      assert.ok(other);
      assert.ok(r.places.some(p=>p.id==='航口/'+e.id));
      if(e.id==='引航水道') continue;
      lamps.add(e.id);
      const light=r.places.find(p=>p.id===e.id)!;
      for(const offset of [-e.halfWidth,0,e.halfWidth]){
        const water:Point=[e.point[0]-8*e.normal[0]-offset*e.normal[1],e.point[1]-8*e.normal[1]+offset*e.normal[0]];
        assert.equal(fogAt(r,water),e.id);
        assert.equal(landAt(r,water),null);
      }
      const safe:Point=[e.point[0]-60*e.normal[0],e.point[1]-60*e.normal[1]];
      assert.equal(fogAt(r,safe),null);
      assert.ok(distance(light.point,safe)>200,e.id+' must require leaving the through channel');
      const branch=r.routes.find(line=>line.at(-1)===light.point);
      assert.ok(branch,r.id+' '+e.id+' has a surveyable lamp branch');
      const trunk=r.routes.find(line=>line.at(-1)===e.point)!;
      for(let i=1;i<trunk.length;i++){
        const a=trunk[i-1],b=trunk[i],steps=Math.ceil(distance(a,b)/10);
        for(let j=0;j<=steps;j++)assert.ok(distance(light.point,[a[0]+(b[0]-a[0])*j/steps,a[1]+(b[1]-a[1])*j/steps])>180);
      }
      let detour=0;
      for(let i=1;i<branch.length;i++){
        const a=branch[i-1],b=branch[i];detour+=2*distance(a,b);
        for(let j=0;j<=10;j++){
          const p:Point=[a[0]+(b[0]-a[0])*j/10,a[1]+(b[1]-a[1])*j/10];
          assert.equal(fogAt(r,p),null);
          assert.equal(landAt(r,p),null);
        }
      }
      assert.ok(detour>=500&&detour<=515,e.id+' lamp bay round trip');
      assert.ok(distance(branch[0],branch[1])<=155);
      assert.ok(r.land.some(p=>coastDistance(r,branch[0],p.id)<155),e.id+' has a visible headland at the turn');
      for(const p of branch)for(const site of r.places.filter(p=>['port','island','fort','pirate','reef','shore'].includes(p.kind)))
        assert.ok(distance(p,site.point)>90,e.id+' clear of '+site.id);
    }
    for(const p of r.places.filter(p=>['island','pirate','fort','shore','port'].includes(p.kind))){
      assert.equal(landAt(r,p.point),null);
      assert.ok(r.land.find(l=>l.id===p.id)?.polygon.some(q=>distance(p.point,q)<45),p.id);
    }
  }
  assert.equal(lamps.size,40);
});

test('the ten outer seas have separate waters and working ports beyond the original inner bays',()=>{
  const groups=[
    ['北岸峡湾',['雪松海湾','霜桥水道','裂冰峡']],
    ['东部外海',['蓝瓷海','海燕水道','长雷洋','黑帆海峡']],
    ['南部群岛',['珊瑚泻湖','碎浪群礁','回风海']],
  ] as const;
  const inner=new Set([village,'潮门湾','北汊水道','浮标群岛','暮色浅滩']);
  for(const [group,seas] of groups)for(const id of seas){
    const r=regions[id];
    assert.equal(r?.group,group,id);
    assert.ok(r.exits.length>=2,id+' has a way through');
    assert.ok(r.exits.every(e=>!inner.has(e.to)),id);
    assert.ok(r.places.some(p=>p.kind==='port'&&r.routes.some(l=>distance(l.at(-1)!,p.point)<1)),id);
    assert.ok(r.places.some(p=>p.kind==='raft'),id);
  }
  assert.equal(new Set(Object.values(regions).map(r=>r.overview.join(','))).size,27);
  assert.deepEqual(portLocation('西湾邮埠').place.point,[150,500]);
  assert.deepEqual(portLocation('深水渡').place.point,[1700,1100]);
});

test('remote voyages keep their seaward approaches and charted distances at all four rigging tiers',()=>{
  const speeds=[cruisingSpeed({blueprints:[]}),cruisingSpeed({blueprints:['lightRigging']}),
    cruisingSpeed({blueprints:['lightRigging','oceanSails']}),cruisingSpeed({blueprints:['lightRigging','oceanSails','stormRig']})];
  for(const [outside,inside,gate,minimumApproach,chartedSeconds] of [
    ['深水渡','观星港','望星灯',7550,[306,255,219,204]],
    ['避礁埠','东望埠','归帆灯',8120,[324,270,231,216]],
    ['外环埠','长帆渡','月轮灯',8680,[342,285,244,228]],
  ] as const){
    const out=portLocation(outside),dest=portLocation(inside),r=regions[out.region],rr=regions[dest.region];
    const e=r.exits.find(e=>e.id===gate)!,back=rr.exits.find(e=>e.id===gate)!;
    // Any shortcut still has to cover this displacement perpendicular to the gate.
    function checkRange(origin:Point,allowance:number,id:string){
      const gap=(e.point[0]-origin[0])*e.normal[0]+(e.point[1]-origin[1])*e.normal[1];
      assert.ok(gap-allowance>=minimumApproach,id+' → '+gate);
    }
    for(const entry of r.exits.filter(other=>other!==e))checkRange(entry.point,entry.halfWidth+8,entry.id);
    for(const port of r.places.filter(p=>p.kind==='port'))checkRange(port.point,0,port.id);
    for(const island of r.places.filter(p=>p.kind==='island')){
      // Resupply is possible at the quay or anywhere the ship touches the island.
      const shore=r.land.find(land=>land.id===island.id)!;
      const radius=Math.max(45,...shore.polygon.map(p=>distance(island.point,p)+2));
      checkRange(island.point,radius,island.id);
    }
    for(const [map,port,exit,farPort,entry] of [
      [r,out.place.point,e,dest.place.point,back],[rr,dest.place.point,back,out.place.point,e],
    ] as const){
      const branch=lampBranch(map,gate)!;
      const detour=branch.slice(1).reduce((sum,p,i)=>sum+2*distance(branch[i],p),0);
      const length=distance(port,branch[0])+detour+distance(branch[0],exit.point)+distance(entry.point,farPort);
      assert.deepEqual(speeds.map(speed=>Math.round(length/speed)),chartedSeconds,gate);
    }
    for(const [map,a,b] of [[r,out.place.point,e.point],[rr,back.point,dest.place.point]] as const){
      for(let i=0;i<=100;i++){
        const p:Point=[a[0]+(b[0]-a[0])*i/100,a[1]+(b[1]-a[1])*i/100];
        assert.ok(routeDistance(map,p)<180);
        assert.equal(landAt(map,p),null);
      }
    }
  }
});

test('survey allows visited landmarks and measured water, cruise needs the sailed seam and charted connecting water',()=>{
  const progress={visited:[village,'潮门湾'],charts:{},markers:[],crossings:[],destination:null} as unknown as Progress;
  const v=regions[village],r=regions['潮门湾'],exit=v.exits[0],entry=r.exits.find(e=>e.to===village)!;
  observe(progress,village,exit.point);
  observe(progress,r.id,entry.point);
  assert.equal(addMarker(progress,r.id,[1750,1050]),null);
  const marker=addMarker(progress,r.id,entry.point)!;
  assert.ok(marker);
  assert.ok(isMapped(progress,r.id,entry.point));
  assert.equal(knownRoute(progress,village,exit.point,marker),null);
  progress.crossings.push(exit.id);
  assert.ok(knownRoute(progress,village,exit.point,marker)?.some(s=>s.region===r.id));
  const far=portLocation('潮门港').place.point;
  observe(progress,r.id,far,60);
  const next=addMarker(progress,r.id,far)!;
  assert.equal(knownRoute(progress,village,exit.point,next),null);
  for(let i=0;i<=10;i++)observe(progress,r.id,[entry.point[0]+(far[0]-entry.point[0])*i/10,far[1]]);
  assert.ok(knownRoute(progress,village,exit.point,next));
  setDestination(progress,next.id);
  removeMarker(progress,next.id);
  assert.equal(progress.destination,null);
});

test('charted routes stay in navigable water and the tutorial and market distances fit their nominal times',()=>{
  for(const r of Object.values(regions))for(const line of r.routes)for(let i=1;i<line.length;i++){
    const a=line[i-1],b=line[i],length=distance(a,b);
    for(let t=0;t<=length;t+=4){
      const p:Point=[a[0]+(b[0]-a[0])*t/length,a[1]+(b[1]-a[1])*t/length];
      assert.equal(landAt(r,p),null,r.id+' '+line);
    }
  }
  function passage(a:string,b:string){
    const first=portLocation(a),last=portLocation(b),r=regions[first.region],other=regions[last.region];
    if(r===other)return distance(first.place.point,last.place.point);
    return distance(first.place.point,r.exits.find(e=>e.to===other.id)!.point)+distance(other.exits.find(e=>e.to===r.id)!.point,last.place.point);
  }
  const tut=passage('西湾邮埠','引航港')/baseSpeed;
  assert.equal(tut,90);
  assert.ok(passage('引航港','潮门港')/baseSpeed<30);
  const hub=portLocation('潮门港'),market=regions[hub.region].places.find(p=>p.id==='青帆集')!;
  assert.equal(Math.round(2*distance(market.point,hub.place.point)/baseSpeed),107);
});

test('a charted approach can join the middle of a sea lane at exactly 180 units',()=>{
  const progress={visited:[village],charts:{},crossings:[],markers:[]} as unknown as Progress;
  const r=regions[village],lane:Point=[650,500],edge:Point=[650,320];
  observe(progress,village,lane,240);
  const marker=addMarker(progress,village,lane)!;
  assert.equal(routeDistance(r,edge),180);
  assert.ok(knownRoute(progress,village,edge,marker));
  assert.equal(knownRoute(progress,village,[650,319.9],marker),null);
});

test('all formal harbors and reciprocal gates connect to the fully surveyed route network',()=>{
  const maps=Object.values(regions);
  const {progress}=newWorld('normal');
  progress.ports=maps.flatMap(r=>r.places.filter(p=>p.kind==='port').map(p=>p.id));
  progress.visited=maps.map(r=>r.id);
  progress.crossings=[...new Set(maps.flatMap(r=>r.exits.map(e=>e.id)))];
  progress.charts={};
  for(const r of maps)for(const line of r.routes)for(let i=1;i<line.length;i++){
    const a=line[i-1],b=line[i],steps=Math.ceil(distance(a,b)/100);
    for(let j=0;j<=steps;j++)observe(progress,r.id,[a[0]+(b[0]-a[0])*j/steps,a[1]+(b[1]-a[1])*j/steps]);
  }
  const start=portLocation('西湾邮埠');
  for(const r of maps)for(const place of r.places.filter(p=>p.kind==='port'||p.kind==='exit'||p.kind==='island')){
    const marker=addMarker(progress,r.id,place.point)!;
    assert.ok(marker,place.id);
    assert.ok(knownRoute(progress,start.region,start.place.point,marker),place.id);
    assert.ok(knownRoute(progress,r.id,place.point,{...marker,region:start.region,point:start.place.point}),place.id+'（返航）');
  }
});

test('regional coastlines include navigable channels on either side of natural land',async()=>{
  const {coastDistance}=await import('../src/world/atlas.ts');
  for(const r of Object.values(regions)){
    const natural=r.land.filter(l=>l.id.includes('/岸/'));
    assert.ok(natural.length>=3,r.id);
    assert.ok(natural.some(l=>l.polygon.length>10),r.id);
    for(const land of natural){
      for(const point of land.polygon){
        assert.ok(point[0]>=0&&point[0]<=r.width&&point[1]>=0&&point[1]<=r.height);
        assert.equal(coastDistance(r,point,land.id),0);
      }
    }
  }
  for(const id of Object.keys(regions)){
    const r=regions[id];
    assert.ok(r.routes.some(line=>line.length>=5),id);
  }
});
