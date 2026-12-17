import { aids } from '../game/campaign.ts';
import { crossSeaUnits, entryInset, headSeaDepth, unitsPerSupply, type headSea } from './head-seas.ts';
import { supplyRate } from './logbook.ts';
import { cruisingSpeed, towingSpeed } from './ship-upgrades.ts';
import type { Ship, World } from './types.ts';

type Band=NonNullable<ReturnType<typeof headSea>>;
export const provisionRate=(s:Ship,offCourse=false)=>{
  const crew=s.phase==='port'?s.voyage.requests?.ferry??0:s.aboard+Number(!!s.voyage.towedSurvivor);
  return supplyRate(crew,offCourse)/10;
};
// The last point must last beyond the crossing. Use the same fractional debt
// and rounding as sail() and the chart's supply projection.
const balance=(s:Ship,cost:number)=>s.supplies-Math.floor(s.used+cost+1e-10);
const result=(points:number)=>points>0?'余 '+points+' 点':'差 '+(1-points)+' 点';

export function entryBudget({ship:s,progress:p}:World,destination:string){
  const units=unitsPerSupply(destination);
  if(!units)return;
  const minimum=headSeaDepth/units;
  const seconds=headSeaDepth/towingSpeed(cruisingSpeed(p),s.voyage);
  const cost=minimum+seconds*provisionRate(s);
  const remaining=balance(s,cost);
  const impossible=balance(s,minimum)<=0;
  const estimate='常速直穿预计耗粮 '+Number(cost.toFixed(1))+' 点（含航时）';
  return {minimum,cost,remaining,impossible,estimate};
}

export function headSeaGuidance({ship:s,progress:p}:World,band:Band,offCourse:boolean){
  const {mouth,remaining,minimum,units}=band;
  const [nx,ny]=mouth.normal,[vx,vy]=s.voyage.velocity??[0,0];
  const speed=towingSpeed(cruisingSpeed(p),s.voyage),rate=provisionRate(s,offCourse);
  const inward=-(vx*nx+vy*ny);
  // A turn, a stopped ship or a retreat has no useful forward ETA.
  const advancing=!s.voyage.turnabout&&inward>=.5;
  const forward=advancing?inward:speed;
  const lateral=advancing?Math.abs(vy*nx-vx*ny):0;
  const movingRate=rate+lateral/crossSeaUnits;
  const out=balance(s,minimum+remaining/forward*movingRate);
  const impossible=balance(s,minimum)<=0;
  const depth=headSeaDepth-remaining+entryInset;
  const across=Math.abs((s.point[0]-mouth.point[0])*ny-(s.point[1]-mouth.point[1])*nx);
  const backCost=Math.hypot(depth,across)/speed*rate+across/crossSeaUnits;
  const back=balance(s,backCost);
  // Project one more second along the current track. The distance back cannot
  // grow faster than our speed, and all sideways drift may need undoing.
  const consumption=forward/units+movingRate;
  const returnGrowth=Math.hypot(forward,lateral)*rate/speed+lateral/crossSeaUnits;
  const margin=s.supplies-s.used-backCost-1;
  const turnBy=Math.floor(margin/(consumption+returnGrowth)-aids.aboutFace.duration/1000);
  const returning=!!s.voyage.turnabout||inward<=-.5;
  const safe=turnBy>=remaining/forward?'预计可穿越':
    turnBy<=0?'预计可穿越，返航余量不足':'如需返航，约 '+turnBy+' 秒内掉头';
  const turn=s.voyage.turnabout?'正在掉头':returning?'正往航口':
    out>0?safe:back<=0?'返航也可能断粮':turnBy<=0?'建议立即掉头':'最迟约 '+turnBy+' 秒后掉头';
  const forecast=(advancing?'当前航迹':'常速直穿')+'出浪'+result(out);
  const detail='常速返至航口'+result(back);
  const text='逆浪还剩 '+Math.ceil(remaining)+' 单位 · 直穿另耗约 '+Math.ceil(minimum*10)/10+' 点'+
    '\n'+forecast+' · '+detail+
    '\n'+(impossible?'无法穿越 · ':out<=0?'预计断粮 · ':'')+turn;
  return {text,short:out<=0,returning};
}
