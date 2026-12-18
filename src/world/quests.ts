import { outpostLesson } from './quest-outposts.ts';
import { gear } from '../game/campaign.ts';
import { atShipyard } from './harbor.ts';
import { finaleLead } from './itineraries.ts';
import { islandQuestHint, islandQuests } from './island-quests.ts';
import { hazardousEntryDamage } from './hazardous-seas.ts';
import { collectDispatch, outerChapters, outerCourse, outerGoal, outerObjectives, seaPermitForHandIn } from './outer-chapters.ts';
import { isWildlife } from './passage-events.ts';
import { passageSpare, reefBeacon } from './passage-gear.ts';
import { firstLetterOffer, firstPostChapter, firstPostCourse, postRoutes, replyPost, selectedPostRoute } from './post.ts';
import { blueprints, claimedQuestReward, creditQuestPages, hasCalledAtSea, hasPage, holdShortfall, pagesForQuest, shipLimit } from './ship-upgrades.ts';
import { oceanLights, oceanRegions, worldCoverage } from './survey.ts';
import type { Progress, QuestDefinition, QuestStatus, World } from './types.ts';

const anyPort='任意正式港';
const innerSeas=['北汊水道','浮标群岛'],innerLights=['北风灯','双帆灯'];
const farPassages=[
  {region:'鲸脊海沟',port:'深水渡',direction:'向东',light:'望星灯'},
  {region:'断桅群礁',port:'避礁埠',direction:'向东',light:'归帆灯'},
  {region:'月牙环礁',port:'外环埠',direction:'向北',light:'月轮灯'},
];

type Objective={label:string;value:number;target:number};
export function westBayHint({progress}:World){
  return progress.lights['湾口灯']?'湾口灯已亮，哨岛只发单炮。驶出红圈，向东进引航港。'
    :'先过西湾哨岛，再到湾口灯。等指针进绿区按空格点灯，炮火就会转疏。';
}
interface Chapter extends QuestDefinition {
  objectives:(p:Progress)=>Objective[];
  hint:(w:World)=>string|{nextStop?:string;hint:string};
  desk?:string;
  hazardousSea?:string;
  charts?:string[];
}

function reefPreparation(w:World){
  const s=w.ship,slot=s.loadout.indexOf('turtle');
  if(w.progress.lights[reefBeacon])return;
  if(s.shield)return {ready:true,text:'龟甲护板已展开。在双帆灯旁等指针进入绿区，按空格校灯。'};
  if(slot>=0)return {ready:true,text:'龟甲护板已装配。到双帆灯旁按 Shift+'+(slot+1)+' 展开，等指针进绿区按空格。'};
  if(!s.inventory.turtle)return passageSpare(w)==='turtle'
    ?{ready:false,text:'按 B 免费补领并装配龟甲护板，靠近双帆灯再展开。',action:'去补领'}
    :{ready:false,text:'双帆灯需要龟甲护板。可到南帆港或浮标站免费补领，再按 B 装配。'};
  return atShipyard(w)
    ?{ready:false,text:'出航前按 B 装配龟甲护板。到双帆灯旁，展开护板才能点灯。',action:'去装配'}
    :{ready:false,text:'靠港或登上友岛后按 B 装配龟甲护板，靠近双帆灯再展开。'};
}

function innerBayCourse({progress:p,ship:s}:World){
  const known=p.charts['潮门湾']?.places??[];
  if(!p.visited.includes('潮门湾'))
    return {nextStop:'潮门湾',hint:'从引航港向东穿过引航水道，驶入潮门湾。'};
  if(!p.lights['北风灯']){
    if(s.region==='北汊水道')return {nextStop:'北风灯',hint:'沿本区南航道驶向海峡，在雾前的岔口转进西侧灯湾。'};
    if(s.region==='潮门湾'&&(s.lastPort==='风口渡'||known.includes('北风灯')))
      return {nextStop:'北风灯',hint:'沿风口渡以北的航道驶到雾前岔口，向东转进灯湾发信。'};
    return {nextStop:'风口渡',hint:'在潮门湾沿北航道到渡口，继续北上，在雾前的岔口转进北风灯湾。'};
  }
  if(!p.visited.includes('北汊水道'))
    return {nextStop:'北汊水道',hint:'从北风灯湾回到主航道，向北穿过已经散雾的航口。'};
  if(s.region==='北汊水道')
    return {nextStop:'白桩水道',hint:'从本区南侧的北风灯湾循白桩候潮，可直达双帆灯所在的潮门湾东航道。也可从原航口折返。'};
  if(p.lights['双帆灯'])return {nextStop:'浮标群岛',hint:'从潮门湾的东航口穿过双帆灯海峡。'};
  if(s.region==='浮标群岛')return {nextStop:'双帆灯',hint:'从浮标站向西进双帆灯湾，贴礁校灯。'};
  if(s.region==='潮门湾'&&(s.lastPort==='南帆港'||known.includes('双帆灯')||known.includes('白桩水道')))
    return {nextStop:'双帆灯',hint:'在东航口雾前向北进双帆灯湾，贴礁校灯后向东穿峡。'};
  return {nextStop:'南帆港',hint:'从潮门湾向东南到南帆港，再沿东航道去双帆灯。'};
}

const finaleReward={coins:8,item:'sailfish'} as const;
const originalWorld:QuestDefinition={
  id:'original-world',title:'点亮全世界（原海图）',goal:'原海图的 16 片海区和 24 座海峡航标已全部登记。',reward:finaleReward,
};
const chapters:(Chapter|typeof firstPostChapter)[]=[
  {
    id:'main-first',title:'湾口试航',goal:'从西湾邮埠驶入引航港，取得外海航行许可。',reward:{coins:2,item:'turtle',aid:['seaBrake','aboutFace']},
    charts:['潮门湾'],
    objectives:p=>[{label:'引航许可',value:Number(p.tutorial),target:1}],
    hint:westBayHint,
  },
  {
    id:'main-inner',title:'两路通邮',goal:'驶入北汊水道和浮标群岛，点亮北风灯和双帆灯。',reward:{coins:3,aid:'survey'},
    charts:[...innerSeas,'暮色浅滩'],
    objectives:p=>[
      {label:'内湾支线海区',value:innerSeas.filter(id=>p.visited.includes(id)).length,target:2},
      {label:'航标',value:innerLights.filter(id=>p.lights[id]).length,target:2},
    ],
    hint:innerBayCourse,
  },
  firstPostChapter,
  {
    id:'main-far',title:'远星引航',goal:'驶入远星洋，并点亮望星灯、归帆灯、月轮灯中的任意一座。',reward:{coins:5,item:'windlass'},
    objectives:p=>[
      {label:'远星洋',value:Number(p.visited.includes('远星洋')),target:1},
      {label:'入口航标',value:Number(farPassages.some(route=>p.lights[route.light])),target:1},
    ],
    hint:w=>{
      const {progress:p,ship:s}=w;
      if(p.visited.includes('远星洋')){
        const used=farPassages.find(route=>p.crossings.includes(route.light));
        return '在'+(used?used.light+'航口':'远星洋任一入口')+'沿雾前支线进湾，点亮航标。';
      }
      const prep=shipLimit(w,'supplies')===36?'基础舱空载沿线可航 6 分钟。可对照港口航程牌备粮，也可加装防潮粮柜。':'';
      const route=farPassages.find(route=>route.region===s.region)??farPassages.find(route=>p.visited.includes(route.region));
      if(route)return prep+'在'+route.region+'的'+route.port+'装足补给，'+route.direction+'经'+route.light+'驶入远星洋。';
      if(p.visited.includes('长礁海'))return prep+'从长礁海北上，经鲸骨灯进入鲸脊海沟，再到深水渡补给。';
      return prep+'从浮标群岛向东经礁门灯进入长礁海，再北上寻找鲸骨灯航口。';
    },
  },
  ...outerChapters.map((q):Chapter=>({...q,goal:outerGoal(q),objectives:p=>outerObjectives(q,p),hint:w=>outerCourse(q,w)})),
  {
    id:'main-world',title:'点亮全世界',goal:`完成 ${oceanRegions.length} 片大世界海区的通航，点亮全部 ${oceanLights.length} 座海峡航标。进入险海后，驶出逆浪段才算通航。`,reward:finaleReward,
    objectives:p=>{
      const {seas,lights}=worldCoverage(p);
      return [{label:'通航海区',value:seas,target:oceanRegions.length},{label:'航标',value:lights,target:oceanLights.length}];
    },
    hint:finaleLead,
  },
];

const chartCommissions:Chapter[]=postRoutes.map(({id,name,mouth,lamp,charts})=>({
  id:'route-'+id,title:name+'绘图',charts:[...charts],reward:{coins:0},goal:'在'+mouth+'点亮'+lamp+'，回任一正式港交付。',
  objectives:p=>[{label:lamp,value:Number(!!p.lights[lamp]),target:1}],
  hint:()=>'到海峡入口时，在进雾前拐入小湾。靠近浮标，等指针进绿区按空格或点「点灯」。',
}));
const story=[...chapters,...chartCommissions];
export const mainChapters=chapters.map(({id,title})=>({id,title}));
const chapterLabels=new Map(chapters.map(({id},i)=>[id,`主线 · 第 ${i+1} / ${chapters.length} 章`]));
const commissionTarget=8;
export const wildlifeCommission:Chapter={
  id:'side-wildlife',title:'海上生灵志',goal:'记录任意 '+commissionTarget+' 种生物，回任一正式港交付。',
  reward:{coins:5,item:'dolphin'},
  objectives:p=>[{label:'委托记录',value:Math.min(commissionTarget,p.sightings.filter(isWildlife).length),target:commissionTarget}],
  hint:()=>'在开阔水面航行，遇见的生物会自动记入航海笔记。补给充足时也可以偏航探索。',
};
const chartRewards=new Map(story.flatMap(q=>(q.charts??[]).map(sea=>[sea,q] as const)));
const definitions:QuestDefinition[]=[...story,...islandQuests,wildlifeCommission,replyPost];
export const questTitle=(id:string)=>definitions.find(q=>q.id===id)?.title??id;
export function isChartCommissionLocked(p:Progress,id:string) {
  return !p.quests?.[id] && chartCommissions.some(q=>q.id===id) && chartCommissions.some(q=>p.quests?.[q.id]);
}
export function missingChartQuest(p:Progress,sea:string){
  const quest=chartRewards.get(sea);
  return quest&&p.quests?.[quest.id]!=='claimed'?quest:undefined;
}
export function missingChartHint(p:Progress,quest:QuestDefinition) {
  return isChartCommissionLocked(p,quest.id)
    ? '本局未选「'+quest.title+'」，可自行探港、点灯。'
    : '交付「'+quest.title+'」可取得本区小地图。';
}
export interface QuestEntry {
  id:string;title:string;kind:'main'|'route'|'side'|'archive';location:string;goal:string;hint:string;nextStop?:string;progress:string;reward:string;charts:string[];
  state:QuestStatus|'available'|'locked';canAccept:boolean;canClaim:boolean;canClaimOnAccept?:boolean;
  alreadyAwarded?:boolean;chapterLabel?:string;
  preparation?:ReturnType<typeof reefPreparation>;
  outposts?:ReturnType<typeof outpostLesson>;
}
type Details=Pick<QuestEntry,'location'|'state'|'progress'|'hint'|'nextStop'>;

function atDesk({ship:s}:World,location:string) {
  return s.phase==='port'?(location===anyPort||s.berth===location):s.phase==='ashore'&&s.berth===location;
}
function rewardAids({aid}:QuestDefinition['reward']){
  return typeof aid==='string'?[aid]:aid??[];
}
function goodsText(reward:QuestDefinition['reward']) {
  const {coins,item}=reward;
  const parts=coins?[coins+' 金币']:[];
  if(item)parts.push(gear[item].name+' ×1');
  for(const aid of rewardAids(reward))parts.push('永久技能「'+gear[aid].name+'」');
  return parts.join('、');
}
function entry(w:World,q:QuestDefinition,kind:QuestEntry['kind'],details:Details,charts:string[]=[],acceptAt=details.location):QuestEntry {
  const {state,location}=details;
  const local=atDesk(w,location);
  const alreadyAwarded=q.id==='main-world'&&w.progress.originalWorldVictory==='claimed';
  const action=alreadyAwarded?'登记扩展海图':'交付并领奖';
  const hint=state==='ready'?(local?'可在这里'+action+'。':'前往'+location+action+'。'):details.hint;
  const pages=pagesForQuest(q.id===originalWorld.id?'main-world':q.id).map(({id,sea})=>{
    const status=hasPage(w,id,sea)?'已收录':hasCalledAtSea(w,sea)?'已在当地靠港':'需在当地靠港';
    return '「'+blueprints[id].name+'」'+sea+'图页（'+status+'）';
  });
  const reward=alreadyAwarded?'原海图终章奖励已领取':[goodsText(q.reward),...pages].filter(Boolean).join('、');
  return {id:q.id,title:q.title,kind,goal:q.goal,charts,reward,alreadyAwarded,chapterLabel:chapterLabels.get(q.id),
    outposts:kind==='main'&&(state==='active'||state==='ready')?outpostLesson(w,q.id):undefined,
    ...details,hint,canAccept:state==='available'&&atDesk(w,acceptAt),canClaim:local&&state==='ready'};
}

function firstPostEntry(w:World){
  const {progress:p}=w,q=firstPostChapter,route=selectedPostRoute(p),status=p.quests[q.id];
  if(!route)return entry(w,q,'main',{
    state:status??'available',location:'所选邮路的外港',progress:status==='claimed'?'已交付':'待选邮路',
    hint:firstLetterOffer(w)||'在任一正式港的任务卡上选择邮路。',
  },q.charts,anyPort);

  const lit=!!p.lights[route.lamp],collected=p.firstPost!.collected;
  const state=status==='claimed'?'claimed':collected&&lit&&atDesk(w,route.port)?'ready':'active';
  const course=firstPostCourse(w,route);
  const letter=state==='claimed'?'首封信已签收':collected?'首封信在船上':'待取首封信';
  return entry(w,{...q,goal:'从'+route.home+'经'+route.lamp+'，把首封信送到'+route.port+'。'},'main',{
    state,location:route.port,hint:course.hint,nextStop:state==='active'?course.nextStop:undefined,
    progress:route.name+'邮路 · '+letter+' · '+route.lamp+(lit?'已亮':'待点亮'),
  },q.charts);
}

function replyEntry(w:World){
  const {progress:p}=w,route=selectedPostRoute(p);
  if(!route||p.quests[firstPostChapter.id]!=='claimed')return;
  const status=p.quests[replyPost.id];
  if(!status&&!atDesk(w,route.port))return;
  const state=!status?'available':status==='claimed'?'claimed':atDesk(w,route.home)?'ready':'active';
  const goal='把'+route.port+'的回信捎回'+route.home+'。';
  return entry(w,{...replyPost,goal},'side',{
    state,location:route.home,hint:'循'+route.lamp+'返航，到'+route.home+'的港务所交回信。',
    nextStop:state==='active'?route.home:undefined,
    progress:state==='available'?'回信待取':state==='claimed'?'回信已签收':'回信在船上',
  },[],route.port);
}

export function questJournal(w:World):QuestEntry[] {
  const log=w.progress.quests,rows:QuestEntry[]=[];
  function portRow(q:Chapter,kind:QuestEntry['kind']){
    const status=log[q.id];
    const location=q.desk??anyPort;
    const goals=q.objectives(w.progress);
    const ready=goals.every(g=>g.value>=g.target);
    const unaccepted=isChartCommissionLocked(w.progress,q.id)?'locked':'available';
    const state=status==='claimed'?'claimed':status?(ready?'ready':'active'):unaccepted;
    const course=q.hint(w);
    const hint=state==='locked'?'可凭目视探港点灯，险海通行许可随主线开放。':state==='available'&&!atDesk(w,anyPort)?'回任一正式港领取「'+q.title+'」。':
      state==='available'&&ready?'已有航海记录满足目标，领取后可到'+location+'交付。':typeof course==='string'?course:course.hint;
    const nextStop=state==='ready'&&q.desk&&!atDesk(w,location)?q.desk:
      state==='active'&&typeof course!=='string'?course.nextStop:undefined;
    const row=entry(w,q,kind,{location,state,hint,nextStop,
      progress:goals.map(g=>g.label+' '+g.value+'/'+g.target).join(' · ')},q.charts,anyPort);
    if(kind==='main'){
      if(q.id==='main-inner'&&state!=='claimed')row.preparation=reefPreparation(w);
      row.canClaimOnAccept=row.canAccept&&ready&&atDesk(w,location);
      if(state!=='claimed'&&q.hazardousSea&&w.ship.region!==q.hazardousSea&&(!ready||q.desk))
        row.hint+=holdShortfall(w,q.hazardousSea);
      const upcoming=state==='ready'&&seaPermitForHandIn(q.id);
      if(upcoming){
        const shortfall=holdShortfall(w,upcoming);
        if(shortfall)row.hint+='进入'+upcoming+'前，'+shortfall;
      }
    }
    rows.push(row);
  }
  for(const q of chapters){
    if('objectives' in q)portRow(q,'main');
    else rows.push(firstPostEntry(w));
    if(log[q.id]!=='claimed')break;
  }
  if(w.progress.originalWorldVictory==='claimed'||w.progress.originalWorldVictory==='earned'&&log['main-far']==='claimed'){
    const paid=w.progress.originalWorldVictory==='claimed';
    rows.push(entry(w,originalWorld,'archive',{location:anyPort,state:paid?'claimed':'ready',
      progress:'海区 16/16 · 航标 24/24',hint:'可在任一正式港补领原海图的终章奖励。'}));
  }
  const reply=replyEntry(w);
  if(reply)rows.push(reply);
  if(log['main-first']==='claimed')for(const q of chartCommissions)portRow(q,'route');
  for(const q of islandQuests){
    const state=log[q.id]??'available';
    if(state==='available'&&!atDesk(w,q.island))continue;
    rows.push(entry(w,q,'side',{location:q.island,state,progress:state==='ready'||state==='claimed'?'目标 1/1':'目标 0/1',
      hint:islandQuestHint(w,q)}));
  }
  if(w.progress.sightings.some(isWildlife)||log[wildlifeCommission.id])portRow(wildlifeCommission,'side');
  return rows;
}

function permitNotice(sea?:string){
  if(!sea)return '';
  return `已获${sea}通行许可，入境免扣 ${hazardousEntryDamage} 点船体。`;
}
export function acceptQuest(w:World,id:string) {
  const q=questJournal(w).find(row=>row.id===id&&row.canAccept);
  if(!q)return false;
  w.progress.quests[id]='active';
  const sea=outerChapters.find(chapter=>chapter.id===id)?.hazardousSea;
  const goal=q.canClaimOnAccept?'航海记录已经齐了，可在本港交付。':q.goal;
  w.ship.message='已领取「'+q.title+'」。'+goal+permitNotice(sea)+collectDispatch(w);
  return true;
}
export function claimQuest(w:World,id:string) {
  const q=questJournal(w).find(row=>row.id===id&&row.canClaim);
  if(!q)return false;
  const p=w.progress;
  if(id===originalWorld.id)p.originalWorldVictory='claimed';
  else {
    p.quests[id]='claimed';
    if(p.dispatch===id)delete p.dispatch;
    if(id==='main-world'&&p.originalWorldVictory)p.originalWorldVictory='claimed';
  }
  const pages=creditQuestRewards(w);
  const rewardId=id===originalWorld.id?'main-world':id;
  const goods=q.alreadyAwarded?'':goodsText(definitions.find(def=>def.id===rewardId)!.reward);
  const waiting=new Set(pagesForQuest(rewardId).filter(p=>!hasPage(w,p.id,p.sea)).map(p=>p.sea));
  const sea=seaPermitForHandIn(id);
  w.ship.message='已交付「'+q.title+'」'+(goods?'，获得'+goods:'')+'。'+
    (q.charts.length?'取得小地图 · '+q.charts.join('、')+'。':'')+pages.join('')+
    (waiting.size?'待到'+[...waiting].join('、')+'的正式港领取当地图页。':'')+
    (q.alreadyAwarded?'扩展海图通关已登记。':'')+permitNotice(sea)+(sea?holdShortfall(w,sea):'');
  const route=selectedPostRoute(w.progress);
  if(route&&id===firstPostChapter.id)w.ship.message=route.port+'签收了首封信。可在这里捎一封回信给'+route.home+'。'+w.ship.message;
  if(route&&id===replyPost.id)w.ship.message=route.home+'收到了来自'+route.port+'的回信。'+w.ship.message;
  return true;
}

// World facts survive an island rewind. A ship restored from before a payout
// receives that payout once, just as it receives an uncredited harbor seal.
export function creditQuestRewards(w:World) {
  for(const {id,reward} of definitions){
    if(!claimedQuestReward(w.progress,id))continue;
    for(const aid of rewardAids(reward))if(!w.progress.aids.includes(aid))w.progress.aids.push(aid);
    const receipt='quest/'+id;
    if(w.ship.credited.includes(receipt))continue;
    w.ship.coins+=reward.coins;
    if(reward.item)w.ship.inventory[reward.item]++;
    w.ship.credited.push(receipt);
  }
  return creditQuestPages(w);
}

export function normalizeQuestLog(raw:unknown):Progress['quests'] {
  const log:Progress['quests']={};
  if(!raw||typeof raw!=='object'||Array.isArray(raw))return log;
  const saved=raw as Record<string,unknown>;
  for(const {id} of chapters){
    const state=saved[id];
    if(state==='claimed'){log[id]='claimed';continue;}
    if(state==='active'||state==='ready')log[id]='active';
    break;
  }
  if(log['main-first']==='claimed'){
    const recorded=chartCommissions.filter(({id})=>saved[id]==='claimed'||saved[id]==='active'||saved[id]==='ready');
    // Older saves could accept several routes. Keep paid charts and let an undecided captain choose again.
    for(const {id} of recorded){
      if(saved[id]==='claimed')log[id]='claimed';
      else if(recorded.length===1)log[id]='active';
    }
  }
  for(const {id} of [...islandQuests,wildlifeCommission,replyPost]){
    const state=saved[id];
    if(state==='active'||state==='ready'||state==='claimed')log[id]=state;
  }
  return log;
}
