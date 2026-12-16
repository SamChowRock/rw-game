import { damageHull } from './hull-damage.ts';
import { basicItems, itemGrade, worldItemIds, worldItems, worldGearTuning, type WorldItem } from '../game/campaign.ts';
import { actionRadius, nearbyCoastDistance, distance, fogAt, harborReef, landAt, originalRaftPoint, reefAt, regions, segmentFraction, segmentsTouch, sight, village } from './atlas.ts';
import { harborReefOpen } from './passage-gear.ts';
import { driftwoodHit, driftwoodPositions, planDriftwood, woodLifetimeMs, type Driftwood } from './driftwood.ts';
import { enemyRange } from './encounters.ts';
import { activeSeaMonster, monsterRules } from './sea-monster.ts';
import { observe } from './survey.ts';
import { receiveAtSea } from './resupply.ts';
import { rewardPickup } from './turnabout.ts';
import { blueprints, collectFragment, hasPage, localBlueprints, shipLimit, type Blueprint } from './ship-upgrades.ts';
import type { Point, Region, Ship, World } from './types.ts';

export const wildlifeCatalog = {
  terns: {family:'wildlife', illustration:'terns', name:'湾口燕鸥', detail:'燕鸥贴着浪尖飞，忽然收翅扎进水里。',
    clueTitle:'贴浪的白翅', clue:'驶出港湾后，看看浪尖上方。有一种白色小鸟会突然收起双翅，一头扎进水里。'},
  shoal: {family:'wildlife', illustration:'shoal', name:'银鳞鱼群', detail:'船舷边闪起一片银光，小鱼正齐齐转向。',
    clueTitle:'齐转的银光', clue:'留意船舷旁边的细光。如果整片银光同时转向，水下正有一群小家伙经过。'},
  seals: {family:'wildlife', illustration:'seals', name:'峡湾海豹', detail:'几颗圆脑袋探出冷水，朝邮船张望。',
    clueTitle:'水上的圆脑袋', clue:'北岸的冷水里偶尔冒出几颗圆脑袋。留心鼻尖旁的胡须，它们有时也在打量邮船。'},
  puffins: {family:'wildlife', illustration:'puffins', name:'北岸海鹦', detail:'橘喙海鹦扑打着短翅，从浪面一跃而起。',
    clueTitle:'橘喙与短翅', clue:'北岸浪面上有小鸟扑着短翅起飞。先找水面上一闪而过的橘色鸟喙。'},
  whale: {family:'wildlife', illustration:'whale', name:'外海鲸尾', detail:'鲸尾露出水面，潜下时留下一圈平滑的水纹。',
    clueTitle:'沉入海中的巨尾', clue:'留心开阔水面上缓缓抬起的宽大尾影。尾巴沉下后，原处会留下一圈平滑的水纹。'},
  flyingFish: {family:'wildlife', illustration:'flyingFish', name:'飞鱼掠浪', detail:'几条飞鱼展开胸鳍，滑过两道浪脊。',
    clueTitle:'跃过浪脊的长鳍', clue:'一道小影子从浪里蹿出，展开长鳍掠向下一道浪脊。看它从哪里跃起，就能与海鸟分辨。'},
  turtles: {family:'wildlife', illustration:'turtles', name:'南岛海龟', detail:'海龟伸出头换气，又划动前鳍潜入碧水。',
    clueTitle:'浮起的圆甲', clue:'南部海面有时浮起一块圆甲。仔细看，圆甲前端会伸出头来换气。'},
  egrets: {family:'wildlife', illustration:'egrets', name:'红树白鹭', detail:'白鹭舒开长翼，掠过浅滩去找下一处落脚点。',
    clueTitle:'白翼后的长腿', clue:'南部群岛之间有白色水鸟掠过。留意它舒开的长翼，还有向后伸得很远的双腿。'},
} as const;
export type Species = keyof typeof wildlifeCatalog;
export const speciesCount=Object.keys(wildlifeCatalog).length;
const mailbagScore=40;
export const passageCatalog = {
  mailbag: {family:'find', name:'漂流邮袋', action:'捞邮袋', detail:'蜡封还在。捞起邮袋可得 '+mailbagScore+' 航次分。', note:'浪把邮袋翻了个面，袋口的蜡封还好好地贴着。仔细看，有的蜡封上还能认出收件港。'},
  supplyBarrel: {family:'find', name:'漂流补给桶', action:'打捞补给', supplies:4, detail:'白带木桶里封着干粮和淡水。', note:'木桶上的白帆布还系得很紧。老水手说，沿岸人家会用这种桶封存干粮和淡水。'},
  cargo:   {family:'find', name:'铜扣货匣', action:'开货匣', detail:'匣内有 1 枚金币和 1 件船具，偶尔夹着当地图页。', note:'先看见铜扣在浪头上一闪，才辨出漂在水里的小木匣。'},
  fisher:  {family:'find', name:'旗语渔舟', action:'回旗', detail:'回旗可领一件旗鱼快帆，并补绘四周 210 单位的水面。渔人有时还会送一张当地图页。', note:'渔人把蓝旗举过桅杆，指了指前方可以通船的水面。'},
  ...wildlifeCatalog,
  net:     {family:'hazard', name:'废弃渔网', detail:'从两端浮标外绕行。硬闯会伤船、损失补给，还会被缠住。', note:'一长排浮子横在水面上。两端的大浮标下，绷紧的网绳一直垂到水底。'},
  logs:    {family:'hazard', name:'漂木带', detail:'绕开警戒圈里的断木。撞上会损失 1 点船体。', note:'断木顺着水流挤到一处，浪头把它们推得轻轻相撞。'},
} as const;

export type PassageKind = keyof typeof passageCatalog;
export interface Sighting {kind:PassageKind; region:string}
export function isWildlife(entry:Sighting):entry is Sighting & {kind:Species} { return passageCatalog[entry.kind].family==='wildlife'; }
type Family = (typeof passageCatalog)[PassageKind]['family'];
export interface PassageEvent {
  kind:PassageKind; point:Point; expiresAt:number; cargoItem?:WorldItem; fragment?:Blueprint;
  net?:{angle:number;halfLength:number;hit?:boolean;lookout?:number};
  drift?:Driftwood;
}
export interface DepartingFisher {point:Point; direction:-1|0|1} // West, resting at the coast, or east.
export interface PassageState {
  random:number; remaining:number;
  bag:Family[]; recent:PassageKind[]; active:PassageEvent[];
  departingFishers?:DepartingFisher[];
}

export const findRadius=45, hazardRadius=19, lowSupplies=6;
export const netRadius=12, passageLifetimeMs=45000;
const bayNet={halfLength:72,damage:2,supplies:2,durationMs:4000} as const;
const seaNet={halfLength:96,damage:3,supplies:3,durationMs:5000} as const;
export const netRules=(region:string)=>region===village?bayNet:seaNet;
export function netPoint(center:Point,angle:number,offset:number):Point {
  return [center[0]+Math.cos(angle)*offset,center[1]+Math.sin(angle)*offset];
}
export function passageDistance(event:PassageEvent,p:Point,ms?:number){
  if(event.drift){
    const [a,b]=driftwoodPositions(event.point,event.drift,ms??event.drift.startedAt);
    return Math.min(distance(a,p),distance(b,p));
  }
  if(!event.net)return distance(event.point,p);
  const {angle,halfLength}=event.net,[x,y]=event.point;
  const along=(p[0]-x)*Math.cos(angle)+(p[1]-y)*Math.sin(angle);
  return distance(p,netPoint(event.point,angle,Math.max(-halfLength,Math.min(halfLength,along))));
}
export function findPage(w:World,event:PassageEvent){
  return event.fragment&&!hasPage(w,event.fragment,w.ship.region)?blueprints[event.fragment].name:undefined;
}
export const mailDeliveryBonus={coins:1,score:120} as const;
export function mailbagPort(w:World,event:PassageEvent):string|undefined{
  const s=w.ship;
  if(event.kind!=='mailbag'||s.voyage.mailPort)return;
  // Preview and collection read the same address, even when the ship turns or uses a hook.
  let nearest:string|undefined,gap=Infinity;
  for(const p of regions[s.region].places){
    if(p.kind!=='port'||p.id===s.lastPort||p.id===harborReef.port&&!harborReefOpen(w.progress))continue;
    const d=distance(event.point,p.point);
    if(d<gap){nearest=p.id;gap=d;}
  }
  return nearest;
}
export function passageDetail(w:World,event:PassageEvent){
  if(event.kind==='mailbag'){
    const port=mailbagPort(w,event);
    if(port)return '打捞得 '+mailbagScore+' 分。下一个停靠的正式港若是'+port+'，另得 '+mailDeliveryBonus.coins+' 金币和 '+mailDeliveryBonus.score+' 分。';
  }
  if(event.kind==='net')return netAdvice(w.ship,event);
  if(event.drift)return '留意箭头，穿过两簇之间的空隙，或减速等漂木过去。撞上损失 1 点船体。';
  if(event.kind==='cargo'||event.kind==='fisher'){
    const page=findPage(w,event);
    const prize=event.kind==='cargo'?'开匣得 1 金币和 1 件船具':'回旗得旗鱼快帆 ×1，补绘周围 210 单位海图';
    return (page?'有「'+page+'」图页。':!localBlueprints(w,w.ship.region).length?'本海区图页已收齐。':'')+prize+'。';
  }
  return passageCatalog[event.kind].detail;
}
export function trappedNet(s:Ship){
  return s.voyage.passage?.active.find(e=>e.net?.hit&&e.expiresAt>s.voyage.ms);
}
export function netAdvice(s:Ship,event:PassageEvent){
  if(!event.net)return '绕开橙色虚线圈。碰到这张旧网会失去推进力。';
  const {damage,supplies,durationMs}=netRules(s.region);
  if(event.net.hit)return '船体 −'+damage+' · 补给 −'+supplies+'。割开后可重新加速。';
  const eta=netApproachSeconds(s,event);
  const warning=eta!==undefined?'照此约 '+eta.toFixed(1)+' 秒挂网。':'';
  return warning+(s.cruise?'巡航不会避网，接管船舵':'提前转舵')+'，从端头浮标外绕过。硬闯扣 '+damage+' 船体、'+supplies+' 补给，缠住 '+durationMs/1000+' 秒。';
}

// Intersect the actual ground track with the near edge of the net. Turning
// toward a clear end immediately cancels the straight-ahead warning.
function netApproachSeconds(s:Ship,event:PassageEvent){
  const velocity=s.voyage.velocity;
  if(!event.net||event.net.hit||!velocity)return;
  const {angle,halfLength}=event.net,dx=Math.cos(angle),dy=Math.sin(angle);
  const x=event.point[0]-s.point[0],y=event.point[1]-s.point[1];
  const across=x*dy-y*dx,closing=velocity[0]*dy-velocity[1]*dx;
  if(across*closing<=0||Math.abs(across)<=netRadius)return;
  const seconds=(Math.abs(across)-netRadius)/Math.abs(closing);
  const along=(x-velocity[0]*seconds)*dx+(y-velocity[1]*seconds)*dy;
  if(seconds<=6&&Math.abs(along)<=halfLength)return seconds;
}
export const grappleMarkerMs=1200;
const {grappleRange}=worldGearTuning;
const rowingSpeed=14, fisherHullRadius=18;
export const passageFamilies:readonly Family[]=['find','wildlife','hazard'];
const finds:readonly PassageKind[]=['mailbag','cargo','fisher'];
const advancedItems=worldItemIds.filter(id=>!basicItems.includes(id));
export const wildlifeBySea:Record<string,readonly Species[]>={
  西湾:['terns','shoal'], 内湾诸港:['shoal','terns'], 北岸峡湾:['seals','puffins'],
  东部外海:['whale','flyingFish'], 南部群岛:['turtles','egrets'],
};

// Keep this stream in the voyage snapshot. Drawing a frame or reopening a save
// never rolls the next encounter, and encounter rolls cannot change the weather.
function roll(state:PassageState) {
  state.random=(Math.imul(state.random,1664525)+1013904223)>>>0;
  return state.random/0x100000000;
}
function newPassage(seed:number):PassageState {
  const state:PassageState={random:(seed^0x9e3779b9)>>>0,remaining:0,bag:[],recent:[],active:[]};
  state.remaining=90+roll(state)*70;
  return state;
}
function pick<T>(state:PassageState,options:readonly T[]):T {
  return options[Math.floor(roll(state)*options.length)];
}
// Crates keep their contents even if the encounter stream advances before pickup.
export function stockCargo(state:PassageState,event:PassageEvent):WorldItem {
  return event.cargoItem??=pick(state,roll(state)<.95?basicItems:advancedItems);
}
function noteSighting(w:World,kind:PassageKind) {
  if(w.progress.sightings.some(entry=>entry.kind===kind))return;
  w.progress.sightings.push({kind,region:w.ship.region});
  w.ship.message='航海笔记新增「'+passageCatalog[kind].name+'」 · 初见于'+w.ship.region+'。';
}
function drawKind(state:PassageState,r:Region,supplies:number):PassageKind {
  if(!state.bag.length)state.bag=[...passageFamilies];
  const last=state.recent.at(-1);
  const families=state.bag.filter(f=>!last || f!==passageCatalog[last].family);
  const family=pick(state,families.length?families:state.bag);
  state.bag.splice(state.bag.indexOf(family),1);

  const pool:Record<Family,readonly PassageKind[]>={
    find:finds, wildlife:wildlifeBySea[r.group], hazard:r.id===village?['net']:['net','logs'],
  };
  const previous=state.recent.find(kind=>passageCatalog[kind].family===family);
  const lastChoice=previous==='supplyBarrel'?'mailbag':previous;
  const options=pool[family],fresh=options.filter(kind=>kind!==lastChoice);
  const choices=fresh.length?fresh:options;
  const draw=roll(state)*choices.length,index=Math.floor(draw);
  let kind=choices[index];
  // Drifting mail and provisions share one draw. Use its fractional part so cargo,
  // fishing boats and the next hazard keep their original odds and seeded positions.
  if(kind==='mailbag'&&(supplies<=lowSupplies||draw-index>=.5))kind='supplyBarrel';
  state.recent=state.recent.filter(previous=>passageCatalog[previous].family!==family);
  state.recent.push(kind);
  return kind;
}
function openSite(r:Region,from:Point,p:Point) {
  if(Math.min(p[0],r.width-p[0],p[1],r.height-p[1])<55 || fogAt(r,p))return false;
  if(r.places.some(site=>{
    if(site.kind==='fort')return distance(p,site.point)<Math.max(145,enemyRange(site.id)+findRadius);
    // Protect both the approach on the route and the actual pickup circle.
    if(site.kind==='raft')return distance(p,originalRaftPoint(site))<92||distance(p,site.point)<=actionRadius+hazardRadius;
    return distance(p,site.point)<(site.kind==='pirate'?145:site.kind==='reef'?92:115);
  }))return false;
  if(r.land.some(coast=>nearbyCoastDistance(coast,p,actionRadius)<actionRadius))return false;
  return ![.25,.5,.75].some(t=>landAt(r,[from[0]+(p[0]-from[0])*t,from[1]+(p[1]-from[1])*t]));
}
function findSite(state:PassageState,r:Region,s:Ship,dx:number,dy:number):Point|undefined {
  const here=s.point;
  for(let attempt=0;attempt<5;attempt++){
    const ahead=103+roll(state)*31, side=(roll(state)*2-1)*43;
    const p:Point=[here[0]+dx*ahead-dy*side,here[1]+dy*ahead+dx*side];
    if(openSite(r,here,p)&&state.active.every(event=>passageDistance(event,p,s.voyage.ms)>92))return p;
  }
}

function clearChannel(r:Region,a:Point,b:Point,margin:number){
  const steps=Math.max(1,Math.ceil(distance(a,b)/10));
  for(let i=0;i<=steps;i++){
    const p:Point=[a[0]+(b[0]-a[0])*i/steps,a[1]+(b[1]-a[1])*i/steps];
    if(Math.min(p[0],r.width-p[0],p[1],r.height-p[1])<margin||fogAt(r,p)||reefAt(r,p)||
       r.land.some(coast=>nearbyCoastDistance(coast,p,margin)<margin))return false;
  }
  return true;
}

// Reuse the site's lateral roll. Changing course for a find must not reroll
// its reward, subsequent encounters or weather.
function offsetFind(event:PassageEvent,s:Ship,r:Region,dx:number,dy:number,state:PassageState){
  if(r.id===village||s.boostUntil>s.voyage.ms)return;
  const x=event.point[0]-s.point[0],y=event.point[1]-s.point[1];
  const lateral=y*dx-x*dy;
  if(!event.fragment&&Math.abs(lateral)<26)return;
  const ahead=Math.min(124,x*dx+y*dy);
  const offset=65+20*Math.abs(lateral)/43;
  for(const side of [lateral<0?-offset:offset,lateral<0?offset:-offset]){
    const p:Point=[s.point[0]+dx*ahead-dy*side,s.point[1]+dy*ahead+dx*side];
    if(!openSite(r,s.point,p)||!clearChannel(r,s.point,p,24))continue;
    if(state.active.some(other=>passageDistance(other,p,s.voyage.ms)<92))continue;
    event.point=p;return;
  }
}

// Check both the complete mesh and a way around it. A clear centre alone can
// still leave a float embedded in a bank or force a detour through hidden reefs.
function placeNet(event:PassageEvent,s:Ship,r:Region,course:number,state:PassageState){
  if(s.boostUntil>s.voyage.ms||s.speed>45)return false;
  const {halfLength}=netRules(r.id);
  const skew=(roll(state)-.5)*.4,angle=course+Math.PI/2+skew;
  const ordinary=138+roll(state)*12;
  const offset=(roll(state)*2-1)*(r.id===village?22:28);
  // At high speed give three seconds before the leading edge reaches the ship,
  // including tailwinds, currents, hull inertia and the worst lateral shift.
  const speed=s.voyage.velocity?Math.hypot(...s.voyage.velocity):s.speed;
  const edge=netRadius/Math.cos(skew)+Math.abs(offset*Math.tan(skew));
  const ahead=speed>55?3*speed+edge:ordinary;
  if(Math.hypot(ahead,offset)>300)return false;
  const front=netPoint(s.point,course,ahead);
  // Leave space to come back onto the approach and align with the quay.
  if(r.places.some(p=>p.kind==='port'&&distance(p.point,front)<220))return false;
  for(const shift of [offset,-offset,0]){
    const center=netPoint(front,course+Math.PI/2,shift);
    if(!openSite(r,s.point,center))continue;
    const end=(d:number)=>netPoint(center,angle,d);
    if(!clearChannel(r,end(-halfLength),end(halfLength),netRadius+4))continue;
    const canPass=[-1,1].some(side=>{
      const turn=end(side*(halfLength+36));
      const approach=netPoint(turn,course,-34),past=netPoint(turn,course,36);
      return clearChannel(r,s.point,approach,20)&&clearChannel(r,approach,past,20);
    });
    if(!canPass)continue;
    event.point=center;
    event.net={angle,halfLength};
    const lookout=Math.ceil(distance(center,s.point));
    if(lookout>sight)event.net.lookout=lookout;
    if(r.places.some(p=>p.kind==='raft'&&passageDistance(event,p.point)<=actionRadius+netRadius))continue;
    if(state.active.every(other=>other.drift
      ?driftwoodPositions(other.point,other.drift,s.voyage.ms).every(point=>passageDistance(event,point)>92)
      :passageDistance(event,other.point)>92))return true;
  }
  return false;
}

function touchesNet(event:PassageEvent,from:Point,to:Point,gap:number){
  if(gap<=netRadius)return true;
  if(gap>netRadius+distance(from,to))return false;
  const {angle,halfLength}=event.net!;
  const a=netPoint(event.point,angle,-halfLength),b=netPoint(event.point,angle,halfLength);
  if(segmentsTouch(from,to,a,b)||passageDistance(event,from)<=netRadius)return true;
  return [a,b].some(p=>{
    const t=segmentFraction(p,from,to);
    return distance(p,[from[0]+(to[0]-from[0])*t,from[1]+(to[1]-from[1])*t])<=netRadius;
  });
}

function rowFishers(boats:DepartingFisher[],r:Region,ship:Point,dt:number) {
  for(let i=boats.length-1;i>=0;i--){
    const boat=boats[i];
    if(boat.direction){
      const x=boat.point[0]+boat.direction*rowingSpeed*dt/1000;
      const next:Point=[x,boat.point[1]];
      if(x<fisherHullRadius || x>r.width-fisherHullRadius ||
        r.land.some(coast=>nearbyCoastDistance(coast,next,fisherHullRadius)<fisherHullRadius))boat.direction=0;
      else boat.point=next;
    }
    if(distance(ship,boat.point)>sight)boats.splice(i,1);
  }
}

export function advancePassage(w:World,r:Region,from:Point,dt=0) {
  const s=w.ship,v=s.voyage,state=v.passage??=newPassage(s.seed);
  if(state.departingFishers)rowFishers(state.departingFishers,r,s.point,dt);
  for(let i=state.active.length-1;i>=0;i--){
    const event=state.active[i],gap=passageDistance(event,s.point,v.ms);
    const struckWood=event.drift&&driftwoodHit(event.point,event.drift,from,s.point,v.ms-dt,v.ms);
    if(!struckWood&&(event.expiresAt<=v.ms || gap>Math.max(sight+75,event.net?.lookout??0))){
      state.active.splice(i,1);
      if(event.net?.hit)s.message='网绳已割开，船可以重新加速了。';
      continue;
    }
    if(gap<=sight)noteSighting(w,event.kind);
    if(event.net){
      if(event.net.hit||!touchesNet(event,from,s.point,gap))continue;
      const rules=netRules(r.id);
      const damage=damageHull(s,rules.damage),cost=Math.min(s.supplies,rules.supplies);
      s.supplies-=cost;s.speed=0;s.yaw=0;v.velocity=[0,0];
      delete v.turnabout;
      delete v.returnTurn;
      event.net.hit=true;
      event.expiresAt=v.ms+rules.durationMs;
      s.message='船底挂网，船体损失 '+damage+' 点，补给损失 '+cost+' 点。';
    }else if(event.drift?struckWood:passageCatalog[event.kind].family==='hazard' && gap<=hazardRadius) {
      state.active.splice(i,1);
      if(event.kind==='net'){
        s.speed=0;v.velocity=[0,0];
        s.message='船底挂网，船员刚割开浮绳。继续掌舵可重新加速。';
      }else{
        damageHull(s,1);
        s.message='船头撞上漂木，船体损失 1 点。';
      }
    }
  }
  const moved=distance(from,s.point);
  state.remaining-=moved;
  if(state.remaining>0 || !moved)return;
  state.remaining=45; // Try again a short way past a busy harbor or narrow approach.
  // Let the player read the hit or escape before a new sighting replaces it.
  const monster=v.seaMonster;
  const justSubmerged=monster?.phase==='cooldown'&&monster.until-v.ms>monsterRules.cooldownMs-2000;
  if(s.fog || s.contact || s.pirates.some(p=>p.phase==='chase') || activeSeaMonster(s) || justSubmerged || trappedNet(s) || state.active.length>=3)return;
  const dx=(s.point[0]-from[0])/moved,dy=(s.point[1]-from[1])/moved;
  const point=findSite(state,r,s,dx,dy);
  if(!point)return;
  // A deferred net must not use up the one hazard in this group of three.
  const draw={...state,bag:[...state.bag]};
  const event:PassageEvent={kind:drawKind(draw,r,s.supplies),point,expiresAt:v.ms+passageLifetimeMs};
  if(event.kind==='net'&&!placeNet(event,s,r,Math.atan2(dy,dx),draw))return;
  if(event.kind==='logs'){
    const drift=planDriftwood(r,s,point,Math.atan2(dy,dx));
    if(drift){
      event.drift=drift;
      event.expiresAt=v.ms+woodLifetimeMs;
    }
  }
  state.random=draw.random;state.bag=draw.bag;state.recent=draw.recent;
  if(event.kind==='cargo')stockCargo(state,event);
  if((event.kind==='cargo'&&roll(state)<.15)||(event.kind==='fisher'&&roll(state)<.25)){
    const local=localBlueprints(w,r.id);
    if(local.length)event.fragment=pick(state,local);
  }
  if(event.kind==='cargo'||event.kind==='fisher')offsetFind(event,s,r,dx,dy,state);
  noteSighting(w,event.kind);
  state.active.push(event);
  state.remaining=210+roll(state)*120;
}

// A usable find grants this much food, including zero for non-food rewards.
function findRefill(w:World,event:PassageEvent):number|undefined {
  if(passageCatalog[event.kind].family!=='find')return;
  if(event.kind!=='supplyBarrel')return 0;
  const space=shipLimit(w,'supplies')-w.ship.supplies;
  if(space>0)return Math.min(passageCatalog.supplyBarrel.supplies,space);
}

export function passageCue(w:World) {
  const s=w.ship;
  if(s.phase!=='sailing')return;
  let best:{event:PassageEvent;gap:number;ready:boolean;refill:number}|undefined;
  for(const event of s.voyage.passage?.active??[]){
    const gap=passageDistance(event,s.point,s.voyage.ms);
    if(gap>(event.net?.lookout??sight) || event.expiresAt<=s.voyage.ms)continue;
    const refill=findRefill(w,event),ready=refill!==undefined && gap<=findRadius;
    const urgent=netApproachSeconds(s,event)!==undefined;
    const otherUrgent=best&&netApproachSeconds(s,best.event)!==undefined;
    if(!best || ready&&!best.ready || ready===best.ready&&(urgent!==otherUrgent?urgent:gap<best.gap))
      best={event,gap,ready,refill:refill??0};
  }
  return best;
}
export function usePassageFind(w:World) {
  const s=w.ship,state=s.voyage.passage,cue=passageCue(w);
  if(!state || !cue?.ready)return false;
  return collectFind(w,state,cue.event,cue.refill);
}

function collectFind(w:World,state:PassageState,event:PassageEvent,refill:number) {
  const s=w.ship;
  noteSighting(w,event.kind);
  switch(event.kind){
    case 'mailbag': {
      const port=mailbagPort(w,event);
      s.voyage.score+=mailbagScore;
      s.message='捞起漂流邮袋，航次得分 +'+mailbagScore+'。';
      if(port){
        s.voyage.mailPort=port;
        s.message+='收件港是'+port+'。先靠其他正式港会免费转送。';
      }
      break;
    }
    case 'supplyBarrel':
      s.supplies+=refill;
      s.message='捞起漂流补给桶，补给 +'+refill+'（'+s.supplies+'/'+shipLimit(w,'supplies')+'）。';break;
    case 'cargo': {
      const item=stockCargo(state,event);
      s.coins++;
      const packed=receiveAtSea(s,item);
      s.message='获得 1 金币，'+itemGrade(item)+'道具「'+worldItems[item].name+'」'+(packed?packed+'。':'×1 已入背包。按 B 查看。');
      break;
    }
    case 'fisher': {
      observe(w.progress,s.region,event.point,210);
      const packed=receiveAtSea(s,'sailfish');
      (state.departingFishers??=[]).push({point:event.point,direction:event.point[0]<s.point[0]?-1:1});
      s.message='收到旗鱼快帆'+(packed?'，'+packed:' ×1')+'，已补绘渔舟周围 210 单位的水面。渔人收起蓝旗，划桨道别。';break;
    }
    default:return false;
  }
  if(event.fragment)s.message+=collectFragment(w,event.fragment);
  state.active.splice(state.active.indexOf(event),1);
  rewardPickup(s);
  return true;
}

function ropeReaches(r:Region,from:Point,to:Point) {
  if(to[0]<0||to[0]>r.width||to[1]<0||to[1]>r.height||landAt(r,from))return false;
  return !r.land.some(({polygon})=>polygon.some((b,i)=>segmentsTouch(from,to,b,polygon[(i+1)%polygon.length])));
}

export function grappleTarget(w:World) {
  const s=w.ship,v=s.voyage;
  if(s.phase!=='sailing')return;
  let best:{event:PassageEvent; gap:number; refill:number}|undefined;
  for(const event of v.passage?.active??[]){
    if(event.expiresAt<=v.ms||event.kind!=='mailbag'&&event.kind!=='cargo'&&event.kind!=='supplyBarrel')continue;
    const gap=distance(s.point,event.point);
    if(gap>grappleRange||best&&gap>=best.gap)continue;
    const refill=findRefill(w,event);
    if(refill!==undefined&&ropeReaches(regions[s.region],s.point,event.point))best={event,gap,refill};
  }
  return best;
}

export function useGrapple(w:World):boolean {
  const s=w.ship,v=s.voyage,state=v.passage;
  if(s.phase!=='sailing')return false;
  const best=grappleTarget(w);
  if(!state||!best){
    s.message=grappleRange+' 单位内没有钩绳能直达的可打捞物。';
    return false;
  }
  collectFind(w,state,best.event,best.refill);
  v.grappleMarker={region:s.region,origin:[...s.point],target:[...best.event.point],until:v.ms+grappleMarkerMs};
  return true;
}
