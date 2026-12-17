import { distance, harborReef, regions } from './atlas.ts';
import { breakerPorts, harborReefOpen, passageSpare } from './passage-gear.ts';
import type { Progress, QuestDefinition, World } from './types.ts';
import { routeTip, trackedItinerary } from './itineraries.ts';
import { holdShortfall, requiredHold } from './ship-upgrades.ts';

interface LogCheck {
  kind:'ports'|'lights'|'crossings';
  names:string[];
  needed:number;
}
interface OuterChapter extends QuestDefinition {
  checks:LogCheck[];
  course:string;
  desk?:string;
  dispatch?:{from:string;name:string};
  hazardousSea?:string;
}
const ports=(...names:string[]):LogCheck=>({kind:'ports',names,needed:names.length});
const lights=(...names:string[]):LogCheck=>({kind:'lights',names,needed:names.length});
const crossings=(...names:string[]):LogCheck=>({kind:'crossings',names,needed:names.length});
const eitherCrossing=(...names:string[]):LogCheck=>({kind:'crossings',names,needed:1});
const reefPassages=Object.keys(breakerPorts);

// Signing off the preceding chapter waives entry damage. The ship still
// needs enough hold capacity to make the crossing.
export const outerChapters:OuterChapter[]=[
  {
    id:'main-north-post',title:'山钟收信',goal:'从松门港取钟楼值班表，亲自穿过石拱灯海峡，在钟楼港交表。',
    dispatch:{from:'松门港',name:'钟楼值班表'},checks:[crossings('石拱灯')],desk:'钟楼港',reward:{coins:1},
    course:'松门港在松门峡。从本区东口经石拱灯驶入鸣钟群岛，靠钟楼港。',
  },{
    id:'main-cedar',title:'雪松湾开埠',goal:'点亮杉雪灯，驶入雪松海湾，在雪松埠登记新航线。',
    checks:[lights('杉雪灯')],desk:'雪松埠',reward:{coins:1},
    course:'从冰镜湾循杉雪灯航口进湾点灯，穿过航口便能去雪松埠。',
  },{
    id:'main-frost-bridge',title:'霜桥双灯',goal:'点亮霜桥灯和极光灯，在霜桥港呈交两岸灯号，领取裂冰峡通行许可。',
    checks:[lights('霜桥灯','极光灯')],desk:'霜桥港',reward:{coins:1},
    course:'霜桥水道有两条来路。霜桥灯通雪松海湾，极光灯通白夜海，两灯都能从水道这侧点亮。',
  },{
    id:'main-ice',title:'冰缝试航',goal:'经裂冰灯或寒鸦灯亲自穿峡，在裂冰峡的冰缝港取得试航签字。',
    hazardousSea:'裂冰峡',checks:[eitherCrossing('裂冰灯','寒鸦灯')],desk:'冰缝港',reward:{coins:2,item:'turtle'},
    course:'裂冰峡现已开放。可由霜桥水道经裂冰灯进入，也可由雪松海湾经寒鸦灯进入。裂冰灯一侧主航道在冰壁炮台射程内，可装龟甲护板挡一轮，红圈定住后转舵。',
  },{
    id:'main-fog-post',title:'雾笛转邮',goal:'从霜桥港取北岸封邮，穿过雾笛灯海峡，把封邮送到蓝瓷海的瓷湾港。',
    dispatch:{from:'霜桥港',name:'北岸封邮'},checks:[crossings('雾笛灯')],desk:'瓷湾港',reward:{coins:1},
    course:'从霜桥水道经雾笛灯穿向蓝瓷海，在瓷湾港交给东海邮班。',
  },{
    id:'main-porcelain',title:'青瓷测深',goal:'点亮青瓷灯，分别在鲸背港和瓷湾港靠港，在任一正式港汇总两岸记录。',
    checks:[lights('青瓷灯'),ports('鲸背港','瓷湾港')],reward:{coins:1,aid:'soundReefs'},
    course:'青瓷灯连接蓝瓷海和鲸脊海沟。瓷湾港在蓝瓷海，鲸背港在海沟西段。',
  },{
    id:'main-swallow',title:'海燕引水',goal:'点亮燕尾灯并亲自穿过这道海峡，在燕尾渡领取黑帆海峡通行许可。',
    checks:[lights('燕尾灯'),crossings('燕尾灯')],desk:'燕尾渡',reward:{coins:1},
    course:'从蓝瓷海到燕尾灯的雾前岔口进湾点灯，穿峡到海燕水道，再靠燕尾渡。',
  },{
    id:'main-black-sail',title:'黑帆护邮',goal:'点亮黑旗灯并穿峡，把两岸通航记录交给黑帆海峡的锁链港。',
    hazardousSea:'黑帆海峡',checks:[lights('黑旗灯'),crossings('黑旗灯')],desk:'锁链港',reward:{coins:2,item:'net'},
    course:'从海燕水道进灯湾，先点灯再穿峡。可带快帆、缠网或飞鱼舱。',
  },{
    id:'main-south-post',title:'南港开汛',goal:'在红树渡取采珠季的开汛信，经珠母灯海峡送到珍珠浅湾的采珠港。',
    dispatch:{from:'红树渡',name:'开汛信'},checks:[crossings('珠母灯')],desk:'采珠港',reward:{coins:1},
    course:'从浮标群岛经红树灯可到红树水巷。红树渡在北段，经本区南口的珠母灯可到珍珠浅湾。',
  },{
    id:'main-coral',title:'泻湖点灯',goal:'点亮珊瑚灯并穿过航口，在珊瑚港登记泻湖支线。',
    checks:[lights('珊瑚灯'),crossings('珊瑚灯')],desk:'珊瑚港',reward:{coins:1},
    course:'在珍珠浅湾找到珊瑚灯，从雾前岔口进灯湾，穿峡后驶向珊瑚港。白礁炮台扼住进港航道，备好护板或快帆，红圈落定后变向。',
  },{
    id:'main-shoal-marks',title:'礁外报潮',goal:'从碎浪群礁外侧点亮浪齿灯和回声灯，回任一正式港领取礁区通行许可和锤鲨破礁锤。',
    checks:[lights('浪齿灯','回声灯')],reward:{coins:1,item:'breaker'},
    course:'浪齿灯可从珊瑚泻湖点亮。沿珍珠浅湾、月牙环礁到风剪海峡，在这侧点亮回声灯。',
  },{
    id:'main-breakers',title:'浪齿接班',goal:'出港前装好锤鲨破礁锤。经浪齿灯或回声灯穿峡，清开碎浪群礁的封港礁，再到浪齿埠报到。',
    hazardousSea:harborReef.region,checks:[eitherCrossing(...reefPassages)],desk:harborReef.port,reward:{coins:2},
    course:'封港礁已清。经浪齿灯或回声灯穿峡一次，再到浪齿埠交付。',
  },{
    id:'main-moon-post',title:'月轮夜邮',goal:'在外环埠取星历，穿过月轮灯海峡，送到远星洋的长帆渡。',
    dispatch:{from:'外环埠',name:'夜航星历'},checks:[crossings('月轮灯')],desk:'长帆渡',reward:{coins:1},
    course:'外环埠在月牙环礁的外洋航路上。经月轮灯驶入远星洋后，在南段的长帆渡交星历。',
  },{
    id:'main-star-meridian',title:'三港校时',goal:'在远星洋的观星港、东望埠和长帆渡靠港，回任一正式港交三处观测记录。',
    checks:[ports('观星港','东望埠','长帆渡')],reward:{coins:1},
    course:'远星洋的北段是观星港，西段是东望埠，南段是长帆渡。三港可按任意顺序停靠。',
  },{
    id:'main-storm-signals',title:'雷区报汛',goal:'从长雷洋外侧点亮雷鸣灯和压浪灯，在燕尾渡领取长雷洋通行许可。',
    checks:[lights('雷鸣灯','压浪灯')],desk:'燕尾渡',reward:{coins:1,aid:'ballast'},
    course:'先在海燕水道点亮雷鸣灯，再经黑旗灯到黑帆海峡，从这侧点亮压浪灯，折返燕尾渡。',
  },{
    id:'main-thunder',title:'长雷换防',goal:'亲自穿过雷鸣灯或压浪灯海峡，在长雷洋的避雷港递交到站记录。',
    hazardousSea:'长雷洋',checks:[eitherCrossing('雷鸣灯','压浪灯')],desk:'避雷港',reward:{coins:2,item:'ray',aid:'calmSeas'},
    course:'长雷洋现已开放。雷鸣灯通海燕水道，压浪灯通黑帆海峡。出发前装好压舱过浪，另一槽可带护板。避雷港外的雷岬炮台会连续齐射。',
  },{
    id:'main-island-post',title:'鹰嘴接驳',goal:'从避礁埠取海峡班表，经鹰嘴灯海峡送到风剪海峡的鹰嘴渡。',
    dispatch:{from:'避礁埠',name:'海峡班表'},checks:[crossings('鹰嘴灯')],desk:'鹰嘴渡',reward:{coins:1},
    course:'避礁埠在断桅群礁。经本区南口的鹰嘴灯进入风剪海峡，再沿航线去鹰嘴渡。',
  },{
    id:'main-return-lamps',title:'双岸候风',goal:'从回风海外侧点亮风眼灯，再用电鳐蓄能点亮帆羽灯。两灯亮起后回任一正式港领取通行许可。',
    checks:[lights('风眼灯','帆羽灯')],reward:{coins:1},
    course:'风眼灯可从碎浪群礁点亮。帆羽灯在月牙环礁，靠近后先发动电鳐蓄能灯，再等绿区发信。电鳐由第 20 章发放，耗尽可到弦月渡或登上弦沙岛补领。',
  },{
    id:'main-return-wind',title:'风眼合航',goal:'靠过回风海的风眼港，亲自穿过风眼灯、帆羽灯两道海峡，回任一正式港交航程簿。',
    hazardousSea:'回风海',checks:[ports('风眼港'),crossings('风眼灯','帆羽灯')],reward:{coins:2,item:'windlass'},
    course:'回风海现已开放。从碎浪群礁或月牙环礁一侧进海，风眼港外当心双岬炮台的连续齐射。在风带里看清红圈再转舵，靠港后从另一侧出海。',
  },
];

// A suggested detour should never tell the captain to postpone a chapter requirement.
const requiredLights=new Set(outerChapters.flatMap(q=>q.checks.filter(c=>c.kind==='lights').flatMap(c=>c.names)));
export function optionalLights(w:World){
  const {progress:p,ship:s}=w;
  if(p.quests['main-far']!=='claimed'||p.quests['main-return-wind']==='claimed'||p.won)return [];
  const known=p.charts[s.region]?.places;
  return regions[s.region].places.filter(site=>site.kind==='beacon'&&known?.includes(site.id)&&!p.lights[site.id]&&
    site.id!=='湾口灯'&&site.id!=='双帆灯'&&!requiredLights.has(site.id))
    .sort((a,b)=>distance(s.point,a.point)-distance(s.point,b.point)).map(site=>site.name);
}

const clearances=new Map(outerChapters.flatMap(({hazardousSea,title},i)=>hazardousSea
  ? [[hazardousSea,{chapter:i+5,title,previous:outerChapters[i-1]?.id??'main-far'}] as const]:[]));
export function dangerousSeaClearance(progress:Pick<Progress,'quests'>,region:string){
  const permit=clearances.get(region);
  if(permit)return {chapter:permit.chapter,title:permit.title,cleared:progress.quests?.[permit.previous]==='claimed'};
}
export function seaPermitForHandIn(chapter:string){
  for(const [sea,permit] of clearances)if(permit.previous===chapter)return sea;
}

export function outerGoal(chapter:OuterChapter){
  const sea=chapter.hazardousSea??seaPermitForHandIn(chapter.id);
  if(!sea)return chapter.goal;
  const requirement='驶入'+sea+'需补给舱容量达到 '+requiredHold(sea)+' 点。';
  return chapter.hazardousSea?requirement+chapter.goal:chapter.goal+requirement;
}

function hasRecord(p:Progress,kind:LogCheck['kind'],name:string) {
  return kind==='lights'?!!p.lights[name]:p[kind].includes(name);
}
const labels={ports:'靠港',lights:'点灯',crossings:'过峡'};
export function outerObjectives(chapter:OuterChapter,p:Progress){
  const result=chapter.checks.map(({kind,names,needed})=>({
    label:labels[kind],value:Math.min(needed,names.filter(name=>hasRecord(p,kind,name)).length),target:needed,
  }));
  if(chapter.dispatch)result.unshift({label:chapter.dispatch.name,
    value:Number(p.dispatch===chapter.id||p.quests[chapter.id]==='claimed'),target:1});
  if(chapter.id==='main-breakers')result.push({label:'清礁',value:Number(harborReefOpen(p)),target:1});
  return result;
}

function preferredCrossing({ship:s}:World,names:string[]){
  const local=regions[s.region].exits.filter(e=>names.includes(e.id));
  return local.sort((a,b)=>distance(s.point,a.point)-distance(s.point,b.point))[0]?.id??names[0];
}

export function needsHarborBreaker(p:Progress){
  return p.quests['main-shoal-marks']==='claimed'&&!harborReefOpen(p);
}

export function breakerCourse(w:World){
  const {progress:p,ship:s}=w;
  if(!needsHarborBreaker(p))return;
  const mouth=preferredCrossing(w,reefPassages),port=breakerPorts[mouth];
  const inside=s.region===harborReef.region,slot=s.loadout.indexOf('breaker');
  const shortfall=!inside&&holdShortfall(w,harborReef.region);
  if(shortfall)return {hint:shortfall};
  const back=inside?'经'+mouth+'返回':'到';
  if(!s.inventory.breaker&&passageSpare(w)!=='breaker')
    return {nextStop:port,hint:back+port+'，按 B 补领锤鲨破礁锤并装配。珊瑚港和鹰嘴渡均可补领。'};
  if(slot<0&&s.phase!=='port'&&s.phase!=='ashore'){
    const berth=!inside&&regions[s.region].places.some(site=>site.id===s.lastPort)?s.lastPort:port;
    return {nextStop:berth,hint:back+berth+'，按 B 装配背包里的锤鲨破礁锤。也可在其他正式港或登上友岛后装配。'};
  }
  const prep=slot>=0?'':s.inventory.breaker?'先按 B 装配锤鲨破礁锤。':'先按 B 补领锤鲨破礁锤并装配。';
  const clear='船头对准浪齿埠外的封港礁，靠近至 '+harborReef.range+' 单位内，'+
    (slot>=0?'按 Shift+'+(slot+1)+' 清礁。':'发动破礁锤。');
  if(inside&&reefPassages.some(id=>p.crossings.includes(id)))return {nextStop:'封港礁',hint:prep+clear};
  const route=inside?'经'+mouth+'出峡后折返。':'经'+mouth+'穿入碎浪群礁。';
  return {nextStop:mouth,hint:prep+route+clear};
}

export function outerCourse(chapter:OuterChapter,w:World){
  const p=w.progress,{dispatch,desk}=chapter;
  if(dispatch&&p.dispatch!==chapter.id&&p.quests[chapter.id]!=='claimed'){
    const selected=trackedItinerary(w);
    if(selected)return selected;
    return {nextStop:dispatch.from,hint:'靠'+dispatch.from+'取'+dispatch.name+'，收件港是'+desk+'。'+(routeTip(w)||chapter.course)};
  }
  if(chapter.id==='main-black-sail'&&p.lights['黑旗灯']&&!p.crossings.includes('黑旗灯'))
    return {nextStop:'黑旗灯',hint:'黑旗灯已亮。从海燕水道沿主航道穿峡，再到锁链港交付。'};
  if(chapter.id==='main-breakers'){
    const course=breakerCourse(w);
    if(course)return course;
  }
  for(const {kind,names,needed} of chapter.checks){
    const missing=names.filter(name=>!hasRecord(p,kind,name));
    if(names.length-missing.length<needed){
      const nextStop=kind==='crossings'&&needed===1&&names.length>1?preferredCrossing(w,missing):missing[0];
      return {nextStop,hint:chapter.course};
    }
  }
  return {nextStop:desk,hint:desk?'航海记录已齐，到'+desk+'交付。':'航海记录已齐，到任一正式港交付。'};
}
export function collectDispatch(w:World){
  const {progress:p,ship:s}=w;
  if(s.phase!=='port'||p.dispatch)return '';
  const chapter=outerChapters.find(q=>q.dispatch?.from===s.berth&&p.quests[q.id]==='active');
  if(!chapter?.dispatch)return '';
  p.dispatch=chapter.id;
  if(p.trade?.route?.quest===chapter.id)delete p.trade.route;
  return chapter.dispatch.from+'已交给你'+chapter.dispatch.name+'，请送至'+chapter.desk+'。';
}
export function restoreDispatch(w:World){
  const p=w.progress;
  if(!outerChapters.some(q=>q.dispatch&&q.id===p.dispatch&&p.quests[q.id]==='active'))delete p.dispatch;
  collectDispatch(w);
}
