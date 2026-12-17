import assert from 'node:assert/strict';
import test from 'node:test';
import {distance, fogAt, landAt, openWater, portLocation, reefAt, regions, routeDistance} from '../src/world/atlas.ts';
import {arrive, board, castOff, depart, goAshore, handoverAtIsland, lose, newWorld, recover} from '../src/world/harbor.ts';
import {acceptInlet, cancelInlet, inletReports, inletReady, inletSignal} from '../src/world/inlet-rescue.ts';
import {flash, moor, rescue, steer, step} from '../src/world/sailing.ts';
import {loadCheckpoint, loadWorld, saveCheckpoint, saveWorld} from '../src/world/storage.ts';
import type {Point, World} from '../src/world/types.ts';

function port(name='南帆港'){
  const w=newWorld('normal'),{region,place}=portLocation(name);
  w.progress.tutorial=true;
  w.progress.quests['main-first']='claimed';
  w.ship.credited.push('quest/main-first');
  w.progress.visited.push(region);
  w.progress.ports.push(name);
  Object.assign(w.ship,{region,point:[...place.point],berth:name,lastPort:name,seed:2});
  return w;
}
function sail(w:World){
  assert.ok(acceptInlet(w));
  assert.ok(depart(w));
  const s=w.ship;
  s.anchorUntil=180000;
  s.voyage.passage={random:2,remaining:8000,bag:[],recent:[],active:[]};
}
function storage():Storage{
  const d=new Map<string,string>();
  return {get length(){return d.size;},key:i=>[...d.keys()][i]??null,clear:()=>d.clear(),
    getItem:k=>d.get(k)??null,setItem:(k,v)=>{d.set(k,v);},removeItem:k=>{d.delete(k);}};
}
function moveTo(w:World,id:string){
  const s=w.ship;
  s.point=[...regions[s.region].places.find(p=>p.id===id)!.point];
  s.latch=null;
}

const approaches:Record<string,Point[]>={
  潮门湾:[[1680,1630],[1500,1570],[1300,1600],[1300,1710],[1200,1780],[1190,1840],[1230,1895],[1300,1935]],
  松门峡:[[1250,1420],[1140,1340],[1040,1150],[980,1040],[660,1030],[533,1060],[474,1150],[445,1270],[470,1370],[550,1410],[685,1390]],
  蓝瓷海:[[1300,1470],[1440,1420],[1490,1530],[1450,1660],[1415,1810],[1510,1880],[1630,1850],[1700,1750],[1850,1705]],
  珍珠浅湾:[[1180,680],[1130,800],[1040,1040],[900,1130],[730,1140],[655,1080],[675,980],[685,875],[666,770],[600,665]],
};
const east:Point[]=[[1370,1870],[1410,1780],[1370,1710],[1300,1600],[1500,1570],[1680,1630]];

test('四个岛后搜救点都藏在航线外且隔岸不可直达，线索和绕行路线可实航',()=>{
  assert.equal(new Set(inletReports.map(site=>regions[site.region].group)).size,4);
  for(const site of inletReports){
    const r=regions[site.region],home=portLocation(site.port).place.point;
    const route=approaches[r.id];
    assert.deepEqual(route.at(-1),site.target);
    assert.ok(routeDistance(r,site.target)>180);
    assert.equal(openWater(r,site.marks[0].point,site.target),false,site.title);
    for(const point of [site.target,...site.marks.map(m=>m.point)]){
      assert.equal(landAt(r,point),null);assert.equal(reefAt(r,point),undefined);assert.equal(fogAt(r,point),null);
      assert.ok(route.some(p=>distance(p,point)<45));
    }
    const path=[home,...route,...(r.id==='潮门湾'?east:route.slice(0,-1).reverse()),home];
    for(let i=1;i<path.length;i++)assert.ok(openWater(r,path[i-1],path[i]),r.id+' '+path[i]);
  }
});

const weather:Record<string,number>={潮门湾:1,松门峡:4,蓝瓷海:3,珍珠浅湾:2};
for(const site of inletReports)test(site.port+'绕岛读线索、接人、返港交接，救援奖励本局只付一次',()=>{
  const w=port(site.port),s=w.ship,route=approaches[site.region];
  s.seed=weather[site.region];
  assert.ok(acceptInlet(w));
  assert.ok(depart(w));
  function pass(points:Point[]){
    for(const p of points){
      for(let i=0;i<250&&s.phase==='sailing'&&distance(s.point,p)>16;i++){
        steer(w,Math.atan2(p[1]-s.point[1],p[0]-s.point[0]));
        step(w,100);
        if(inletReady(w)){
          assert.equal(s.inlet?.trail,site.marks.length);
          assert.ok(rescue(w));break;
        }
      }
      assert.ok(s.phase==='port'||distance(s.point,p)<=45,p+' 船位 '+s.point+' '+s.message);
    }
  }
  pass(route);
  assert.equal(s.inlet?.aboard,true);
  assert.equal(s.aboard,1);
  assert.equal(s.voyage.log?.rescued,1);
  assert.equal(s.coins,0);
  assert.equal(cancelInlet(w),false);
  // The island at 南帆港 has a second navigable exit to the east.
  const exit=site.region==='潮门湾'?east:route.slice(0,-1).reverse();
  pass([...exit,portLocation(site.port).place.point]);
  assert.equal(s.phase,'port');
  assert.equal(s.voyage.groundings,0);
  assert.equal(s.coins,site.bonus+1);
  assert.equal(s.voyage.delivered,1);
  assert.deepEqual(w.progress.inletRescues,[site.region]);
  assert.equal(acceptInlet(w),false);
});

test('岛岸遮挡遇险灯，未接报、满舱、超距都不能接人，船灯能找到夜里的船',()=>{
  const w=port(),s=w.ship;
  depart(w);s.point=[1300,1935];
  assert.equal(rescue(w),false);
  assert.ok(acceptInlet(w));s.point=[1300,1781];step(w,1);
  assert.notEqual(inletSignal(w)?.kind,'survivor');
  s.point=[1300,1935];s.aboard=2;
  assert.equal(rescue(w),false);
  assert.equal(s.aboard,2);
  s.aboard=0;w.progress.sunMs=310000;
  s.point=[1390,1855];s.heading=0;
  assert.notEqual(inletSignal(w)?.kind,'survivor');
  s.heading=Math.atan2(80,-90);
  assert.equal(inletSignal(w)?.kind,'survivor');
  assert.equal(rescue(w),false);
  s.point=[1330,1935];
  assert.ok(rescue(w));assert.equal(rescue(w),false);
  assert.equal(s.aboard,1);
});

test('途经采珠港浮标可以当场接报，找齐线索后按反向标序出湾，标序不覆盖个人目的地',()=>{
  const w=port('采珠港'),s=w.ship;
  depart(w);
  w.progress.destination='private-note';
  s.point=[1040,1040];
  assert.ok(acceptInlet(w));
  assert.equal(inletSignal(w)?.label,'线索浮标 2');
  assert.equal(acceptInlet(w),false);
  s.point=[730,1140];step(w,1);
  assert.equal(inletSignal(w)?.label,'线索浮标 3');
  s.point=[685,875];step(w,1);
  assert.equal(inletSignal(w),undefined);
  s.point=[600,665];assert.ok(rescue(w));
  for(const [x,y,n] of [[685,875,3],[730,1140,2],[1040,1040,1]]){
    assert.equal(inletSignal(w)?.label,'回程浮标 '+n);
    s.point=[x,y];step(w,1);
  }
  assert.equal(inletSignal(w),undefined);
  assert.equal(w.progress.destination,'private-note');
});

test('撤销后立即可重新接报，迷航丢失本次获救乘客，重试后可在亮灯处交接',()=>{
  const w=port(),s=w.ship;
  assert.ok(acceptInlet(w));assert.ok(cancelInlet(w));
  sail(w);s.point=[1300,1935];assert.ok(rescue(w));
  lose(w,'测试');recover(w);assert.equal(s.aboard,0);assert.equal(s.coins,0);
  if(!s.inlet)assert.ok(acceptInlet(w));
  assert.ok(depart(w));s.point=[1300,1935];assert.ok(rescue(w));
  w.progress.lights['北风灯']='lit';moveTo(w,'北风灯');
  assert.ok(flash(w));assert.equal(s.coins,4);assert.equal(s.aboard,0);
  assert.equal(flash(w),false);assert.equal(s.coins,4);
});

test('友岛存档保留乘客和线索，恢复交接前的旧记录不能二次领奖或重复交接',()=>{
  const w=port(),s=w.ship,store=storage();
  assert.ok(acceptInlet(w));assert.ok(saveWorld(store,w));
  const next=loadWorld(store);
  assert.deepEqual(next.ship.inlet,s.inlet);
  depart(next);next.ship.point=[1300,1935];assert.ok(rescue(next));
  moveTo(next,'青帆集');assert.ok(moor(next));assert.ok(goAshore(next));
  assert.ok(saveWorld(store,next));assert.ok(saveCheckpoint(store,next));
  const again=loadWorld(store);
  assert.equal(again.ship.inlet?.aboard,true);
  assert.ok(handoverAtIsland(again));assert.equal(again.ship.coins,4);assert.ok(saveWorld(store,again));
  const old=loadCheckpoint(store,again)!;
  assert.equal(old.ship.inlet,undefined);assert.equal(old.ship.coins,4);
  assert.equal(old.ship.aboard,0);assert.equal(handoverAtIsland(old),false);
  assert.ok(board(old));assert.ok(castOff(old));moveTo(old,'南帆港');assert.ok(arrive(old,'南帆港'));
  assert.equal(acceptInlet(old),false);assert.equal(old.ship.coins,4);
});

test('无搜救记录的旧档保持原样，篡改的救援编号、航标序号和乘客标记不得发奖',()=>{
  const store=storage(),w=port();
  assert.equal(acceptInlet(newWorld('normal')),false);
  assert.ok(saveWorld(store,w));assert.equal(loadWorld(store).ship.inlet,undefined);
  w.ship.inlet={id:'南山礁',trail:99,aboard:true};
  w.progress.inletRescues=['蓝瓷海','蓝瓷海','x'];
  assert.ok(saveWorld(store,w));
  const restored=loadWorld(store);
  assert.equal(restored.ship.inlet,undefined);
  assert.deepEqual(restored.progress.inletRescues,['蓝瓷海']);
  assert.equal(restored.ship.coins,0);
});
