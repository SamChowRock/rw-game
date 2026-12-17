import { aids } from '../game/campaign.ts';
import { distance, portLocation, regions } from './atlas.ts';
import { crossSeaUnits, entryInset, headSeaCost, headSeaDepth, headSeaProgress, unitsPerSupply } from './head-seas.ts';
import { dangerousSeaClearance } from './outer-chapters.ts';
import { cruisingSpeed, towingSpeed } from './ship-upgrades.ts';
import { provisionRate } from './wave-budget.ts';
import type { Exit, Point, Progress, Ship, World } from './types.ts';

export interface WaveTrial {
  sea:string;
  stage:'outbound'|'sampling'|'return';
  depth:number;
}
export interface WaveReceipt {sea:string;depth:number;coins:number}
export interface WaveMission {port:string;gate:string;sea:string;tip:string}
export const waveMissions:WaveMission[]=[
  {port:'霜桥港',gate:'裂冰灯',sea:'裂冰峡',tip:'沿白线向北进峡，留意冰壁炮台的红圈。'},
  {port:'燕尾渡',gate:'黑旗灯',sea:'黑帆海峡',tip:'先点黑旗灯，过峡后留意黑帆夹击。'},
  {port:'珊瑚港',gate:'浪齿灯',sea:'碎浪群礁',tip:'深测时沿白线绕开齿礁，转向前先探礁。'},
  {port:'燕尾渡',gate:'雷鸣灯',sea:'长雷洋',tip:'雷区常年暴雨，返程过峡也可能遇浪。'},
  {port:'弦月渡',gate:'帆羽灯',sea:'回风海',tip:'过峡后随风带修舵，横漂也要耗粮。'},
];
export const waveLines=[
  {name:'浅测',depth:180,coins:2},
  {name:'中测',depth:360,coins:4},
  {name:'深测',depth:540,coins:6},
];
const lastDepth=waveLines.at(-1)!.depth;
export const missionFor=(sea?:string)=>waveMissions.find(m=>m.sea===sea);
const lineFor=(depth?:number)=>waveLines.find(l=>l.depth===depth);
const value=(depth?:number)=>lineFor(depth)?.coins??0;
export const waveBonus=(p:Progress,sea:string,depth:number)=>
  Math.max(0,value(depth)-value(p.waveRecords?.[sea]));

export function acceptWaveTrial(w:World,sea:string){
  const {ship:s,progress:p}=w,m=missionFor(sea);
  if(!m||s.phase!=='port'||s.berth!==m.port||s.waveTrial||p.waveRecords?.[sea]===lastDepth||
    !dangerousSeaClearance(p,sea)?.cleared)return false;
  s.waveTrial={sea,stage:'outbound',depth:0};
  s.message='已接逆浪试航。沿白线走'+m.gate+'进'+sea+'，测到紫白线后从原航口折返。';
  return true;
}

export function cancelWaveTrial({ship:s}:World){
  if(!s.waveTrial||s.phase==='lost')return false;
  delete s.waveTrial;
  s.message='已撤下试航。已交付的记录保留，回出发港可重新接取。';
  return true;
}

export function resetWaveTrial({ship:s}:World){
  if(s.waveTrial)s.waveTrial={sea:s.waveTrial.sea,stage:'outbound',depth:0};
}

// Runs only after a real crossing has survived the passage and entry damage.
// Reaching a gate, opening its warning or declining entry never starts a sample.
export function crossWaveTrial(w:World,exit:Exit){
  const s=w.ship,job=s.waveTrial;
  if(!job||job.stage==='return')return;
  const m=missionFor(job.sea)!;
  if(job.stage==='sampling'){
    if(exit.id===m.gate&&job.depth>0&&waveBonus(w.progress,m.sea,job.depth)>0){
      job.stage='return';
      s.message+=' 已带回 '+job.depth+' 单位测浪记录，回'+m.port+'交付。';
    }else{
      s.message+=exit.id!==m.gate?' 试航须原口折返。':job.depth?' 未超过原纪录，可重新进浪。':' 未到第一道测线，可重新进浪。';
      resetWaveTrial(w);
    }
  }else if(exit.id===m.gate&&exit.to===m.sea){
    job.stage='sampling';
    s.message+=' 逆浪试航开始。测到紫白线后从'+m.gate+'折返。';
  }
}

export function measureWaves(w:World,mouth:Exit){
  const s=w.ship,job=s.waveTrial;
  if(job?.stage!=='sampling'||s.region!==job.sea||mouth.id!==missionFor(job.sea)?.gate)return;
  const depth=headSeaProgress(mouth,s.point);
  if(depth>=headSeaDepth){
    resetWaveTrial(w);
    s.message+=' 已直穿浪区，试航需下次从原航口折返。';
    return;
  }
  // The line spans the wave front. Lateral movement costs provisions but
  // does not increase the reading. Turning back never erases a deeper sample.
  for(const line of waveLines){
    if(depth<line.depth||job.depth>=line.depth)continue;
    job.depth=line.depth;
    const coins=waveBonus(w.progress,job.sea,job.depth);
    s.message=line.name+'完成 · '+line.depth+' 单位。'+(coins?
      '从原航口折返，回港可领 '+coins+' 金币。':'尚未超过上次记录。');
  }
}

export function deliverWaves(w:World,port:string){
  const {ship:s,progress:p}=w,job=s.waveTrial;
  if(job?.stage!=='return'||missionFor(job.sea)?.port!==port)return '';
  const {sea,depth}=job,coins=waveBonus(p,sea,depth);
  delete s.waveTrial;
  if(!coins)return '';
  (p.waveRecords??={})[sea]=depth;
  s.coins+=coins;
  if(s.settlement)s.settlement.waveReceipt={sea,depth,coins};
  return '逆浪试航 · '+sea+' '+depth+' 单位记录已交付，获得 '+coins+' 金币。';
}

// A gate's normal defines depth, not a safe sailing direction. Put the
// recommended crossing on the actual white lane, away from islands and reefs.
function linePoint(m:WaveMission,depth:number):Point{
  const r=regions[m.sea],mouth=r.exits.find(e=>e.id===m.gate)!;
  const branch=r.routes.find(lane=>distance(lane.at(-1)!,mouth.point)<.01)!;
  const [nx,ny]=mouth.normal,[x,y]=mouth.point;
  for(let i=branch.length-1;i>0;i--){
    const a=branch[i],b=branch[i-1],before=headSeaProgress(mouth,a),after=headSeaProgress(mouth,b);
    if(after<depth)continue;
    const t=(depth-before)/(after-before);
    return [nx?x-nx*(entryInset+depth):a[0]+(b[0]-a[0])*t,ny?y-ny*(entryInset+depth):a[1]+(b[1]-a[1])*t];
  }
  return [x-nx*(entryInset+depth),y-ny*(entryInset+depth)];
}

interface TrialTarget {
  kind:'mouth'|'line'|'return'|'port';label:string;point:Point;normal:Point;level:number;
}

export function returningToMouth(s:Ship,[nx,ny]:Point){
  // A turn can finish before the ship's forward inertia has dissipated.
  const bow=nx*Math.cos(s.heading)+ny*Math.sin(s.heading);
  const [vx,vy]=s.voyage.velocity??[0,0];
  return !!s.voyage.turnabout||bow>.5||vx*nx+vy*ny>.5;
}

export function trialTarget(w:World):TrialTarget|undefined{
  const s=w.ship,job=s.waveTrial;
  if(!job||s.phase==='lost')return;
  const m=missionFor(job.sea)!;
  const exit=regions[s.region].exits.find(e=>e.id===m.gate);
  if(!exit)return;
  const {point,normal}=exit;
  if(job.stage!=='sampling'){
    if(exit.to!==job.sea)return;
    return job.stage==='return'?
      {kind:'port',label:'交回 · '+m.port,point:portLocation(m.port).place.point,normal,level:0}:
      {kind:'mouth',label:'试航 · '+m.gate,point,normal,level:0};
  }
  if(s.region!==job.sea||s.voyage.headSea!==m.gate)return;
  const inbound=returningToMouth(s,normal);
  const next=waveLines.findIndex(l=>l.depth>Math.max(job.depth,w.progress.waveRecords?.[job.sea]??0));
  if(next<0||inbound||trialReturnEstimate(w,m).remaining<=2)return {kind:'return',label:'返航 · '+m.gate,point,normal,level:0};
  const {name,depth}=waveLines[next];
  return {kind:'line',label:name+' · '+depth,point:linePoint(m,depth),normal,level:next+1};
}

// The port and gate are both branches of the same charted trunk.
function shoreDistance(m:WaveMission){
  const {region,place}=portLocation(m.port),r=regions[region];
  const gate=r.exits.find(e=>e.id===m.gate)!;
  const branch=(end:Point)=>{
    const lane=r.routes.find(l=>distance(l.at(-1)!,end)<.01)!;
    return lane.reduce((sum,q,i)=>i?sum+distance(q,lane[i-1]):0,0);
  };
  return branch(place.point)+branch(gate.point);
}

function projection(w:World,length:number,waveCost:number,turn:boolean){
  const {ship:s}=w;
  const seconds=length/towingSpeed(cruisingSpeed(w.progress),s.voyage)+(turn?aids.aboutFace.duration/1000:0);
  const cost=waveCost+seconds*provisionRate(s);
  const remaining=s.supplies-Math.floor(s.used+cost+1e-10);
  return {cost,remaining,shortage:remaining<=0};
}

function legToMouth(mouth:Exit,point:Point){
  const [nx,ny]=mouth.normal,dx=point[0]-mouth.point[0],dy=point[1]-mouth.point[1];
  return {length:Math.hypot(dx,dy),lateral:Math.abs(dx*ny-dy*nx)/crossSeaUnits};
}

// Estimate at cruise speed with the charted detour and both lateral legs.
// The outward leg with the waves is free of the inward depth cost.
export function wavePlan(w:World,m:WaveMission,atMouth=false){
  const shore=shoreDistance(m),mouth=regions[m.sea].exits.find(e=>e.id===m.gate)!;
  return waveLines.map(line=>{
    const {depth}=line,leg=legToMouth(mouth,linePoint(m,depth));
    const length=shore*(atMouth?1:2)+leg.length*2;
    const budget=projection(w,length,depth/unitsPerSupply(m.sea)+2*leg.lateral,true);
    return {...line,...budget,bonus:waveBonus(w.progress,m.sea,depth)};
  });
}

export function trialReturnEstimate(w:World,m:WaveMission,next?:Point){
  const s=w.ship,mouth=regions[m.sea].exits.find(e=>e.id===m.gate)!;
  const leg=legToMouth(mouth,next??s.point);
  const approach=next?headSeaCost(mouth,unitsPerSupply(m.sea),s.point,next):0;
  const length=leg.length+shoreDistance(m)+(next?distance(s.point,next):0);
  return projection(w,length,approach+leg.lateral,!returningToMouth(s,mouth.normal));
}

export function waveRecordCredit(current:Progress,prior:Progress){
  return waveMissions.reduce((sum,m)=>sum+waveBonus(prior,m.sea,current.waveRecords?.[m.sea]??0),0);
}

export function restoreWaveTrial(w:World){
  const {ship:s,progress:p}=w,records=p.waveRecords,job=s.waveTrial;
  delete p.waveRecords;
  delete s.waveTrial;
  const recorded=(m:WaveMission)=>dangerousSeaClearance(p,m.sea)?.cleared&&
    p.visited.includes(m.sea)&&p.crossings.includes(m.gate);
  for(const m of waveMissions){
    const line=lineFor(records?.[m.sea]);
    if(line&&recorded(m))(p.waveRecords??={})[m.sea]=line.depth;
  }
  const receipt=s.settlement?.waveReceipt;
  if(receipt&&s.settlement&&(!lineFor(receipt.depth)||receipt.depth!==p.waveRecords?.[receipt.sea]||
    missionFor(receipt.sea)?.port!==s.berth||![2,4,6].includes(receipt.coins)||receipt.coins>value(receipt.depth))){
    delete s.settlement.waveReceipt;
  }
  const m=missionFor(job?.sea);
  if(!job||!m||s.phase==='setup'||!dangerousSeaClearance(p,m.sea)?.cleared||p.waveRecords?.[m.sea]===lastDepth)return;
  if(job.stage==='outbound'&&job.depth===0)s.waveTrial={sea:m.sea,stage:'outbound',depth:0};
  // Port and island saves never contain an active wave front. A completed
  // return is settled before the home port is saved, so cannot be pending there.
  if(job.stage==='return'&&recorded(m)&&s.berth!==m.port&&waveBonus(p,m.sea,job.depth)>0)
    s.waveTrial={sea:m.sea,stage:'return',depth:job.depth};
}
