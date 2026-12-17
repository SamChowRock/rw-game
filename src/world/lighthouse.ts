import { actionRadius, distance, regions, routeDistance, routeRadius, segmentFraction, sight, village, westBayLamp, withinLane } from './atlas.ts';
import { bearingDegrees, compassName } from './labels.ts';
import { shipLimit } from './ship-upgrades.ts';
import type { Point, Progress, Region, TideGate, World } from './types.ts';

// Each exit trunk runs from the shared junction to one mouth. Only lit
// trunks in the same sea can form a through route.
export const linkedLaneWidth=45;
export function linkedTrunks(region:Region,lights:Progress['lights']) {
  const trunks=region.exits.flatMap(exit=>{
    if(exit.id==='引航水道'||!lights[exit.id])return [];
    const lane=region.routes.find(route=>route.at(-1)===exit.point);
    return lane?[{id:exit.id,lane}]:[];
  });
  return trunks.length>=2?trunks:[];
}

export function onLinkedLane(w:World) {
  return linkedTrunks(regions[w.ship.region],w.progress.lights)
    .some(trunk=>withinLane(w.ship.point,trunk.lane,linkedLaneWidth));
}

export function answeringLights(w:World,id:string) {
  const answers:string[]=[];
  for(const region of Object.values(regions)){
    if(!region.exits.some(exit=>exit.id===id))continue;
    for(const trunk of linkedTrunks(region,w.progress.lights)){
      if(trunk.id!==id)answers.push(trunk.id);
    }
  }
  return answers;
}

export const lampHints:Readonly<Partial<Record<string,string>>>={
  北风灯:'白桩水道亮了。从北汊水道一侧的灯湾循白桩出峡，通潮时可直达潮门湾东航道。',
  归帆灯:'礁尖后有红桩反光。沿桩绕过礁尖，留意桩间的白浪。',
  望星灯:'两只星标一只闪一下，一只闪两下。驶近各取一条方位线。',
  月轮灯:'灯下亮起一道弯月形的浪纹。顺着箭纹入流，船会随水绕弯。',
};
const discoveries=[
  {mark:'红桩潮门',lead:'归帆灯的红桩间藏着另一处航口。'},
  {mark:'守望水船',lead:'望星灯旁有两只会指路的星标。'},
  {mark:'月弧流',lead:'月轮灯亮起时，弯月形的浪会带船走。'},
];
function nextLead(p:Progress,mark:string){
  const start=discoveries.findIndex(d=>d.mark===mark);
  for(let i=1;i<discoveries.length;i++){
    const next=discoveries[(start+i)%discoveries.length];
    if(!Object.values(p.charts).some(chart=>chart.places.includes(next.mark)))return '　'+next.lead;
  }
  return '';
}
export function recordLampMark(w:World,region:string,id:string) {
  const chart=w.progress.charts[region];
  if(!chart||chart.places.includes(id))return false;
  chart.places.push(id);
  return true;
}
export function litTideGate(region:Region,lights?:Progress['lights']){
  const gate=region.tideGate;
  return gate&&lights?.[gate.mouth.id]?gate:undefined;
}
export function gateTide(ms:number) {
  const phase=ms%16000;
  return {open:phase<8000,seconds:Math.ceil((phase<8000?8000-phase:16000-phase)/1000)};
}
export function recordTideGate(w:World,from:string,gate:TideGate) {
  const id=gate.mark.id,fresh=recordLampMark(w,from,id);
  recordLampMark(w,w.ship.region,id);
  w.ship.message+=' '+id+(fresh?'已记入两岸海图。':'已通过。');
  if(fresh&&id==='红桩潮门')w.ship.message+=nextLead(w.progress,id);
}
export const moonWidth=22,moonSpeed=9;
export function offRoute(r:Region,p:Point,lights?:Progress['lights']){
  if(routeDistance(r,p)<=routeRadius)return false;
  if(r.moonStream&&lights?.['月轮灯']&&withinLane(p,r.moonStream.lane,moonWidth))return false;
  const gate=litTideGate(r,lights);
  if(gate&&withinLane(p,gate.lane,gate.mouth.halfWidth))return false;
  return true;
}

export function moonCurrent(w:World):Point|undefined {
  const s=w.ship,stream=regions[s.region].moonStream;
  if(!stream||!w.progress.lights['月轮灯']||distance(s.point,stream.bend.point)>300)return;
  let gap=moonWidth,velocity:Point|undefined;
  for(let i=1;i<stream.lane.length;i++){
    const a=stream.lane[i-1],b=stream.lane[i],dx=b[0]-a[0],dy=b[1]-a[1];
    const t=segmentFraction(s.point,a,b);
    const d=Math.hypot(s.point[0]-a[0]-t*dx,s.point[1]-a[1]-t*dy);
    if(d>gap)continue;
    const speed=moonSpeed/Math.hypot(dx,dy);
    velocity=[dx*speed,dy*speed];gap=d;
  }
  return velocity;
}

export function starWaterOffer(w:World) {
  const s=w.ship,site=regions[s.region].starFix?.boat;
  if(s.phase!=='sailing'||!site||!w.progress.lights['望星灯']||distance(s.point,site.point)>28||
    !w.progress.charts[s.region]?.places.includes(site.id))return;
  const amount=s.voyage.starWaterTaken?0:Math.min(8,shipLimit(w,'supplies')-s.supplies);
  return {amount,label:amount?'接取淡水 +'+amount:s.voyage.starWaterTaken?'本航次已取水':'补给已满'};
}
export function takeStarWater(w:World) {
  const offer=starWaterOffer(w);
  if(!offer?.amount)return false;
  const s=w.ship;
  s.supplies+=offer.amount;s.voyage.starWaterTaken=true;
  s.message='守望水船送来 '+offer.amount+' 点补给。下一航次可再来取水。';
  return true;
}

// These marks require the ship itself. Binoculars and distant survey actions only chart the water.
export function observeLampWaters(w:World) {
  const {ship:s,progress:p}=w,r=regions[s.region];
  const stars=r.starFix;
  if(stars&&p.lights['望星灯']){
    const known=p.charts[r.id]?.places;
    if(known){
      for(const buoy of stars.buoys){
        if(distance(s.point,buoy.point)<=24&&recordLampMark(w,r.id,buoy.id)){
          s.message=stars.buoys.every(b=>known.includes(b.id))?'两条方位线已经相交。驶向交点，寻找水船。':
            '已从'+buoy.name+'取到方位。另一只星标还在闪。';
        }
      }
      if(distance(s.point,stars.boat.point)<=28&&stars.buoys.every(b=>known.includes(b.id))&&recordLampMark(w,r.id,stars.boat.id)){
        s.message='找到守望水船！靠近可发信接取淡水，位置已记入海图。'+nextLead(p,stars.boat.id);
      }
    }
  }
  const moon=r.moonStream;
  if(moon&&p.lights['月轮灯']&&distance(s.point,moon.bend.point)<=moonWidth&&recordLampMark(w,r.id,moon.bend.id))
    s.message='已驶过月弧流的弯心。流向记入海图，下次经过仍可乘流。'+nextLead(p,moon.bend.id);
}

export function lampWaterCue(w:World):string {
  const s=w.ship,r=regions[s.region],p=w.progress,gate=litTideGate(r,p.lights);
  const keeper=s.voyage.keeper;
  if(s.phase==='sailing'&&s.region===village&&keeper){
    const elapsed=s.voyage.ms-keeper.since;
    if(keeper.stage==='atLamp')return elapsed<6000?'守灯人登上灯台，朝你的船回了两闪。「一路顺风！」':'';
    const lit=p.lights[westBayLamp.id],gap=distance(s.point,westBayLamp.point);
    if(gap<=actionRadius)return lit?'守灯人放下绳梯。「按空格交接，我到家了。」':
      '守灯人扶住灯钩。「稳住，等指针进绿区就按空格！」';
    if(gap<=sight)return s.cruise?'守灯人指向浮标。轻按方向键接管巡航，靠近浮标再松舵。':
      '守灯人指向浮标。「湾口灯就在那儿，进了浮标圈就松舵。」';
    const direction=compassName(bearingDegrees(s.point,westBayLamp.point));
    if(elapsed<8000)return lit?'守灯人指向'+direction+'方。「湾口灯还亮着，捎我回去接班吧。」':
      '守灯人指向'+direction+'方。「捎我到湾口灯吧。灯一亮，哨岛就会收住齐射。」';
    return '守灯人指路 · 湾口灯在'+direction+'方';
  }
  if(gate&&withinLane(s.point,gate.lane,sight)){
    const tide=gateTide(s.voyage.ms);
    return gate.mark.name+(tide.open?' · 白浪已分开，沿桩穿往'+gate.mouth.to+'（余 '+tide.seconds+' 秒）':
      ' · 横浪封口，'+tide.seconds+' 秒后通潮。可在桩内等潮。');
  }
  const stars=r.starFix;
  if(stars&&p.lights['望星灯']&&[...stars.buoys,stars.boat].some(b=>distance(s.point,b.point)<=sight)){
    const known=p.charts[r.id]?.places??[];
    if(known.includes(stars.boat.id))return '守望水船 · 驶近蓝篷船可取淡水，每航次一份。';
    const fixes=stars.buoys.filter(b=>known.includes(b.id)).length;
    return fixes===2?'望星灯 · 两条方位线已经相交，朝交点驶近。':'望星灯 · 已取 '+fixes+'/2 条方位线，驶近'+(fixes?stars.buoys.find(b=>!known.includes(b.id))!.name:'一闪和双闪的星标')+'。';
  }
  const moon=r.moonStream;
  if(moon&&p.lights['月轮灯']&&moon.lane.some(pt=>distance(s.point,pt)<=sight))
    return moonCurrent(w)?'正在乘月弧流 · 水流每秒推船 9 单位。可随时横切出流。':'月轮灯 · 向弯月形的浪纹掌舵，顺着箭纹乘流。';
  return '';
}
