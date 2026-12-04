import assert from 'node:assert/strict';
import test from 'node:test';
import { regions, startPort, village } from '../src/world/atlas.ts';
import { discardChartFragments, useChartFragment } from '../src/world/chart-fragments.ts';
import { goAshore, newWorld } from '../src/world/harbor.ts';
import { chartShowsPlace } from '../src/world/survey.ts';

function stocked(count:number){
  const w=newWorld('normal');
  w.progress.shop={chartBought:count,chartSpent:0,pages:[]};
  return w;
}
const unexpectedDraw=()=>assert.fail('a blocked use must not draw a chart area');

test('a fragment reveals the chosen tile once and spends a second copy even when the same tile adds zero cells',()=>{
  const w=stocked(2),{progress:p}=w;
  const chart=p.charts[village]={cells:{'32,8':1,'38,14':1,'40,15':1},places:[]};
  const drawE2=()=>.51;
  assert.ok(useChartFragment(w,drawE2));
  assert.match(w.ship.message,/西湾新手村.*E2.*新增 62 格.*剩余 1 片/);
  assert.equal(Object.keys(chart.cells).length,65);
  assert.ok(p.charts[village].cells['39,15']);
  assert.equal(p.charts[village].cells['31,8'],undefined);
  assert.equal(p.charts[village].cells['40,8'],undefined);
  assert.equal(p.shop.chartSpent,1);
  const mapped=structuredClone(chart);
  let draws=0;
  assert.ok(useChartFragment(w,()=>{assert.equal(++draws,1,'draw the tile once, including duplicates');return drawE2();}));
  assert.match(w.ship.message,/西湾新手村.*E2.*新增 0 格.*剩余 0 片/);
  assert.equal(p.shop.chartSpent,2);
  assert.deepEqual(chart,mapped);
  assert.equal(useChartFragment(w,unexpectedDraw),false);
  assert.equal(p.shop.chartSpent,2);
});

test('all local tiles have an equal draw interval, including clipped edge tiles and a fully completed sea',()=>{
  const w=stocked(25);
  w.progress.charts[village]={cells:{},places:[]};
  const chart=w.progress.charts[village];
  for(const [row,line] of ['ABCDEFGH','ABCDEFGH','ABCDEFGH'].entries()){
    for(const [column,letter] of [...line].entries()){
      const index=row*8+column,nearEdge=index%2?.999:.001;
      assert.ok(useChartFragment(w,()=>(index+nearEdge)/24));
      assert.match(w.ship.message,new RegExp(letter+(row+1)+'\\b'));
    }
  }
  assert.match(w.ship.message,/H3.*新增 35 格/);
  assert.equal(Object.keys(chart.cells).length,63*21);
  assert.ok(chart.cells['62,20']);
  assert.equal(chart.cells['63,20'],undefined);
  assert.equal(chart.cells['62,21'],undefined);
  assert.ok(useChartFragment(w,()=>0));
  assert.match(w.ship.message,/A1.*新增 0 格/);
  assert.equal(w.progress.shop.chartSpent,25);
  assert.deepEqual(Object.keys(w.progress.charts),[village]);
});

test('use checks the actual port or friendly island on shore and the current sea’s claimed chart',()=>{
  const w=stocked(3),{ship:s,progress:p}=w;
  p.visited.push('潮门湾');
  p.quests['main-inner']='claimed';
  Object.assign(s,{region:'潮门湾',berth:'风口渡',point:[950,450]});
  const before=structuredClone(p.charts);
  assert.equal(useChartFragment(w,unexpectedDraw),false);
  assert.match(s.message,/潮门湾.*小地图/);
  p.quests['main-first']='claimed';
  s.phase='sailing';
  assert.equal(useChartFragment(w,unexpectedDraw),false);
  assert.match(s.message,/港.*友岛/);
  Object.assign(s,{phase:'moored',berth:'青帆集',point:[440,2600]});
  assert.equal(useChartFragment(w,unexpectedDraw),false);
  assert.equal(p.shop.chartSpent,0);
  assert.deepEqual(p.charts,before);
  assert.ok(goAshore(w));
  p.quests['main-first']='active';
  assert.equal(useChartFragment(w,unexpectedDraw),false);
  assert.equal(p.shop.chartSpent,0);
  p.quests['main-first']='claimed';
  assert.ok(useChartFragment(w,()=>0));
  assert.match(s.message,/潮门湾.*A1/);
  assert.deepEqual(p.charts[village],before[village]);
  s.berth='潮门湾石滩';
  assert.equal(useChartFragment(w,unexpectedDraw),false);
  Object.assign(s,{phase:'port',berth:'风口渡',point:[950,450]});
  assert.ok(useChartFragment(w,()=>.5));
  assert.equal(p.shop.chartSpent,2);
});

test('charted landmarks follow visibility rules without docking, lighting, rescuing or discovering special seamarks',()=>{
  const w=stocked(4),{progress:p}=w,r=regions[village];
  const place=(id:string)=>r.places.find(site=>site.id===id)!;
  assert.ok(useChartFragment(w,()=>11.5/24)); // D2 contains the first lamp and a raft.
  assert.ok(chartShowsPlace(p,village,place('湾口灯')));
  assert.ok(chartShowsPlace(p,village,place('西湾救生圈2')));
  assert.ok(useChartFragment(w,()=>12.5/24)); // E2 includes the submerged reefs.
  assert.equal(chartShowsPlace(p,village,place('西湾南礁')),false);
  assert.ok(!p.charts[village].places.includes('西湾南礁'));
  assert.ok(useChartFragment(w,()=>15.5/24)); // H2 includes the bay's other port and the edge exit.
  assert.ok(chartShowsPlace(p,village,place('引航港')));
  assert.ok(chartShowsPlace(p,village,place('航口/引航水道')));
  assert.deepEqual(p.ports,[startPort]);
  assert.deepEqual(p.visited,[village]);
  assert.deepEqual(p.lights,{});
  assert.deepEqual(p.rescued,[]);
  assert.deepEqual(p.crossings,[]);
  assert.equal(w.ship.aboard,0);
  assert.equal(w.ship.berth,startPort);
  const tide=regions['潮门湾'],gate=tide.tideGate!;
  p.visited.push(tide.id);
  p.quests['main-first']='claimed';
  p.lights['北风灯']='lit';
  Object.assign(w.ship,{region:tide.id,berth:'潮门港',point:[440,1000]});
  assert.ok(useChartFragment(w,()=>34.5/56)); // G5 covers the white gate at the eastern boundary.
  assert.ok(p.charts[tide.id].cells['49,38']);
  assert.equal(chartShowsPlace(p,tide.id,gate.mark),false);
});

test('discard removes only the chosen spare fragment count without drawing any chart area',()=>{
  const w=stocked(3),before=structuredClone(w.progress.charts);
  for(const count of [0,-1,1.5,4,Infinity]){
    assert.equal(discardChartFragments(w,count),false);
    assert.equal(w.progress.shop.chartSpent,0);
  }
  w.ship.phase='sailing';
  assert.ok(discardChartFragments(w,2));
  assert.match(w.ship.message,/抛弃.*海图碎片.*2/);
  assert.equal(w.progress.shop.chartSpent,2);
  assert.equal(discardChartFragments(w,2),false);
  assert.ok(discardChartFragments(w,1));
  assert.equal(w.progress.shop.chartSpent,3);
  assert.deepEqual(w.progress.charts,before);
});
