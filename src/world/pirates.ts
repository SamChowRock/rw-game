import { damageHull } from './hull-damage.ts';
import { chaseDuration, enemyTick, moveEnemy } from '../game/enemies.ts';
import { resolveFishingGear } from '../game/fishing.ts';
import { bearing, distance, openWater } from './atlas.ts';
import { pirateCollisionDamage } from './hazardous-seas.ts';
import type { PirateContact, Place, Point, Region, Ship } from './types.ts';

export const pirateRange=450;
const homeLimit=725, escapeGap=550, patrolApproach=90, chaseSpeed=23.4;

export function hostileShore(s:Ship,place:Place) {
  if(place.kind!=='pirate')return place.kind==='fort';
  const hits=s.voyage.enemies[place.id]?.hits;
  return !hits || hits.some(n=>n<(place.tier??1));
}

function patrolOrigins(r:Region,ship:Point,home:Point):Point[] {
  const range=Math.min(patrolApproach,Math.max(45,distance(ship,home)));
  function approach(angle:number,turns:number[]) {
    for(const turn of turns){
      const heading=angle+turn*Math.PI/4;
      for(const radius of [range,range*.75]){
        const point:Point=[ship[0]+radius*Math.cos(heading),ship[1]+radius*Math.sin(heading)];
        if(openWater(r,ship,point))return point;
      }
    }
  }
  const lead=approach(bearing(ship,home),[0,1,-1,2,-2,3,-3,4]);
  if(!lead)return [];
  const flank=approach(bearing(ship,lead)+Math.PI,[0,1,-1,2,-2]);
  return flank?[lead,flank]:[lead];
}

function movePirate(c:PirateContact|null,r:Region,home:Point,ship:Point,now:number) {
  if(!c || c.snaredUntil>now || c.since===now)return {next:c,hit:false};
  if(c.phase==='return'){
    const position=moveEnemy(c.position,home,66);
    const docked=position===home || !openWater(r,c.position,position);
    return {next:docked?null:{...c,position,target:home},hit:false};
  }
  const position=moveEnemy(c.position,ship,chaseSpeed);
  const retreat=now-c.since>=chaseDuration || distance(ship,home)>homeLimit ||
    distance(ship,c.position)>escapeGap || !openWater(r,c.position,position);
  const hit=!retreat && distance(position,ship)<15;
  const next:PirateContact={...c,position:retreat?c.position:position,
    target:retreat||hit?home:ship,phase:retreat||hit?'return':'chase'};
  return {next,hit};
}

export function pirateCombat(s:Ship,r:Region,place:Place,now:number) {
  const tier=place.tier??1,home=place.point;
  let record=s.voyage.enemies[place.id];
  if(!record?.confronted && distance(s.point,home)<=pirateRange){
    const origins=patrolOrigins(r,s.point,home);
    if(origins.length){
      record??=s.voyage.enemies[place.id]={confronted:false,hits:origins.map(()=>0)};
      record.confronted=true;
      s.pirates=origins.flatMap((position,patrolIndex)=>record.hits[patrolIndex]<tier?
        [{phase:'chase',position,target:s.point,since:now,patrolIndex,snaredUntil:0}]:[]);
    }
  }
  if(!s.pirates.length && !s.net && !s.shots.length)return;

  const targets=(record?.hits??[]).map((hits,index)=>{
    const current=s.pirates.find(p=>p.patrolIndex===index)??null;
    const {next,hit}=movePirate(current,r,home,s.point,now);
    const before=current?.position??home;
    return {current,next,hit,before,after:next?.position??before,atSea:!!current,hits,snaredUntil:current?.snaredUntil??0};
  });
  if(s.net || s.shots.length)Object.assign(s,resolveFishingGear(s,targets,tier,now,now-enemyTick));

  let collisions=0,sunk=false;
  s.pirates=[];
  for(const [index,target] of targets.entries()){
    const {current,next,hit,hits,snaredUntil}=target;
    if(hits!==record.hits[index]){
      record.hits[index]=hits;
      if(hits>=tier)sunk=true;
    }
    if(hits>=tier || !current)continue;
    if(snaredUntil>current.snaredUntil){
      s.pirates.push({...current,snaredUntil});
    }else if(next){
      s.pirates.push(next);
      if(hit)collisions++;
      else if(current.phase==='chase' && next.phase==='return')s.voyage.escaped=true;
    }
  }
  if(collisions){
    const damage=damageHull(s,collisions*pirateCollisionDamage(r.id,s.difficulty));
    s.message='海盗撞中船舷，船体损失 '+damage+' 点。';
  }else if(sunk)s.message=hostileShore(s,place)?'已击沉一艘海盗船。':'海盗船已全部击沉，泊地恢复中立。';
  s.enemyId=s.pirates.length?place.id:null;
}
