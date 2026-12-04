import { forks } from './forks.ts';
import { tracks } from './exploration.ts';
import { channel } from './channels.ts';
import { worldSize, islandCoasts, type Point } from './waters.ts';

export type Site={kind:'pirate'|'fort'; at:number; lane:number; home:Point; radius:number; shoreId?:string};
export type Contact={phase:'chase'|'return'|'warning'|'impact'; position:Point; target:Point; since:number};
export const enemyTick=100, chaseRange=145, chaseDuration=4200, fuse=1200;
const distance=(a:Point,b:Point)=>Math.hypot(b[0]-a[0],b[1]-a[1]);

// Find a berth or battery on the actual island rim within reach of an outer lane.
function placeSite(map:number):Site|null {
  if (map%3===0) return null;
  const coasts=islandCoasts(map),track=tracks[map-1];
  const preferred=.22+.53*((map*37%101)/100);
  let best=Infinity,site:Site|null=null;
  for (let i=18;i<=84;i+=2) {
    const at=i/100;
    if (channel(map,at).lanes.length<3) continue;
    const center=track.position(at);
    for (const lane of [-1,1]) {
      const edge=track.lanePosition(at,lane);
      if (distance(center,edge)<58) continue;
      for (const [shore,poly] of coasts.entries()) {
        if(poly.some(([x,y])=>x<0 || x>worldSize.width || y<0 || y>worldSize.height))continue;
        let a=poly.at(-1)!;
        for (const b of poly) {
          const dx=b[0]-a[0],dy=b[1]-a[1],len=dx*dx+dy*dy;
          const t=len ? Math.max(0,Math.min(1,((edge[0]-a[0])*dx+(edge[1]-a[1])*dy)/len)) : 0;
          const rim:Point=[a[0]+t*dx,a[1]+t*dy];
          a=b;
          const gap=distance(rim,edge);
          if (gap<4 || gap>68) continue;
          const cost=Math.abs(at-preferred)*150+Math.abs(gap-28)*.4;
          if (cost>=best) continue;
          const kind=(map+Math.floor((map-1)/10))%2 ? 'pirate' : 'fort';
          const inset=kind==='pirate' ? 10 : -3;
          const home:Point=[rim[0]+(edge[0]-rim[0])*inset/gap,rim[1]+(edge[1]-rim[1])*inset/gap];
          const radius=distance(home,edge)+26;
          if (distance(center,home)<radius+16) continue;
          best=cost; site={kind,at,lane,home,radius,shoreId:'shore-'+shore};
        }
      }
    }
  }
  if (site) return site;
  for(const fork of forks(map)) {
    const at=(fork.start+fork.end)/2;
    if(channel(map,at).width<.45)continue;
    const lane=fork.cut+.018, bank=track.lanePosition(at,fork.cut,0,1);
    const kind=(map+Math.floor((map-1)/10))%2 ? 'pirate' : 'fort';
    return {kind,at,lane,home:[bank[0],bank[1]+(kind==='pirate'?9:-3)],radius:80,shoreId:'bar-'+fork.seed};
  }
  return null;
}
const sites=new Map<number,Site|null>();
export function enemySite(map:number) {
  if (!sites.has(map)) sites.set(map,placeSite(map));
  return sites.get(map) ?? null;
}
export function moveEnemy(from:Point,to:Point,speed:number):Point {
  const gap=distance(from,to);
  if (gap<=speed*enemyTick/1000) return to;
  const t=speed*enemyTick/1000/gap;
  return [from[0]+(to[0]-from[0])*t,from[1]+(to[1]-from[1])*t];
}
export type EnemyState={contact:Contact|null; confronted:boolean; enemyDamage:number};
export function enemyUpdate(state:EnemyState,site:Site,now:number,ship:Point,projected:Point):EnemyState {
  const c=state.contact;
  if (!c) {
    if (state.confronted || distance(ship,site.home)>site.radius) return state;
    return {...state,confronted:true,contact:{phase:site.kind==='pirate'?'chase':'warning',position:site.home,target:projected,since:now}};
  }
  if (c.phase==='warning') {
    if (now-c.since<fuse) return state;
    return {...state,enemyDamage:state.enemyDamage+(distance(ship,c.target)<=23?2:0),
      contact:{...c,phase:'impact',since:now}};
  }
  if (c.phase==='impact') return now-c.since>=450 ? {...state,contact:null} : state;
  if (c.phase==='return') {
    const position=moveEnemy(c.position,site.home,66);
    return {...state,contact:position===site.home ? null : {...c,position}};
  }
  const disengage=now-c.since>=chaseDuration || distance(ship,site.home)>chaseRange || distance(ship,c.position)>110;
  const position=disengage ? c.position : moveEnemy(c.position,ship,62);
  const hit=!disengage && distance(position,ship)<15;
  return {...state,enemyDamage:state.enemyDamage+Number(hit),contact:{...c,position,target:ship,
    phase:disengage || hit ? 'return':'chase'}};
}
