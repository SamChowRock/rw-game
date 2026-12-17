import { mixWindSeed } from '../game/wind.ts';
import { actionRadius, distance, landAt, regions, village } from './atlas.ts';
import { bearingDegrees, compassName } from './labels.ts';
import { passageDistance, trappedNet } from './passage-events.ts';
import { activeSeaMonster } from './sea-monster.ts';
import { clearWater, courseTo, restorePassengers, validPoint, type PassengerRoster } from './sea-passengers.ts';
import { shipLimit } from './ship-upgrades.ts';
import { windFor } from './wind.ts';
import type { Point, Region, World } from './types.ts';

export { ferryOffer, toggleFerry, passengerPreview, passengerGuide, passengerSummary, hasMeteorologist } from './sea-passengers.ts';

const titles={
  tow:'失去动力的商船',letter:'漂流求救信',escort:'迷航的邮船',chart:'漂浮的旧海图',keeper:'灯塔紧急换班',
};
type Job=
  |{kind:'tow'}
  |{kind:'letter'|'chart';point:Point;center:Point;found?:true}
  |{kind:'escort'|'keeper';lamp:string};
type Offer={point:Point;until:number;job:Job};
export interface SeaRequests extends PassengerRoster{
  offer?:Offer;
  job?:Job;
}
export interface RequestCue {
  kind:Job['kind'];stage:'offer'|'search'|'target'|'underway';
  title:string;detail:string;point?:Point;action?:string;ready:boolean;radius?:number;
}
const searchRadius=140,identifyRange=65;
const initialDelay=90000,minDelay=120000,maxDelay=210000;
const offerTime=45000,passBy=230;

function offset(from:Point,angle:number,dist:number):Point {
  return [from[0]+Math.cos(angle)*dist,from[1]+Math.sin(angle)*dist];
}
function site(w:World,from:Point,angle:number,range:number){
  const s=w.ship,r=regions[s.region];
  for(const turn of [0,.48,-.48,.85,-.85,1.4,-1.4]){
    const p=offset(from,angle+turn,range);
    if(Math.min(p[0],p[1],r.width-p[0],r.height-p[1])<55)continue;
    if(r.places.some(place=>distance(place.point,p)<85)||
      s.voyage.passage?.active.some(e=>passageDistance(e,p,s.voyage.ms)<85))continue;
    if(clearWater(w,from,p))return p;
  }
}
function nextOffer(w:World,roll:number):Offer|undefined{
  const s=w.ship,r=regions[s.region],p=site(w,s.point,s.heading,130);
  if(!p)return;
  const lit=r.exits.filter(e=>w.progress.lights[e.id]&&distance(p,e.point)>160)
    .sort((a,b)=>distance(a.point,p)-distance(b.point,p))[0];
  const jobs:Job[]=[{kind:'tow'}];
  const free=s.aboard<shipLimit(w,'berths');
  if(lit){
    jobs.push({kind:'escort',lamp:lit.id});
    if(free)jobs.push({kind:'keeper',lamp:lit.id});
  }
  const hidden=site(w,p,s.heading+(roll%2?1:-1)*.85,280);
  if(hidden){
    const center=offset(hidden,mixWindSeed(roll)%8*Math.PI/4,100);
    if(!validPoint(r,center)||landAt(r,center)){
      center[0]=hidden[0]+(p[0]-hidden[0])/3;
      center[1]=hidden[1]+(p[1]-hidden[1])/3;
    }
    if(free)jobs.push({kind:'letter',point:hidden,center});
    if(!s.voyage.headSea)jobs.push({kind:'chart',point:hidden,center});
  }
  return {point:p,until:s.voyage.ms+offerTime,job:jobs[mixWindSeed(roll^0x28f8)%jobs.length]};
}

// The delay spans port stops. No draw alters the course weather or the passage deck.
export function advanceRequests(w:World,dt:number,moved:boolean){
  const {ship:s,progress:p}=w,v=s.voyage,data=v.requests;
  if(data?.lane&&distance(s.point,data.lane[1])<=actionRadius)delete data.lane;
  if(data?.offer&&(data.offer.until<=v.ms||distance(s.point,data.offer.point)>passBy))delete data.offer;
  const job=data?.job;
  if(job&&(job.kind==='chart'||job.kind==='letter')&&distance(s.point,job.point)<=identifyRange)job.found=true;
  if(s.region===village||s.phase!=='sailing')return;
  p.requestDelay=Math.max(0,(p.requestDelay??initialDelay)-dt);
  if(p.requestDelay||job||data?.offer||!moved||s.fog||s.contact||s.pirates.some(p=>p.phase==='chase')||
    activeSeaMonster(s)||trappedNet(s)||s.boostUntil>v.ms)return;
  const roll=mixWindSeed(s.seed^Math.floor(v.ms)^0xf99352ab);
  const offer=nextOffer(w,roll);
  if(!offer){p.requestDelay=2000;return;}
  (v.requests??={}).offer=offer;
  p.requestDelay=minDelay+roll%(maxDelay-minDelay+1);
}

function offerText(job:Job){
  switch(job.kind){
    case 'tow':return '拖到任一正式港得 4 金币，推进上限降低 20%';
    case 'letter':return '找出求救者，接他上船，占 1 舱';
    case 'chart':return '循残图找补给，最多补 8 点，另得 1 金币';
    case 'escort':return '引船穿过'+job.lamp+'航口，得 3 金币';
    case 'keeper':return '送守灯人到'+job.lamp+'，占 1 舱，另得 3 金币';
  }
}
export function requestCue(w:World):RequestCue|undefined{
  const s=w.ship,data=s.voyage.requests;
  if(!data||s.phase!=='sailing'&&!(data.job&&['ashore','moored','paused'].includes(s.phase)))return;
  const {offer,job}=data;
  if(offer){
    const {kind}=offer.job,gap=distance(s.point,offer.point);
    if(offer.until<=s.voyage.ms||gap>passBy)return;
    const full=(kind==='keeper'||kind==='letter')&&s.aboard>=shipLimit(w,'berths');
    return {kind,stage:'offer',point:offer.point,title:titles[kind],action:full?'舱满':'接单',ready:!full&&gap<=actionRadius,
      detail:offerText(offer.job)+' · '+courseTo(s.point,offer.point)};
  }
  if(!job)return;
  const {kind}=job;
  if(job.kind==='tow')return {kind,stage:'underway',title:'拖带商船',ready:false,detail:'推进上限 −20% · 下一站进正式港得 4 金币'};
  if(job.kind==='keeper'||job.kind==='escort'){
    const keeper=job.kind==='keeper',r=regions[s.region];
    const goal=keeper?r.places.find(p=>p.kind==='beacon'&&p.id===job.lamp):r.exits.find(e=>e.id===job.lamp);
    if(!goal)return;
    return {kind,stage:'underway',point:goal.point,title:keeper?'守灯人换班':'引领邮船',ready:false,
      detail:(keeper?'到'+job.lamp+'按空格交接':'穿过'+job.lamp+'航口')+' · '+courseTo(s.point,goal.point)};
  }
  if(job.kind==='letter'||job.kind==='chart'){
    const letter=job.kind==='letter',gap=distance(s.point,job.point),full=letter&&s.aboard>=shipLimit(w,'berths');
    if(!job.found&&gap>identifyRange){
      const clue=letter?'信上只画了这一带':'残图标在圈心'+compassName(bearingDegrees(job.center,job.point))+'侧';
      return {kind,stage:'search',point:job.center,radius:searchRadius,title:letter?'搜索求救者':'寻找补给点',
        detail:clue+' · 圈心在'+courseTo(s.point,job.center),ready:false};
    }
    return {kind,stage:'target',title:letter?'发现求救者':'发现补给点',point:job.point,detail:courseTo(s.point,job.point),
      action:full?'舱满':letter?'救人':'取补给',ready:gap<=actionRadius&&!full};
  }
}
export function handleRequest(w:World){
  const s=w.ship,data=s.voyage.requests,cue=requestCue(w);
  if(s.phase!=='sailing'||!data||!cue?.ready)return false;
  if(data.offer){
    const job=data.offer.job;
    delete data.offer;
    data.job=job;
    if(job.kind==='tow')s.speed=Math.min(s.speed,windFor(w).fullDrive);
    if(job.kind==='keeper')s.aboard++;
    const message={
      tow:'船长抛来缆绳。“机舱进了水，送我们到最近的码头就行。”',
      letter:'信纸已经湿透了，只能辨出一句话。“我还在圈里的木筏上。”',
      chart:'残图背面留着一行小字。“给下一个缺粮的船长。箱底还有枚金币。”',
      escort:'邮船升起了应答旗。“跟着你的尾灯，我们就能穿过海峡。”',
      keeper:'守灯人提着油壶登船。“搭个便船吧，灯台上的伙计等着交班呢。”',
    }[job.kind];
    s.message='已接「'+titles[job.kind]+'」。'+message;
    return true;
  }
  if(data.job?.kind==='letter'){
    s.aboard++;
    if(s.voyage.log)s.voyage.log.rescued++;
    s.message='已救起求救者。可送往航标、友岛或正式港交接。';
  }else if(data.job?.kind==='chart'){
    const amount=Math.min(8,shipLimit(w,'supplies')-s.supplies);
    s.supplies+=amount;s.coins++;
    s.message='找到残图上的储藏箱，补给 +'+amount+'，获得 1 金币。';
  }else return false;
  delete data.job;
  return true;
}
export function abandonRequest(w:World){
  const s=w.ship,data=s.voyage.requests;
  if(!data?.job||!['sailing','ashore','moored','paused'].includes(s.phase))return false;
  s.message='已放弃「'+titles[data.job.kind]+'」。'+(data.job.kind==='keeper'?'守灯人将按普通乘客交接。':'');
  delete data.job;
  return true;
}
export function crossRequest(w:World,lamp:string){
  const s=w.ship,data=s.voyage.requests;
  if(!data)return;
  delete data.lane;
  delete data.offer;
  const job=data.job;
  if(!job||job.kind==='tow')return;
  if(job.kind==='escort'&&lamp===job.lamp&&w.progress.lights[lamp]){
    s.coins+=3;
    s.message+=' 已引邮船通过'+lamp+'，获得 3 金币。';
  }else s.message+=' 已离开委托海区，'+titles[job.kind]+'结束。'+(job.kind==='keeper'?'守灯人将按普通乘客交接。':'');
  delete data.job;
}
export function dockRequest(w:World){
  const s=w.ship,data=s.voyage.requests;
  if(!data?.job)return '';
  const {kind}=data.job;
  delete data.job;
  if(kind!=='tow')return ' 已靠港，'+titles[kind]+'委托结束。';
  s.coins+=4;
  return ' 已将商船拖到港，获得 4 金币。';
}

function validJob(w:World,r:Region,job:Job,offer:boolean){
  if(!job)return false;
  switch(job.kind){
    case 'tow':return true;
    case 'keeper':
      if(!offer&&w.ship.aboard<1)return false;
      // Both assignments need a lit strait in this sea.
    case 'escort':return r.exits.some(e=>e.id===job.lamp)&&!!w.progress.lights[job.lamp];
    case 'letter':case 'chart':
      return validPoint(r,job.point)&&validPoint(r,job.center)&&distance(job.center,job.point)<=searchRadius&&!landAt(r,job.point)&&
        (job.found===undefined||job.found===true);
    default:return false;
  }
}
export function restoreRequests(w:World){
  const {progress:p,ship:s}=w,v=s.voyage,r=regions[s.region],data=v.requests;
  if(typeof p.requestDelay!=='number'||!Number.isFinite(p.requestDelay)||p.requestDelay<0||p.requestDelay>maxDelay)delete p.requestDelay;
  if(!data||typeof data!=='object'||Array.isArray(data)||s.phase==='setup'){delete v.requests;return;}
  restorePassengers(w);
  if(s.phase==='port')return;
  const {offer,job}=data;
  if(job&&!validJob(w,r,job,false))delete data.job;
  if(!offer||data.job||!validPoint(r,offer.point)||!validJob(w,r,offer.job,true)||
    !Number.isFinite(offer.until)||offer.until<=v.ms||offer.until>v.ms+offerTime)delete data.offer;
}
