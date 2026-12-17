import { actionRadius, distance, openWater, regions, sight } from './atlas.ts';
import { canSeeAtSea } from './daylight.ts';
import { shipLimit } from './ship-upgrades.ts';
import { rewardPickup } from './turnabout.ts';
import type { Point, World } from './types.ts';

interface Report {
  region:string; port:string; title:string; person:string; bonus:number;
  notice:string; marks:{point:Point;clue:string}[]; target:Point; reply:string;
}

// One fixed incident per sea group. The locations are deliberately NOT places:
// the report must never survey a hidden raft or give the autopilot a shortcut.
export const inletReports:Report[]=[
  {region:'潮门湾',port:'南帆港',title:'两面来风',person:'补帆匠',bonus:3,
    notice:'南帆港西边，一块红帆布挂在小岛背面。从港口向西北走，留意白线南侧的蓝白浮标。',
    marks:[{point:[1300,1600],clue:'断绳往南漂。东西两边都能绕过小岛，在岛南会合。'}],
    target:[1300,1935],reply:'两头都有风！从东边的大口子绕回去，宽敞些。'},
  {region:'松门峡',port:'松门港',title:'松枝上的铃',person:'采松人',bonus:5,
    notice:'松门港西北有人听见铃声。向北出港，在岸炮以南找带松枝的浮标。',
    marks:[{point:[980,1040],clue:'往西走，穿过两岛间的横水道，找第二只蓝白浮标。'},
      {point:[533,1060],clue:'南侧是一道长钩。绕过西头向南，进湾后折向东。'}],
    target:[685,1390],reply:'东头是死路。先向西开出湾，再向北绕。'},
  {region:'蓝瓷海',port:'瓷湾港',title:'裂开的瓷罐',person:'窑工',bonus:4,
    notice:'瓷湾港东南有三道平行长岸。先向北绕出港池，再去东南找漂着碎瓷的浮标。',
    marks:[{point:[1490,1530],clue:'贴着第一道长岸的西边向南走，绕过西南角再往东。'},
      {point:[1550,1880],clue:'看两道长岸之间的缝！朝东北找挥手的人。'}],
    target:[1850,1705],reply:'两边礁岸都很长，沿原路向西南出去。'},
  {region:'珍珠浅湾',port:'采珠港',title:'潜水绳尽头',person:'采珠人',bonus:5,
    notice:'采珠港以南的绳浮子少了一串。沿航道南下，在西南方找蓝白浮标。',
    marks:[{point:[1040,1040],clue:'绳子绕进了环礁。先朝西南，从南边缺口进。'},
      {point:[730,1140],clue:'中间还有小岛。从小岛东边向北，沿绳进内湾。'},
      {point:[685,875],clue:'绳子快到头了，朝西北找人，别靠近西北的黑帆。'}],
    target:[600,665],reply:'沿小岛东岸向南，原来的绳浮子能带你回去。'},
];
export const markRadius=65;
const reportFor=(id?:string)=>inletReports.find(item=>item.region===id);
export function localReport(w:World){
  const {ship:s,progress:p}=w;
  if(!p.tutorial||!['port','sailing','ashore','moored'].includes(s.phase)||p.inletRescues?.includes(s.region))return;
  return reportFor(s.region);
}
export function activeReport(w:World){
  return w.ship.inlet&&reportFor(w.ship.inlet.id);
}
export function acceptInlet(w:World){
  const report=localReport(w),s=w.ship;
  if(!report||s.inlet)return false;
  s.inlet={id:report.region};
  advanceInlet(w);
  s.message='已接搜救「'+report.title+'」。留一个空舱，按 M 查看蓝白浮标。';
  return true;
}
export function cancelInlet(w:World){
  const s=w.ship;
  if(!s.inlet||s.inlet.aboard||s.phase==='lost')return false;
  delete s.inlet;
  s.message='已撤下搜救线索。回到当地海区按 J 可重新接报。';
  return true;
}
export function inletVisible(w:World,point:Point){
  const s=w.ship;
  return distance(s.point,point)<=sight&&openWater(regions[s.region],s.point,point)&&canSeeAtSea(w,point);
}
export function inletReady(w:World){
  const s=w.ship,report=activeReport(w);
  return !!report&&s.phase==='sailing'&&!s.inlet?.aboard&&s.region===report.region&&
    s.aboard<shipLimit(w,'berths')&&distance(s.point,report.target)<=actionRadius&&inletVisible(w,report.target);
}
export function rescueInlet(w:World){
  if(!inletReady(w))return false;
  const s=w.ship,report=activeReport(w)!;
  s.inlet!.aboard=true;
  s.aboard++;
  if(s.voyage.log)s.voyage.log.rescued++;
  s.message='接起了'+report.person+'。“'+report.reply+'” 送到灯塔、友岛或正式港，另得 '+report.bonus+' 金币。';
  rewardPickup(s);
  return true;
}

// The ship can find a survivor before reading every clue. Keep the marks
// useful in reverse when ferrying the passenger back out of a hidden bay.
export function advanceInlet(w:World){
  const s=w.ship,job=s.inlet;
  if(!job||job.id!==s.region||s.phase!=='sailing')return;
  const report=activeReport(w);
  if(!report)return;
  const index=(job.trail??0)-(job.aboard?1:0),mark=report.marks[index];
  if(mark&&distance(s.point,mark.point)<=markRadius&&openWater(regions[s.region],s.point,mark.point)){
    job.trail=index+(job.aboard?0:1);
  }
}
export function inletSignal(w:World){
  const s=w.ship,job=s.inlet,report=activeReport(w);
  if(!job||report?.region!==s.region)return;
  if(!job.aboard&&inletVisible(w,report.target))return {kind:'survivor',point:report.target,label:report.person} as const;
  const index=(job.trail??0)-(job.aboard?1:0),mark=report.marks[index];
  if(mark)return {kind:'mark',point:mark.point,label:(job.aboard?'回程浮标':'线索浮标')+' '+(index+1)} as const;
}
export function inletBonus(w:World){
  return w.ship.inlet?.aboard&&w.ship.aboard>0?activeReport(w)?.bonus??0:0;
}
const receipt=(id:string)=>'inlet/'+id;
export function completeInlet(w:World){
  const s=w.ship;
  if(!s.inlet?.aboard||!inletBonus(w))return;
  (w.progress.inletRescues??=[]).push(s.inlet.id);
  s.credited.push(receipt(s.inlet.id));
  delete s.inlet;
}
export function restoreInlet(w:World,merged=false){
  const {ship:s,progress:p}=w;
  const done=Array.isArray(p.inletRescues)?[...new Set(p.inletRescues.filter(id=>reportFor(id)))]:[];
  if(done.length)p.inletRescues=done;
  else delete p.inletRescues;
  if(merged)for(const id of done){
    if(s.credited.includes(receipt(id)))continue;
    // The island predates this delivery. Carry its fare and bonus once, not
    // a second copy of the passenger on an older deck.
    s.coins+=1+reportFor(id)!.bonus;
    s.credited.push(receipt(id));
    if(s.inlet?.id===id&&s.inlet.aboard&&s.aboard)s.aboard--;
  }
  const job=s.inlet,report=activeReport(w);
  if(!job||!report||done.includes(job.id)||s.phase==='setup'||!p.tutorial){delete s.inlet;return;}
  const passengers=s.voyage.requests;
  const occupied=(passengers?.ferry??0)+Math.max(0,(passengers?.riders?.length??0)-Number(!!s.voyage.towedSurvivor))+
    Number(passengers?.job?.kind==='keeper')+Number(s.voyage.keeper?.stage==='aboard');
  const aboard=job.aboard===true&&s.aboard>occupied&&s.phase!=='port';
  s.inlet={id:job.id};
  if(aboard)s.inlet.aboard=true;
  if(job.trail!==undefined&&Number.isInteger(job.trail)&&job.trail>=0&&job.trail<=report.marks.length)s.inlet.trail=job.trail;
}
