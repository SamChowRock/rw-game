import { cannonHit, damageHull } from './hull-damage.ts';
import { enemyTick, moveEnemy } from '../game/enemies.ts';
import { resolveFishingGear } from '../game/fishing.ts';
import { bearing, distance, openWater, regions } from './atlas.ts';
import { clearPassage, patrolWaypoint } from './pirate-navigation.ts';
import { pirateCollisionDamage } from './hazardous-seas.ts';
import type { PirateContact, Place, Point, Progress, Region, Ship, World } from './types.ts';

export const pirateRange=450;
export const pirateReturnRange=725;
export const pirateFire={range:160,firstMs:800,staggerMs:3500,reloadMs:16000,flightMs:2600,radius:6,splashMs:500,damage:1};
const patrolApproach=90, chaseSpeed=23.4, recoilMs=1200;

export const pirateMaxHp=(place:Place)=>(place.tier??1)+1;
export function pirateHp(s:Ship,place:Place,index:number) {
  return Math.max(0,pirateMaxHp(place)-(s.voyage.enemies[place.id]?.hits[index]??0));
}

const harbors=new Map<string,Place[]>();
const lampsByHarbor=new Map<string,string[]>();
const shoresByLamp=new Map<string,{sea:string;outpost:Place}[]>();
for(const r of Object.values(regions)){
  const bases=r.places.filter(p=>p.kind==='pirate');
  harbors.set(r.id,bases);
  const outpost=bases.find(p=>p.darkOnly);
  if(!outpost)continue;
  const lamps=r.places.filter(l=>l.kind==='beacon').map(l=>l.id);
  lampsByHarbor.set(outpost.id,lamps);
  for(const id of lamps){
    const shores=shoresByLamp.get(id)??[];
    shores.push({sea:r.id,outpost});
    shoresByLamp.set(id,shores);
  }
}

export function patrolDispersed(progress:Progress,place:Place) {
  return !!lampsByHarbor.get(place.id)?.some(id=>progress.lights[id]);
}

export function outpostsClearedBy(progress:Progress,lamp:string){
  return (shoresByLamp.get(lamp)??[]).filter(({outpost})=>!patrolDispersed(progress,outpost)).map(({sea})=>sea);
}

export function hostileShore(w:World,place:Place) {
  if(place.kind!=='pirate')return place.kind==='fort';
  if(patrolDispersed(w.progress,place))return false;
  const hits=w.ship.voyage.enemies[place.id]?.hits;
  return !hits || hits.some(n=>n<pirateMaxHp(place));
}

function patrolOrigins(r:Region,ship:Point,home:Point):Point[] {
  const range=Math.min(patrolApproach,Math.max(45,distance(ship,home)));
  function approach(angle:number,turns:number[]) {
    for(const turn of turns){
      const heading=angle+turn*Math.PI/4;
      for(const radius of [range,range*.75]){
        const point:Point=[ship[0]+radius*Math.cos(heading),ship[1]+radius*Math.sin(heading)];
        if(openWater(r,ship,point)&&clearPassage(r,ship,point))return point;
      }
    }
  }
  const lead=approach(bearing(ship,home),[0,1,-1,2,-2,3,-3,4]);
  if(!lead)return [];
  const flank=approach(bearing(ship,lead)+Math.PI,[0,1,-1,2,-2]);
  return flank?[lead,flank]:[lead];
}

// A surviving hull backs off briefly to separate the ships, still in pursuit.
function recoil(r:Region,position:Point,ship:Point) {
  const away=bearing(ship,position);
  for(const turn of [0,1,-1,2,-2]){
    const angle=away+turn*Math.PI/4;
    const next:Point=[position[0]+3.6*Math.cos(angle),position[1]+3.6*Math.sin(angle)];
    if(openWater(r,position,next)&&clearPassage(r,position,next))return next;
  }
  return position;
}

function advance(c:PirateContact,r:Region,home:Point,ship:Point,now:number):PirateContact {
  const returning=c.phase==='return'||distance(ship,home)>pirateReturnRange;
  const goal=returning?home:ship;
  const gap=distance(c.position,ship);
  const next:PirateContact={...c,phase:returning?'return':'chase',target:goal};
  if(c.snaredUntil>now||c.since===now)return next;
  if(!returning&&c.lastRamAt!==undefined&&now-c.lastRamAt<=recoilMs){
    next.position=recoil(r,c.position,ship);
  }else if(!returning&&gap<78&&clearPassage(r,c.position,ship)){
    // Circle at about 54 units in open water. Keep the same turn direction
    // for both boats so they retain their initial separation.
    const turn=Math.acos(Math.max(-.6,(gap-54)/24));
    for(const side of [1,-1]){
      const angle=bearing(c.position,ship)+side*turn;
      const target:Point=[c.position[0]+5*Math.cos(angle),c.position[1]+5*Math.sin(angle)];
      if(openWater(r,c.position,target)&&clearPassage(r,c.position,target)){
        next.target=target;
        next.position=moveEnemy(c.position,target,chaseSpeed);
        break;
      }
    }
  }else{
    next.target=patrolWaypoint(r,c.position,goal);
    next.position=moveEnemy(c.position,next.target,returning?66:chaseSpeed);
  }
  return next;
}

function fire(s:Ship,c:PirateContact,now:number) {
  const ready=c.nextFireAt??c.since+pirateFire.firstMs+c.patrolIndex*pirateFire.staggerMs;
  if(now<ready)return;
  const shells=s.voyage.pirateShells??=[];
  // If both boats regain sight together, keep the two warnings distinct.
  if(shells.some(shot=>now-shot.at<pirateFire.staggerMs))return;
  shells.push({origin:[...c.position],target:[...s.point],at:now});
  c.nextFireAt=now+pirateFire.reloadMs;
}

function landShells(s:Ship,now:number) {
  const shells=s.voyage.pirateShells;
  if(!shells)return;
  const {flightMs,radius,damage,splashMs}=pirateFire;
  for(const shot of shells){
    const elapsed=now-shot.at-flightMs;
    if(elapsed>=0&&elapsed<enemyTick&&distance(s.point,shot.target)<=radius)cannonHit(s,damage,'海盗炮击');
  }
  while(shells.length&&now-shells[0].at>=flightMs+splashMs)shells.shift();
  if(!shells.length)delete s.voyage.pirateShells;
}

function dispatch(w:World,r:Region,place:Place,now:number) {
  const s=w.ship;
  if(s.voyage.enemies[place.id]?.confronted||distance(s.point,place.point)>pirateRange||!hostileShore(w,place))return;
  const origins=patrolOrigins(r,s.point,place.point);
  if(!origins.length)return;
  const maxHp=pirateMaxHp(place);
  s.voyage.enemies[place.id]={confronted:true,hits:origins.map(()=>0),maxHp};
  for(const [patrolIndex,position] of origins.entries()){
    s.pirates.push({homeId:place.id,phase:'chase',position,target:s.point,since:now,patrolIndex,snaredUntil:0});
  }
}

export function pirateCombat(w:World,r:Region,now:number) {
  const s=w.ship;
  // Shots already in flight outlive their ship, including the last one sunk.
  landShells(s,now);
  const bases=harbors.get(r.id)??[];
  for(const place of bases)dispatch(w,r,place,now);
  if(!s.pirates.length && !s.net && !s.shots.length)return;

  // Resolve nets and fish once across all patrols, including returning ships.
  const targets=bases.flatMap(place=>{
    const record=s.voyage.enemies[place.id];
    if(!record)return [];
    const maxHp=pirateMaxHp(place),tier=place.tier??1;
    return record.hits.map((hits,index)=>{
      const current=s.pirates.find(p=>p.homeId===place.id&&p.patrolIndex===index);
      const next=current&&advance(current,r,place.point,s.point,now);
      const before=current?.position??place.point;
      return {place,record,index,maxHp,tier,current,next,before,after:next?.position??before,atSea:!!current,hits,snaredUntil:current?.snaredUntil??0};
    });
  });
  if(s.net || s.shots.length)Object.assign(s,resolveFishingGear(s,targets,0,now,now-enemyTick));

  let collisions=0,sunk:Place|undefined;
  s.pirates=[];
  for(const target of targets){
    const {current,next,snaredUntil,place,record,index,maxHp}=target;
    if(record.hits[index]>=maxHp)continue;
    record.hits[index]=target.hits;
    if(target.hits>=maxHp){sunk=place;continue;}
    if(!current||!next)continue;
    if(snaredUntil>now){
      next.position=current.position;
      next.snaredUntil=snaredUntil;
    }
    if(next.phase==='return'){
      if(current.phase==='chase'&&current.lastRamAt===undefined)s.voyage.escaped=true;
      if(distance(next.position,place.point)===0)continue;
    }else if(snaredUntil<=now&&(next.lastRamAt===undefined||now-next.lastRamAt>recoilMs)){
      const gap=distance(next.position,s.point);
      if(gap<=pirateFire.range&&clearPassage(r,next.position,s.point)){
        if(gap<15||distance(current.position,s.point)<15){
          collisions++;
          next.lastRamAt=now;
          if(++record.hits[index]>=maxHp){sunk=place;continue;}
        }else fire(s,next,now);
      }
    }
    s.pirates.push(next);
  }
  if(collisions){
    const damage=damageHull(s,collisions*pirateCollisionDamage(r.id,s.difficulty),'撞船');
    s.message='相撞！我船损失 '+damage+' 点船体，每艘撞船的海盗船损失 1 点。';
  }
  if(sunk)s.message=(collisions?s.message:'')+(hostileShore(w,sunk)||patrolDispersed(w.progress,sunk)?
    '已击沉海盗船。':sunk.name+'的海盗船已全部击沉，泊地恢复中立。');
  if(!s.contact)s.enemyId=(s.pirates.find(p=>p.phase==='chase')??s.pirates[0])?.homeId??null;
}
