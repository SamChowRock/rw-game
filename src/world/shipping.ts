import { hasSailed } from './head-seas.ts';
import { worldItems, type WorldItem } from '../game/campaign.ts';
import { regions, village } from './atlas.ts';
import { validItinerary } from './itineraries.ts';
import type { Progress, World } from './types.ts';

export interface ShippingState {
  claimed:string[];
  sail?:string;
  route?:{quest:string;plan:string};
}
interface Festival {
  group:string;
  name:string;
  color:string;
  special:{name:string;items:WorldItem[];price:number};
}
const festivalsByGroup:Festival[]=[
  {group:'内湾诸港',name:'潮门青帆',color:'#3bdbb1',special:{name:'渡口急递包',items:['sailfish','dolphin'],price:5}},
  {group:'北岸峡湾',name:'雪松银帆',color:'#c7eaff',special:{name:'破冰船具包',items:['turtle','breaker'],price:4}},
  {group:'东部外海',name:'雷云紫帆',color:'#c29bff',special:{name:'远洋护航包',items:['waterBag','net'],price:6}},
  {group:'南部群岛',name:'珊瑚红帆',color:'#ff826d',special:{name:'赶风灯手包',items:['windlass','ray'],price:7}},
];

// An inter-district beacon serves both districts. The global register counts
// the through passage once, even though it has two lighthouse bays.
const seas=Object.values(regions).filter(r=>r.id!==village);
const routes=seas.map(r=>({sea:r.id,group:r.group,ids:r.exits.filter(e=>e.to!==village).map(e=>e.id)}));
const allLights=[...new Set(routes.flatMap(r=>r.ids))];
const districts=festivalsByGroup.map(f=>({...f,
  ids:[...new Set(routes.filter(r=>r.group===f.group).flatMap(r=>r.ids))],
}));
function service(p:Progress,ids:string[]){
  const lit=ids.filter(id=>p.lights[id]).length;
  return {lit,total:ids.length,open:lit>0&&lit===ids.length};
}
export function seaShipping(p:Progress,id:string){
  const r=routes.find(r=>r.sea===id),group=r?.group??'西湾';
  const offer=districts.find(d=>d.group===group)?.special;
  const special=offer?{name:offer.name,price:offer.price,contents:offer.items.map(i=>worldItems[i].name+' ×1').join('、')}:undefined;
  return {...service(p,r?.ids??[]),group,special};
}
export function festivals(p:Progress){
  return districts.map(({group,name,color,ids})=>({group,name,color,...service(p,ids),
    claimed:!!p.trade?.claimed.includes(group),equipped:p.trade?.sail===group}));
}
// Only report a change caused by the beacon just lit. A border light can
// start two festivals at once, including one on the opposite shore.
export function shippingNews(p:Progress,sea:string,id:string){
  const opened=districts.filter(f=>f.ids.includes(id)&&service(p,f.ids).open);
  if(opened.length)return opened.map(f=>f.group).join('、')+'通航庆典开始，回港可领'+opened.map(f=>f.name).join('、')+'。';
  const local=seaShipping(p,sea);
  if(local.open)return sea+'全亮，本地正式港已上架「'+local.special!.name+'」。';
  return local.lit===2?'商船开始沿联灯航道往来。':'两岸的邮船开始往返了。';
}
export function shippingReport(p:Progress){
  const tally=routes.map(r=>service(p,r.ids));
  const count=service(p,allLights);
  return {routes:count.lit,links:tally.filter(r=>r.lit>=2).length,seas:tally.filter(r=>r.open).length,
    groups:festivals(p).filter(f=>f.open).length,restored:count.open&&seas.every(r=>hasSailed(p,r.id))};
}
export function restoreShipping(p:Progress,raw:unknown){
  delete p.trade;
  if(!raw||typeof raw!=='object')return;
  const data=raw as Partial<ShippingState>;
  const claimed=festivals(p).filter(f=>f.open&&Array.isArray(data.claimed)&&data.claimed.includes(f.group)).map(f=>f.group);
  const route=validItinerary(p,data.route);
  if(!claimed.length&&!route)return;
  p.trade={claimed};
  if(data.sail&&claimed.includes(data.sail))p.trade.sail=data.sail;
  if(route)p.trade.route=route;
}
function atPort(w:World){
  const s=w.ship;
  return s.phase==='port'&&regions[s.region].places.some(site=>site.kind==='port'&&site.id===s.berth);
}
export function buySpecial(w:World){
  const {ship:s,progress:p}=w;
  if(!atPort(w))return false;
  const sea=seaShipping(p,s.region);
  const offer=districts.find(d=>d.group===sea.group)?.special;
  if(!sea.open||!offer)return false;
  if(s.coins<offer.price){s.message='还差 '+(offer.price-s.coins)+' 金币。';return false;}
  if(offer.items.some(id=>s.inventory[id]>=Number.MAX_SAFE_INTEGER)){s.message='船具库存已满。';return false;}
  s.coins-=offer.price;
  for(const id of offer.items)s.inventory[id]++;
  s.message='支付 '+offer.price+' 金币，打开「'+offer.name+'」，获得'+sea.special!.contents+'。';
  return true;
}
export function claimSail(w:World,group:string){
  const f=festivals(w.progress).find(f=>f.group===group);
  if(!f?.open||f.claimed||!atPort(w))return false;
  const trade=w.progress.trade??={claimed:[]};
  trade.claimed.push(group);
  trade.sail=group;
  w.ship.message=group+'的灯塔全部亮起，港口升旗庆祝！已领到并升起「'+f.name+'」。';
  return true;
}
export function equippedSail(p:Progress){
  const sail=p.trade?.sail;
  return sail?districts.find(d=>d.group===sail):undefined;
}
export function equipSail(w:World,group:string|null){
  const trade=w.progress.trade;
  if(!trade||!atPort(w)||group===(trade.sail??null))return false;
  if(group===null){
    delete trade.sail;
    w.ship.message='已换回原来的白帆。';
    return true;
  }
  const f=festivals(w.progress).find(f=>f.group===group);
  if(!f?.open||!f.claimed)return false;
  trade.sail=group;
  w.ship.message='已升起「'+f.name+'」。';
  return true;
}
