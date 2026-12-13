import { basicItems, fish, itemGrade, skillIds, worldGearTuning, type Skill } from '../game/campaign.ts';
import { coastDistance, distance, fogAt, landAt, regions, segmentsTouch, sight, village } from './atlas.ts';
import { enemyRange } from './encounters.ts';
import { activeSeaMonster, monsterRules } from './sea-monster.ts';
import { observe } from './survey.ts';
import { collectFragment, localBlueprints, shipLimit, type Blueprint } from './ship-upgrades.ts';
import type { Point, Region, World } from './types.ts';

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
export const passageCatalog = {
  mailbag: {family:'find', name:'漂流邮袋', action:'捞邮袋', detail:'蜡封还在。捞起邮袋可得 40 航次分。', note:'浪把邮袋翻了个面，袋口的蜡封还好好地贴着。'},
  supplyBarrel: {family:'find', name:'漂流补给桶', action:'打捞补给', supplies:4, detail:'白带木桶里封着干粮和淡水。', note:'木桶上的白帆布还系得很紧。老水手说，沿岸人家会用这种桶封存干粮和淡水。'},
  cargo:   {family:'find', name:'铜扣货匣', action:'开货匣', detail:'匣内有 1 枚金币和 1 件船具，偶尔夹着当地图页。', note:'先看见铜扣在浪头上一闪，才辨出漂在水里的小木匣。'},
  fisher:  {family:'find', name:'旗语渔舟', action:'回旗', detail:'回旗可领一件旗鱼快帆，并补绘四周 210 单位的水面。渔人有时还会送一张当地图页。', note:'渔人把蓝旗举过桅杆，指了指前方可以通船的水面。'},
  ...wildlifeCatalog,
  net:     {family:'hazard', name:'废弃渔网', detail:'绕开浮绳围住的水面。压网会失去推进力，继续掌舵可重新加速。', note:'几个浮子随浪一升一落，连在一起的旧网绳还拖在水下。'},
  logs:    {family:'hazard', name:'漂木带', detail:'绕开警戒圈里的断木。撞上会损失 1 点船体。', note:'断木顺着水流挤到一处，浪头把它们推得轻轻相撞。'},
} as const;

export type PassageKind = keyof typeof passageCatalog;
export interface Sighting {kind:PassageKind; region:string}
export function isWildlife(entry:Sighting):entry is Sighting & {kind:Species} { return passageCatalog[entry.kind].family==='wildlife'; }
type Family = (typeof passageCatalog)[PassageKind]['family'];
export interface PassageEvent {kind:PassageKind; point:Point; expiresAt:number; cargoItem?:Skill; fragment?:Blueprint}
export interface DepartingFisher {point:Point; direction:-1|0|1} // West, resting at the coast, or east.
export interface PassageState {
  random:number; remaining:number;
  bag:Family[]; recent:PassageKind[]; active:PassageEvent[];
  departingFishers?:DepartingFisher[];
}

export const findRadius=45, hazardRadius=19, lowSupplies=6;
export const grappleMarkerMs=1200;
const {grappleRange}=worldGearTuning;
const rowingSpeed=14, fisherHullRadius=18;
export const passageFamilies:readonly Family[]=['find','wildlife','hazard'];
const finds:readonly PassageKind[]=['mailbag','cargo','fisher'];
const advancedItems=skillIds.filter(id=>!basicItems.includes(id));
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
export function stockCargo(state:PassageState,event:PassageEvent):Skill {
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
    const clearance=site.kind==='pirate'?145:site.kind==='raft'||site.kind==='reef'?92:115;
    return distance(p,site.point)<clearance;
  }))return false;
  if(r.land.some(coast=>coastDistance(r,p,coast.id)<45))return false;
  return ![.25,.5,.75].some(t=>landAt(r,[from[0]+(p[0]-from[0])*t,from[1]+(p[1]-from[1])*t]));
}
function findSite(state:PassageState,r:Region,here:Point,dx:number,dy:number):Point|undefined {
  for(let attempt=0;attempt<5;attempt++){
    const ahead=103+roll(state)*31, side=(roll(state)*2-1)*43;
    const p:Point=[here[0]+dx*ahead-dy*side,here[1]+dy*ahead+dx*side];
    if(openSite(r,here,p)&&state.active.every(event=>distance(event.point,p)>92))return p;
  }
}

function rowFishers(boats:DepartingFisher[],r:Region,ship:Point,dt:number) {
  for(let i=boats.length-1;i>=0;i--){
    const boat=boats[i];
    if(boat.direction){
      const x=boat.point[0]+boat.direction*rowingSpeed*dt/1000;
      const next:Point=[x,boat.point[1]];
      if(x<fisherHullRadius || x>r.width-fisherHullRadius ||
        r.land.some(coast=>coastDistance(r,next,coast.id)<fisherHullRadius))boat.direction=0;
      else boat.point=next;
    }
    if(distance(ship,boat.point)>sight)boats.splice(i,1);
  }
}

export function advancePassage(w:World,r:Region,from:Point,dt=0) {
  const s=w.ship,v=s.voyage,state=v.passage??=newPassage(s.seed);
  if(state.departingFishers)rowFishers(state.departingFishers,r,s.point,dt);
  for(let i=state.active.length-1;i>=0;i--){
    const event=state.active[i],gap=distance(s.point,event.point);
    if(event.expiresAt<=v.ms || gap>sight+75){state.active.splice(i,1);continue;}
    if(gap<=sight)noteSighting(w,event.kind);
    if(passageCatalog[event.kind].family==='hazard' && gap<=hazardRadius) {
      state.active.splice(i,1);
      if(event.kind==='net'){
        s.speed=0;
        s.message='船底挂网，船员刚割开浮绳。继续掌舵可重新加速。';
      }else{
        s.hp=Math.max(0,s.hp-1);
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
  if(s.fog || s.contact || s.pirates.some(p=>p.phase==='chase') || activeSeaMonster(s) || justSubmerged || state.active.length>=3)return;
  const point=findSite(state,r,s.point,(s.point[0]-from[0])/moved,(s.point[1]-from[1])/moved);
  if(!point)return;
  const event:PassageEvent={kind:drawKind(state,r,s.supplies),point,expiresAt:v.ms+45000};
  if(event.kind==='cargo')stockCargo(state,event);
  if((event.kind==='cargo'&&roll(state)<.15)||(event.kind==='fisher'&&roll(state)<.25)){
    const local=localBlueprints(w,r.id);
    if(local.length)event.fragment=pick(state,local);
  }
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
    const gap=distance(s.point,event.point);
    if(gap>sight || event.expiresAt<=s.voyage.ms)continue;
    const refill=findRefill(w,event),ready=refill!==undefined && gap<=findRadius;
    if(!best || ready&&!best.ready || ready===best.ready&&gap<best.gap)best={event,gap,ready,refill:refill??0};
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
    case 'mailbag': s.voyage.score+=40;s.message='捞起了封蜡完好的邮袋，航次得分 +40。';break;
    case 'supplyBarrel':
      s.supplies+=refill;
      s.message='捞起漂流补给桶，补给 +'+refill+'（'+s.supplies+'/'+shipLimit(w,'supplies')+'）。';break;
    case 'cargo': {
      const item=stockCargo(state,event);
      s.coins++;
      s.inventory[item]++;
      s.message='获得 1 金币，'+itemGrade(item)+'道具「'+fish[item].name+'」×1 已入背包。按 B 查看。';
      break;
    }
    case 'fisher':
      observe(w.progress,s.region,event.point,210);
      s.inventory.sailfish++;
      (state.departingFishers??=[]).push({point:event.point,direction:event.point[0]<s.point[0]?-1:1});
      s.message='收到旗鱼快帆 ×1，已补绘渔舟周围 210 单位的水面。渔人收起蓝旗，划桨道别。';break;
    default:return false;
  }
  if(event.fragment)s.message+=collectFragment(w,event.fragment);
  state.active.splice(state.active.indexOf(event),1);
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
