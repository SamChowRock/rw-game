import { enemyTick } from '../game/enemies.ts';
import { distance, landAt, routeDistance, village } from './atlas.ts';
import type { Point, Region, Ship } from './types.ts';

export const monsterRules={
  minWaitMs:6000,maxWaitMs:14000,wakeMs:8000,chaseMs:8000,cooldownMs:30000,
  correction:40,wakeSpeed:40,chaseSpeed:48,escapeRange:140,hitRange:12,damage:2,
  downwindMs:2000,downwindSpeedFactor:.5,
} as const;
const downwindEscape='邮船借顺风甩开了海怪，水迹散去。';

export type SeaMonsterState=
  | {phase:'waiting';until:number}
  | {phase:'cooldown';until:number}
  | {phase:'wake';until:number;point:Point;initialRouteDistance:number;downwindSince?:number}
  | {phase:'chase';until:number;point:Point;downwindSince?:number};

export function activeSeaMonster(s:Ship){
  const state=s.voyage.seaMonster;
  return state?.phase==='wake'||state?.phase==='chase'?state:undefined;
}

export function leaveMonsterWaters(s:Ship){
  if(activeSeaMonster(s))s.voyage.seaMonster={phase:'cooldown',until:s.voyage.ms+monsterRules.cooldownMs};
  else if(s.voyage.seaMonster?.phase==='waiting')delete s.voyage.seaMonster;
}

function openWater(r:Region,from:Point,to:Point){
  if(Math.min(to[0],r.width-to[0],to[1],r.height-to[1])<4)return false;
  const steps=Math.max(1,Math.ceil(distance(from,to)/6));
  for(let i=1;i<=steps;i++){
    const t=i/steps;
    if(landAt(r,[from[0]+(to[0]-from[0])*t,from[1]+(to[1]-from[1])*t]))return false;
  }
  return true;
}

function wakeOrigin(r:Region,s:Ship):Point|undefined {
  for(const offset of [Math.PI,Math.PI/2,-Math.PI/2,0]){
    const angle=s.heading+offset;
    const point:Point=[s.point[0]+96*Math.cos(angle),s.point[1]+96*Math.sin(angle)];
    if(openWater(r,s.point,point))return point;
  }
}

function sailingDownwind(s:Ship,bearing:number,velocity:Point,at:number){
  if((s.helm===null&&!s.cruise)||s.anchorUntil>at)return false;
  const limit=Math.SQRT1_2-1e-10; // Include both edges of the 45-degree cone.
  if(Math.cos(s.heading-bearing)<limit)return false;
  const speed=Math.hypot(...velocity);
  const along=velocity[0]*Math.cos(bearing)+velocity[1]*Math.sin(bearing);
  return speed>1e-6&&along>=speed*limit;
}

export function advanceSeaMonster(s:Ship,r:Region,offCourse:boolean,previous:number,windBearing:number,velocity:Point){
  const state=s.voyage.seaMonster;
  if(state?.phase==='wake'||state?.phase==='chase'){
    // Even a short helm release between enemy ticks interrupts the maneuver.
    if(sailingDownwind(s,windBearing,velocity,previous))state.downwindSince??=previous;
    else delete state.downwindSince;
  }
  const now=Math.floor((s.voyage.ms+1e-8)/enemyTick)*enemyTick;
  if(now<=previous+1e-8)return;
  if(state?.phase==='cooldown'){
    if(now>=state.until)delete s.voyage.seaMonster;
    return;
  }
  if(r.id===village||!offCourse||s.contact||s.fog){
    if(activeSeaMonster(s)&&!offCourse&&!s.contact&&!s.fog)s.message='邮船驶回航道，海怪潜入深水。';
    leaveMonsterWaters(s);
    return;
  }
  if(!state){
    // Draw once per continuous deviation, independently of weather and drifting finds.
    const roll=Math.imul(s.seed^(now/enemyTick),0x9e3779b1)>>>0;
    const slots=(monsterRules.maxWaitMs-monsterRules.minWaitMs)/enemyTick+1;
    s.voyage.seaMonster={phase:'waiting',until:now+monsterRules.minWaitMs+(roll%slots)*enemyTick};
    return;
  }
  if(state.phase==='waiting'){
    if(now<state.until)return;
    const point=wakeOrigin(r,s);
    if(!point){state.until=now+2000;return;}
    s.voyage.seaMonster={phase:'wake',point,until:now+monsterRules.wakeMs,initialRouteDistance:routeDistance(r,s.point)};
    s.message='两道水迹朝船逼近！可以回舵靠近航线，或顺风航行甩开海怪。';
    return;
  }
  const wake=state.phase==='wake',gap=distance(state.point,s.point);
  if(wake&&state.initialRouteDistance-routeDistance(r,s.point)>=monsterRules.correction){
    leaveMonsterWaters(s);s.message='邮船转向航线，逼近的水迹散开了。';return;
  }
  if(gap>=monsterRules.escapeRange||(!wake&&now>=state.until)){
    leaveMonsterWaters(s);
    s.message=gap>=monsterRules.escapeRange&&state.downwindSince!==undefined?downwindEscape:'海怪放弃追击，身后的水面平静下来。';
    return;
  }
  const speed=(wake?monsterRules.wakeSpeed:monsterRules.chaseSpeed)*(state.downwindSince===undefined?1:monsterRules.downwindSpeedFactor);
  const travel=Math.min(speed*enemyTick/1000,Math.max(0,gap-(wake?66:0)));
  if(travel>0){
    const t=travel/gap;
    const next:Point=[state.point[0]+(s.point[0]-state.point[0])*t,state.point[1]+(s.point[1]-state.point[1])*t];
    if(!openWater(r,state.point,next)){
      leaveMonsterWaters(s);s.message='水迹在岸边消散，海怪潜走了。';return;
    }
    state.point=next;
  }
  if(!wake&&gap-travel<=monsterRules.hitRange){
    s.hp=Math.max(0,s.hp-monsterRules.damage);
    leaveMonsterWaters(s);s.message='海怪撞中船舷，船体损失 '+monsterRules.damage+' 点，随即下潜。';
  }else if(state.downwindSince!==undefined&&now>=state.downwindSince+monsterRules.downwindMs){
    leaveMonsterWaters(s);s.message=downwindEscape;
  }else if(wake&&now>=state.until){
    s.voyage.seaMonster={phase:'chase',point:state.point,until:now+monsterRules.chaseMs,downwindSince:state.downwindSince};
    s.message='海怪破水追来！可顺风逃离、驶回航道或发动快帆。';
  }
}
