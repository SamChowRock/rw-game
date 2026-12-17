import { damageHull } from './hull-damage.ts';
import { enemyTick } from '../game/enemies.ts';
import { distance, openWater, regions, routeDistance, village } from './atlas.ts';
import { daylight } from './daylight.ts';
import { observe } from './survey.ts';
import type { Point, Progress, Region, Ship, World } from './types.ts';

export const monsterRules={
  minWaitMs:6000,maxWaitMs:14000,wakeMs:8000,chaseMs:8000,cooldownMs:30000,
  correction:40,wakeSpeed:40,chaseSpeed:48,escapeRange:140,hitRange:12,damage:2,
  downwindMs:2000,downwindSpeedFactor:.5,responseMs:2000,chartRadius:240,
} as const;
const downwindEscape='邮船借顺风甩开了海怪，水迹散去。';

export const monsterSpecies={
  shark:{
    name:'逐浪鲛',habitat:'内湾诸港、东部外海 · 白昼',
    cue:'逐浪鲛跟上了船尾的浪花。顺风掌舵 2 秒甩开它。',
    note:'背鳍锯齿朝后。船一顺风，两道浪花就越分越开。顺风掌舵 2 秒，等它掉头。',
  },
  ray:{
    name:'听潮鳐',habitat:'北岸峡湾、南部群岛 · 白昼',
    cue:'听潮鳐在听船舵声。水迹出现时退出巡航，松舵 2 秒。',
    note:'双翼拍出的波纹一圈套一圈。水迹逼近时，退出巡航、松舵 2 秒，它就会潜下去。小心随风漂移。',
  },
  squid:{
    name:'逐光乌贼',habitat:'各片外海 · 夜里亮灯',
    cue:'逐光乌贼盯上了船灯。按 L 熄灯 2 秒，甩开它再点灯。',
    note:'它用红眼追逐灯影。按 L 熄灯 2 秒，光点就会散开。附近有暗礁时也可以亮灯回线。',
  },
  whale:{
    name:'星灯鲸',habitat:'各片外海 · 夜里熄灯',
    cue:'听见鲸歌了！按 L 点亮船灯 2 秒，星灯鲸会帮你补绘海图。',
    note:'夜里熄灯，能看见它身上的星斑。鲸歌响起后按 L 点亮船灯 2 秒，它会跃出海面，帮你补绘周围 240 单位的海图。',
  },
} as const;
export type MonsterKind=keyof typeof monsterSpecies;
export interface MonsterNote {kind:MonsterKind;region:string;observed?:true}
function daySpecies(r:Region){
  return r.group==='北岸峡湾'||r.group==='南部群岛'?'ray':'shark';
}

export function restoreMonsterNotes(p:Progress){
  const raw=p.monsterNotes;
  delete p.monsterNotes;
  if(!Array.isArray(raw))return;
  const valid:MonsterNote[]=[];
  for(const note of raw){
    if(!note||typeof note.kind!=='string'||!Object.hasOwn(monsterSpecies,note.kind)||
      typeof note.region!=='string'||!Object.hasOwn(regions,note.region)||note.region===village||
      !p.visited.includes(note.region)||valid.some(n=>n.kind===note.kind))continue;
    const {kind,region}=note;
    if((kind==='shark'||kind==='ray')&&daySpecies(regions[region])!==kind)continue;
    valid.push(note.observed===true?{kind,region,observed:true}:{kind,region});
  }
  if(valid.length)p.monsterNotes=valid;
}

type Contact={kind:MonsterKind;until:number;point:Point;downwindSince?:number;responseSince?:number};
export type SeaMonsterState=
  | {phase:'waiting';until:number}
  | {phase:'cooldown';until:number}
  | (Contact&{phase:'wake';initialRouteDistance:number})
  | (Contact&{phase:'chase'});

// The brief surfacing animation belongs to this ship, never to a saved encounter.
type Surfacing={kind:MonsterKind;point:Point;at:number;angle:number;region:string};
const surfacing=new WeakMap<Ship,Surfacing>();
export function recentSurfacing(s:Ship){
  const pose=surfacing.get(s);
  if(!pose)return;
  if(s.region===pose.region&&(s.phase==='sailing'||s.phase==='paused'||s.phase==='away')&&s.voyage.seaMonster?.phase==='cooldown'&&
    s.voyage.ms>=pose.at&&s.voyage.ms-pose.at<3600)return pose;
  surfacing.delete(s);
}

function remember(p:Progress,kind:MonsterKind,region:string){
  const entry=p.monsterNotes?.find(note=>note.kind===kind);
  if(entry)return entry;
  const note:MonsterNote={kind,region};
  (p.monsterNotes??=[]).unshift(note);
  return note;
}

function completeObservation({ship:s,progress:p}:World,{point,kind}:Contact){
  const note=remember(p,kind,s.region);
  const angle=Math.atan2(s.point[1]-point[1],s.point[0]-point[0]);
  surfacing.set(s,{kind,point:[...point],at:s.voyage.ms,angle,region:s.region});
  leaveMonsterWaters(s);
  if(kind==='whale'){
    observe(p,s.region,s.point,monsterRules.chartRadius);
    s.message='星灯鲸跃出海面，帮你补绘了船边 240 单位的海图。';
  }else if(kind==='ray')s.message='舵声停了，听潮鳐从船边悄然游过。';
  else if(kind==='squid')s.message='灯影消失，逐光乌贼下潜了。按 L 再点亮船灯。';
  else s.message=downwindEscape;
  if(!note.observed){
    note.observed=true;s.coins++;
    s.message+='海怪手记新增习性，获得 1 金币。';
  }
}

export function activeSeaMonster(s:Ship){
  const state=s.voyage.seaMonster;
  return state?.phase==='wake'||state?.phase==='chase'?state:undefined;
}

export function leaveMonsterWaters(s:Ship){
  if(activeSeaMonster(s))s.voyage.seaMonster={phase:'cooldown',until:s.voyage.ms+monsterRules.cooldownMs};
  else if(s.voyage.seaMonster?.phase==='waiting')delete s.voyage.seaMonster;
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

export function advanceSeaMonster(w:World,r:Region,offCourse:boolean,previous:number,windBearing:number,velocity:Point){
  const s=w.ship;
  const state=s.voyage.seaMonster;
  if(state?.phase==='wake'||state?.phase==='chase'){
    // Even a short helm release between enemy ticks interrupts the maneuver.
    if(state.kind!=='whale'&&sailingDownwind(s,windBearing,velocity,previous))state.downwindSince??=previous;
    else delete state.downwindSince;
    const responding=state.kind==='ray'?state.phase==='wake'&&s.helm===null&&!s.cruise:
      state.kind==='whale'?daylight(w).lamp:state.kind==='squid'&&!daylight(w).lamp;
    if(responding)state.responseSince??=previous;
    else delete state.responseSince;
  }
  const now=Math.floor((s.voyage.ms+1e-8)/enemyTick)*enemyTick;
  if(now<=previous+1e-8)return;
  if(state?.phase==='cooldown'){
    if(now>=state.until)delete s.voyage.seaMonster;
    return;
  }
  if(r.id===village||!offCourse||s.enemyId||s.fog){
    if(activeSeaMonster(s)&&!offCourse&&!s.enemyId&&!s.fog)s.message='邮船驶回航道，海怪潜入深水。';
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
    // At first sight the species is fixed. Toggling the lamp now is a response.
    const sky=daylight(w);
    const kind=sky.night?(sky.lamp?'squid':'whale'):daySpecies(r);
    remember(w.progress,kind,r.id);
    s.voyage.seaMonster={kind,phase:'wake',point,until:now+monsterRules.wakeMs,initialRouteDistance:routeDistance(r,s.point)};
    s.message=monsterSpecies[kind].cue;
    return;
  }
  const wake=state.phase==='wake',gap=distance(state.point,s.point);
  if(state.kind!=='whale'&&wake&&state.initialRouteDistance-routeDistance(r,s.point)>=monsterRules.correction){
    leaveMonsterWaters(s);s.message='邮船转向航线，逼近的水迹散开了。';return;
  }
  if(gap>=monsterRules.escapeRange||(!wake&&now>=state.until)){
    if(state.kind==='whale'){leaveMonsterWaters(s);s.message='鲸歌渐远，海面只剩星星点点的波光。';return;}
    if(state.kind==='shark'&&state.downwindSince!==undefined&&now>=state.downwindSince+monsterRules.downwindMs){
      completeObservation(w,state);return;
    }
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
    damageHull(s,monsterRules.damage,'海怪');
    leaveMonsterWaters(s);s.message='海怪撞中船舷，船体损失 '+monsterRules.damage+' 点，随即下潜。';
  }else if(state.responseSince!==undefined&&now>=state.responseSince+monsterRules.responseMs){
    completeObservation(w,state);
  }else if(state.downwindSince!==undefined&&now>=state.downwindSince+monsterRules.downwindMs){
    if(state.kind==='shark'){completeObservation(w,state);return;}
    leaveMonsterWaters(s);s.message=downwindEscape;
  }else if(wake&&now>=state.until){
    if(state.kind==='whale'){leaveMonsterWaters(s);s.message='星灯鲸潜入深水，鲸歌渐渐远去。';return;}
    s.voyage.seaMonster={kind:state.kind,phase:'chase',point:state.point,until:now+monsterRules.chaseMs,
      downwindSince:state.downwindSince,responseSince:state.kind==='squid'?state.responseSince:undefined};
    s.message=monsterSpecies[state.kind].name+'破水追来！可顺风逃离、驶回航道或发动快帆。';
  }
}
