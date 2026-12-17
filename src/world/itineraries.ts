import { hasSailed } from './head-seas.ts';
import { distance, lampBranch, regions, village } from './atlas.ts';
import type { Exit, Point, Progress, Region, World } from './types.ts';

interface Itinerary {
  quest:string;
  port:string;
  approach:string[];
  choices:[Branch,Branch];
  onward?:string[];
}
interface Branch {name:string; via:string[]; tip:string}

// These are directions to a collection desk, not additional quest objectives.
// Each alternative starts at the same fork and rejoins at the same sea.
const itineraries:Itinerary[]=[
  {
    quest:'main-north-post',port:'松门港',approach:['远星洋','鲸脊海沟','白夜海'],
    choices:[
      {name:'冰镜湾取道',via:['冰镜湾','松门峡'],tip:'经白夜灯、冰纹灯，沿路可为淡水桶架补上冰镜湾的靠港记录。'},
      {name:'鸣钟群岛探路',via:['鸣钟群岛','松门峡'],tip:'经钟声灯、石拱灯，先认回程水道，沿途可访铜钉岛。'},
    ],
  },{
    quest:'main-fog-post',port:'霜桥港',approach:['裂冰峡'],
    choices:[
      {name:'裂冰灯直返',via:['霜桥水道'],tip:'穿裂冰灯直接回霜桥港，留意冰壁炮台。'},
      {name:'寒鸦灯绕行',via:['雪松海湾','霜桥水道'],tip:'经寒鸦灯、霜桥灯，雪松埠可中途整备。'},
    ],
  },{
    quest:'main-south-post',port:'红树渡',approach:['黑帆海峡','海燕水道','蓝瓷海','鲸脊海沟','长礁海'],
    choices:[
      {name:'礁门灯直返',via:['浮标群岛'],tip:'走礁门灯能少过一道海峡。'},
      {name:'暮色浅滩绕行',via:['暮色浅滩','浮标群岛'],tip:'往西走落霞灯，可以顺便探索暮色浅滩，再从晚潮灯返回浮标群岛。'},
    ],onward:['红树水巷'],
  },{
    quest:'main-moon-post',port:'外环埠',approach:['碎浪群礁'],
    choices:[
      {name:'风剪海峡北上',via:['风剪海峡','月牙环礁'],tip:'穿回声灯、剪风灯，两峡入环礁。'},
      {name:'珍珠浅湾沿岸',via:['珊瑚泻湖','珍珠浅湾','月牙环礁'],tip:'经浪齿灯、珊瑚灯、月牙灯，途中可在采珠港整备。'},
    ],
  },{
    quest:'main-island-post',port:'避礁埠',approach:['长雷洋','海燕水道','蓝瓷海','鲸脊海沟'],
    choices:[
      {name:'长礁海沿岸',via:['长礁海','断桅群礁'],tip:'经鲸骨灯、断桅灯，两岸的正式港离航口近。'},
      {name:'远星洋长航',via:['远星洋','断桅群礁'],tip:'经望星灯、归帆灯，备足两段远洋补给，留意守望水船和红桩潮门。'},
    ],
  },
];
function current(p:Progress) {
  return itineraries.find(i=>p.quests[i.quest]==='active'&&p.dispatch!==i.quest);
}
function legs(i:Itinerary,b:Branch,from:string) {
  const path=[...i.approach,...b.via,...(i.onward??[])];
  const index=path.indexOf(from);
  if(index<0)return [];
  return path.slice(index+1).map((to,n)=>regions[path[index+n]].exits.find(e=>e.to===to)!);
}
export function validItinerary(p:Progress,raw:unknown){
  const i=current(p);
  if(!i||!raw||typeof raw!=='object'||!('quest' in raw)||!('plan' in raw)||
    raw.quest!==i.quest||!i.choices.some(b=>b.name===raw.plan))return;
  return {quest:i.quest,plan:String(raw.plan)};
}
export function routePlans(w:World){
  const {ship:s,progress:p}=w,i=current(p);
  if(!i||s.phase!=='port'||!i.approach.includes(s.region))return [];
  return comparePlans(w,i,false);
}
function comparePlans(w:World,i:Itinerary,temporary:boolean){
  const {ship:s,progress:p}=w;
  return i.choices.map(b=>{
    const path=legs(i,b,s.region),dark=path.filter(e=>!p.lights[e.id]);
    const normal=p.trade?.route?.quest===i.quest&&p.trade.route.plan===b.name;
    const title=b.name+(temporary&&normal?' · 原定':'');
    return {id:b.name,name:title,detail:path.length+' 峡 · '+dark.length+' 盏暗灯。'+b.tip+
      (dark.length?' 可补亮'+dark.map(e=>e.id).join('、')+'。':''),
      selected:temporary?s.voyage.detour===b.name:normal};
  });
}
export function detourPlans(w:World){
  const i=current(w.progress);
  if(!i||w.ship.phase!=='sailing'||i.approach.at(-1)!==w.ship.region)return [];
  return comparePlans(w,i,true);
}
export function chooseDetour(w:World,id:string|null){
  const plans=detourPlans(w),v=w.ship.voyage;
  if(!plans.length)return false;
  if(id===null){
    if(!v.detour)return false;
    delete v.detour;
    w.ship.message='已取消临时改道。';
  }else{
    if(!plans.some(b=>b.id===id&&!b.selected))return false;
    v.detour=id;
    w.ship.message='本航次改走'+id+'，下次抵港恢复原计划。';
  }
  return true;
}
export function chooseItinerary(w:World,id:string|null){
  const p=w.progress,i=current(p),plans=routePlans(w);
  if(!i||!plans.length)return false;
  if(id===null){
    if(!p.trade?.route)return false;
    delete p.trade.route;
    w.ship.message='已收起选线指引，可自行前往'+i.port+'取件。';
  }else{
    if(!plans.some(b=>b.id===id&&!b.selected))return false;
    (p.trade??={claimed:[]}).route={quest:i.quest,plan:id};
    w.ship.message='已选「'+id+'」。'+(p.destination?'海图仍保留原导航。':'');
  }
  return true;
}
export function routeTip(w:World){
  const i=current(w.progress);
  if(!i||i.approach.at(-1)!==w.ship.region)return '';
  if(i.quest==='main-south-post'&&w.progress.visited.includes('暮色浅滩')){
    const missing=['落霞灯','晚潮灯'].filter(id=>!w.progress.lights[id]);
    return '船长，'+i.choices[0].tip+'绕暮色浅滩'+(missing.length?'还可补亮'+missing.join('、'):'可在落霞港歇脚')+'。';
  }
  return '船长，'+i.choices.map(b=>b.tip).join('');
}
export function trackedLeg(w:World){
  const {progress:p,ship:s}=w,i=current(p),route=p.trade?.route;
  if(!i)return;
  const temporary=s.phase!=='port'&&i.choices.find(choice=>choice.name===s.voyage.detour);
  const b=temporary||(route?.quest===i.quest&&i.choices.find(choice=>choice.name===route.plan));
  if(!b)return;
  const next=legs(i,b,s.region).at(0);
  if(!next&&!regions[s.region].places.some(site=>site.id===i.port))return;
  return {next,port:i.port,plan:b.name,temporary:!!temporary};
}
export function trackedItinerary(w:World){
  const leg=trackedLeg(w);
  if(!leg?.next)return;
  const {next,plan,port,temporary}=leg;
  const through=w.progress.lights[next.id]?'经'+next.id:'进湾点亮'+next.id+'，再';
  return {nextStop:next.id,hint:(temporary?'本航次改道':'')+'「'+plan+'」'+through+'穿峡去'+next.to+'，到'+port+'取件。'};
}

// Estimate the remaining course along the actual junction-to-mouth lanes.
// Uncharted seas are only suggested as adjacent frontiers, never used as
// shortcuts. Reading the recommendation does not reveal a single map cell.
function length(path:Point[]) {
  return path.slice(1).reduce((d,pt,i)=>d+distance(path[i],pt),0);
}
function trunk(r:Region,e:Exit) {
  return r.routes.find(line=>line.at(-1)===e.point)!;
}
interface Lead {cost:number; sea:string; entrance:string; nextStop:string; hint:string}
export function finaleLead({ship:s,progress:p}:World){
  if(p.won)return {hint:'全球航运已恢复，打开世界总览查看航网和分区庆典。'};
  if(p.unfinishedSeas?.includes(s.region))return {hint:'沿主航道驶出逆浪区，完成'+s.region+'通航。'};
  const best=new Map<string,number>([[s.region,0]]);
  const pending=[{sea:s.region,cost:0,via:''}];
  const targets:Lead[]=[];
  while(pending.length){
    pending.sort((a,b)=>b.cost-a.cost);
    const {sea,cost,via}=pending.pop()!;
    if(cost!==best.get(sea))continue;
    const r=regions[sea];
    for(const e of r.exits){
      if(e.to===village)continue;
      const lane=trunk(r,e),lamp=lampBranch(r,e.id);
      const nextStop=via||e.id;
      const prefix=via?'先经'+via+'，':'';
      const local=sea===s.region;
      const approach=cost+(local?distance(s.point,e.point):length(lane));
      if(lamp&&!p.lights[e.id]){
        const reach=local?distance(s.point,lamp.at(-1)!):approach-distance(lamp[0],e.point)+length(lamp);
        targets.push({sea,entrance:e.id,nextStop,cost:reach,hint:prefix+'从'+sea+'的'+e.id+'航口进湾点灯。'+
          (p.visited.includes(e.to)?'':'点亮后穿峡，可同时发现新海区。')});
      }
      if(!hasSailed(p,e.to)){
        const goal=p.visited.includes(e.to)?'进入'+e.to+'，再穿过逆浪区。':'驶入相邻海区。';
        if(p.lights[e.id])targets.push({sea,entrance:e.id,nextStop,cost:approach,hint:prefix+'从'+sea+'经'+e.id+'航口'+goal});
        continue;
      }
      const other=regions[e.to],back=other.exits.find(exit=>exit.id===e.id)!;
      const next=approach+length(trunk(other,back));
      if(next>=(best.get(e.to)??Infinity))continue;
      best.set(e.to,next);
      pending.push({sea:e.to,cost:next,via:nextStop});
    }
  }
  const lead=targets.sort((a,b)=>a.cost-b.cost)[0];
  if(!lead)return {hint:'在海图上查看已走过的航路。'};
  const nearby=regions[lead.sea].exits.filter(e=>e.to!==village&&!p.lights[e.id]&&e.id!==lead.entrance);
  return {nextStop:lead.nextStop,hint:lead.hint+(nearby.length?'同一侧还可补亮'+nearby.map(e=>e.id).join('、')+'。':'')};
}
