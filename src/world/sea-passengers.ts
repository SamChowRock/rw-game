import { distance, fogAt, harborReef, isShipwright, openWater, reefAt, regions, routeDistance, village } from './atlas.ts';
import { hostileShore } from './pirates.ts';
import { inletBonus } from './inlet-rescue.ts';
import { enemyRange } from './encounters.ts';
import { bearingDegrees, compassName } from './labels.ts';
import { harborReefOpen } from './passage-gear.ts';
import { passageCatalog, passageDistance } from './passage-events.ts';
import { cellSize, isMapped, observe, surveyTile } from './survey.ts';
import type { Place, Point, Region, Ship, World } from './types.ts';

const specialties=['老水手','渔夫','气象员','制图师','商人','灯塔学徒'] as const;
type Specialty=typeof specialties[number];
const roles=new Map<string,Specialty>();
const ports=new Set<string>();
// The atlas order is fixed. The same raft has the same passenger before and after loading.
for(const r of Object.values(regions))for(const place of r.places){
  if(place.kind==='port')ports.add(place.id);
  if(r.id!==village&&place.kind==='raft'&&!isShipwright(place))roles.set(place.id,specialties[roles.size%specialties.length]);
}

export interface PassengerRoster {
  riders?:{id:string;port?:string}[];
  lane?:[Point,Point];
  ferry?:number;
}
export function hasMeteorologist(w:World){
  return !!w.ship.voyage.requests?.riders?.some(person=>roles.get(person.id)==='气象员');
}
export function apprenticeBonus(s:Ship){
  return s.voyage.requests?.riders?.some(person=>roles.get(person.id)==='灯塔学徒')?250:0;
}

function merchantPort(w:World,raft:Place){
  const options=regions[w.ship.region].places.filter(p=>p.kind==='port'&&(p.id!==harborReef.port||harborReefOpen(w.progress)));
  return (options.filter(p=>p.id!==w.ship.lastPort).sort((a,b)=>distance(a.point,raft.point)-distance(b.point,raft.point))[0]??options[0])?.id;
}

export function passengerPreview(w:World,raft:Place){
  const name=roles.get(raft.id);
  if(!name)return;
  const port=name==='商人'?merchantPort(w,raft):undefined;
  const detail={
    老水手:'指出一段能避开暗礁的水路',
    渔夫:'随船指认附近货匣和渔舟',
    气象员:'随船预报走过的航口对岸天气',
    制图师:'上船补绘一幅缺失的当地海图',
    商人:port?'送到'+port+'另得 3 金币':'本区尚未通港，按普通乘客交接',
    灯塔学徒:'在船时，点灯绿区两侧各宽 0.25 秒',
  }[name];
  return {name,detail,port};
}

export function courseTo(from:Point,to:Point){
  return compassName(bearingDegrees(from,to))+'方 '+Math.round(distance(from,to))+' 单位';
}

// Only chart a passage which is actually clear. Do not expose submerged shoals.
export function clearWater(w:World,from:Point,to:Point){
  const s=w.ship,r=regions[s.region];
  if(!openWater(r,from,to))return false;
  const steps=Math.ceil(distance(from,to)/6);
  for(let n=1;n<=steps;n++){
    const p:Point=[from[0]+(to[0]-from[0])*n/steps,from[1]+(to[1]-from[1])*n/steps];
    const fog=fogAt(r,p);
    if(reefAt(r,p)||fog&&!w.progress.lights[fog]||
      r.places.some(site=>site.kind==='port'?distance(site.point,p)<=32:
        hostileShore(w,site)&&distance(site.point,p)<enemyRange(site.id))||
      s.voyage.passage?.active.some(event=>passageCatalog[event.kind].family==='hazard'&&passageDistance(event,p,s.voyage.ms)<24))return false;
  }
  return true;
}

function chartSafeLane(w:World){
  const s=w.ship,r=regions[s.region];
  let destination:Point|undefined;
  for(const length of [400,260,160]){
    for(const turn of [0,1,-1,2,-2,3,-3,4]){
      const angle=s.heading+turn*Math.PI/4;
      const p:Point=[s.point[0]+length*Math.cos(angle),s.point[1]+length*Math.sin(angle)];
      if(routeDistance(r,p)>150||!clearWater(w,s.point,p))continue;
      destination=p;
      if(!isMapped(w.progress,r.id,p))break;
    }
    if(destination)break;
  }
  if(!destination)return '眼下没有能避开险情的直路。';
  (s.voyage.requests??={}).lane=[[...s.point],destination];
  for(let n=0;n<=10;n++)observe(w.progress,r.id,[s.point[0]+(destination[0]-s.point[0])*n/10,s.point[1]+(destination[1]-s.point[1])*n/10],60);
  return '已标出避礁水路，驶向'+courseTo(s.point,destination)+'。';
}

// Prefer a completely unknown tile close to the ship. Partially mapped tiles come next.
function fillMap(w:World){
  const s=w.ship,r=regions[s.region],cells=w.progress.charts[r.id]?.cells;
  const side=8,cols=Math.ceil(r.width/cellSize),rows=Math.ceil(r.height/cellSize);
  let best:{x:number;y:number;weight:number}|undefined;
  for(let x=0;x<cols;x+=side)for(let y=0;y<rows;y+=side){
    const right=Math.min(x+side,cols),bottom=Math.min(y+side,rows);
    let mapped=0;
    for(let i=x;i<right;i++)for(let j=y;j<bottom;j++)if(cells?.[i+','+j])mapped++;
    if(mapped===(right-x)*(bottom-y))continue;
    const weight=distance(s.point,[(x+right)*cellSize/2,(y+bottom)*cellSize/2])+(mapped?r.width+r.height:0);
    if(!best||weight<best.weight)best={x:x/side,y:y/side,weight};
  }
  if(!best)return '当地海图已绘全。';
  const added=surveyTile(w.progress,r,best.x,best.y,side);
  const tile=String.fromCharCode(65+best.x)+(best.y+1);
  return '补绘'+r.id+' '+tile+' 图幅，新增 '+added+' 格。';
}

export function boardSpecialist(w:World,raft:Place){
  const role=passengerPreview(w,raft);
  if(!role)return '';
  const data=w.ship.voyage.requests??={};
  (data.riders??=[]).push({id:raft.id,port:role.port});
  const detail=role.name==='老水手'?chartSafeLane(w):role.name==='制图师'?fillMap(w):role.detail+'。';
  return role.name+'上船。'+detail;
}

export function passengerGuide(w:World):{point:Point;title:string;path?:Point[]}|undefined{
  const s=w.ship,data=s.voyage.requests;
  if(data?.riders?.some(p=>roles.get(p.id)==='渔夫')){
    const event=s.voyage.passage?.active.filter(e=>e.kind==='cargo'||e.kind==='fisher')
      .sort((a,b)=>distance(a.point,s.point)-distance(b.point,s.point))[0];
    if(event)return {point:event.point,title:'渔夫发现'+passageCatalog[event.kind].name};
  }
  if(data?.lane)return {point:data.lane[1],title:'老水手指路',path:data.lane};
}

export function passengerSummary(w:World){
  const s=w.ship,data=s.voyage.requests;
  if(!data)return '';
  const labels=(data.riders??[]).map(r=>{
    const name=roles.get(r.id);
    if(name==='气象员')return '气象员预报 J';
    return r.port?'商人 → '+r.port+' +3 金':name;
  });
  if(data.ferry&&s.phase!=='port')labels.push('渡客 ×'+data.ferry);
  if(data.job?.kind==='keeper')labels.push('守灯人 → '+data.job.lamp);
  const guide=passengerGuide(w);
  if(guide)labels.push(guide.title+' · '+courseTo(s.point,guide.point));
  return labels.join(' · ');
}

const crossings:Record<string,{quest:string;island:string;seats:number}>={
  北汊水道:{quest:'side-shanmu',island:'杉木坞',seats:1},
  暮色浅滩:{quest:'side-shuangwei',island:'双桅埠',seats:2},
};
export function ferryPlan(w:World,region=w.ship.region){
  const route=crossings[region];
  if(!route||w.progress.quests[route.quest]!=='active')return;
  const remaining=regions[region].places.filter(p=>p.kind==='raft'&&!w.progress.rescued.includes(p.id)).length;
  if(remaining<route.seats)return route;
}

export function ferryOffer(w:World){
  const s=w.ship;
  if(s.phase!=='port')return;
  const route=ferryPlan(w);
  if(!route&&!w.progress.won)return;
  const seats=route?.seats??2,booked=!!s.voyage.requests?.ferry;
  const to=route?'送至'+route.island+'交接可完成支线。':'送往亮灯、友岛或港口可计入印记。';
  return {booked,seats,label:booked?'取消渡客预约':'接渡客 ×'+seats,detail:'出航时占 '+seats+' 舱，照常耗粮，无分数和金币。'+to};
}
export function toggleFerry(w:World){
  const offer=ferryOffer(w);
  if(!offer)return false;
  const data=w.ship.voyage.requests??={};
  if(offer.booked)delete data.ferry;
  else data.ferry=offer.seats;
  w.ship.message=offer.booked?'已取消渡客预约。':'已约好 '+offer.seats+' 名渡客。'+offer.detail;
  return true;
}

export function passengerPayment(w:World,count:number,destination?:string){
  const data=w.ship.voyage.requests;
  const paid=Math.max(0,count-(data?.ferry??0));
  const merchants=destination?data?.riders?.filter(person=>person.port===destination).length??0:0;
  const keeper=data?.job?.kind==='keeper'&&data.job.lamp===destination;
  return {paid,bonus:3*(merchants+Number(keeper))+inletBonus(w)};
}

export function clearPassengers(s:Ship){
  const data=s.voyage.requests;
  if(!data)return;
  delete data.riders;
  delete data.lane;
  delete data.ferry;
  if(data.job?.kind==='keeper')delete data.job;
}

export function validPoint(r:Region,p:Point){
  return Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)&&p[0]>=0&&p[0]<=r.width&&p[1]>=0&&p[1]<=r.height;
}
export function restorePassengers(w:World){
  const s=w.ship,r=regions[s.region],data=s.voyage.requests!;
  if(s.phase==='port'){
    const booked=data.ferry&&ferryOffer(w)?.seats;
    if(booked)s.voyage.requests={ferry:booked};
    else delete s.voyage.requests;
    return;
  }
  if(data.ferry!==1&&data.ferry!==2||data.ferry>s.aboard)delete data.ferry;
  const seats=s.aboard+Number(!!s.voyage.towedSurvivor)-(data.ferry??0);
  const seen=new Set<string>();
  if(Array.isArray(data.riders)){
    data.riders=data.riders.filter(person=>{
      if(!person||!roles.has(person.id)||seen.has(person.id)||!w.progress.rescued.includes(person.id))return false;
      seen.add(person.id);
      if(roles.get(person.id)!=='商人'||!person.port||!ports.has(person.port))delete person.port;
      return true;
    }).slice(0,seats);
  }else delete data.riders;
  if(!Array.isArray(data.lane)||data.lane.length!==2||!data.lane.every(p=>validPoint(r,p))||
    !data.riders?.some(person=>roles.get(person.id)==='老水手'))delete data.lane;
}
