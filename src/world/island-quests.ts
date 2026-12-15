import { regions } from './atlas.ts';
import { passengerCount } from './harbor.ts';
import { ferryPlan } from './sea-passengers.ts';
import type { QuestDefinition, World } from './types.ts';

type Objective =
  | {action:'mail'}
  | {action:'signal';region:string}
  | {action:'handover';passengers:1|2}
  | {action:'arrive'|'cross';target:string};

export type IslandQuest=QuestDefinition & Objective & {island:string;advice:string};

export const islandQuests:IslandQuest[]=[
  {
    id:'side-qingfan',island:'青帆集',title:'赶早潮的盐包',action:'mail',
    goal:'在青帆集读信笺，把邮件交给正确的收件人。',
    advice:'粗盐得赶在鱼获变味前送到。岛上谁靠腌鱼吃饭？',
    reward:{coins:2,item:'sailfish'},
  },
  {
    id:'side-shanmu',island:'杉木坞',title:'船匠留的干衣',action:'handover',passengers:1,
    goal:'在杉木坞上岛，把船上至少 1 名遇险者或渡客交给船匠。',
    advice:'驶近遇险者后用「救援」接人。回到杉木坞，上岛点「交接」送人。',
    reward:{coins:2,item:'turtle',aid:'patchHull'},
  },
  {
    id:'side-bailu',island:'白鹭灯屿',title:'三拍唤回灯',action:'signal',region:'浮标群岛',
    goal:'在白鹭灯屿按灯谱发完三拍，收到浮标群岛已测航口的回灯。',
    advice:'在岛上选好航口，照灯谱逐拍发送。发错一拍就从头再来。',
    reward:{coins:3,item:'ray'},
  },
  {
    id:'side-shuangwei',island:'双桅埠',title:'两碗热鱼汤',action:'handover',passengers:2,
    goal:'让至少 2 名遇险者或渡客同船抵达双桅埠，上岛后一起交接。',
    advice:'接起第一人后留一个舱位，找到第二人再回双桅埠。',
    reward:{coins:4,item:'dolphin',aid:'rescueBoat'},
  },
  {
    id:'side-tongding',island:'铜钉岛',title:'钟楼港的铜钉',action:'arrive',target:'钟楼港',
    goal:'把铜钉样件送进鸣钟群岛的钟楼港。',
    advice:'钟楼港在铜钉岛西北。把船驶进港池，港务员就会签收样件。',
    reward:{coins:3,item:'breaker'},
  },
  {
    id:'side-lansheng',island:'缆绳岛',title:'避礁埠的新缆',action:'arrive',target:'避礁埠',
    goal:'把新缆索送进断桅群礁的避礁埠。',
    advice:'避礁埠在缆绳岛东北。驶入港池时，码头上的工人会收下新缆。',
    reward:{coins:4,item:'windlass'},
  },
  {
    id:'side-xiansha',island:'弦沙岛',title:'月轮灯下的航迹',action:'cross',target:'月轮灯',
    goal:'从月牙环礁或远星洋出发，驾船穿过月轮灯海峡一次。',
    advice:'月轮灯在月牙环礁北端、远星洋南端。可先在外环埠或长帆渡补足口粮。',
    reward:{coins:5,item:'sailfish'},
  },
];

export function recordIslandQuest(w:World,action:Objective['action'],location:string,passengers=0) {
  for(const quest of islandQuests){
    if(w.progress.quests[quest.id]!=='active'||quest.action!==action)continue;
    if(location!==('target' in quest?quest.target:quest.island))continue;
    if(quest.action==='handover'&&passengers<quest.passengers)continue;
    w.progress.quests[quest.id]='ready';
  }
}

export function islandQuestHint(w:World,quest:IslandQuest) {
  if(quest.action==='handover'){
    const aboard=passengerCount(w.ship);
    if(aboard>=quest.passengers)return w.ship.phase==='ashore'&&w.ship.berth===quest.island
      ?'船上已有 '+aboard+' 人，点岛上的交接按钮把他们送上岸。'
      :'船上已有 '+aboard+' 人，驶回'+quest.island+'上岸交接。';
    const region=Object.values(regions).find(r=>r.places.some(p=>p.id===quest.island));
    if(region&&ferryPlan(w,region.id))return '本区剩余的遇险者不足。在'+region.id+'的正式港预约渡客，解缆后去'+quest.island+'交接。';
    if(aboard>0)return '船上已有 '+aboard+' 人，再接一人后回'+quest.island+'一起交接。';
  }
  const work=w.ship.voyage.islandWork[quest.island];
  const nextVoyage=w.ship.phase==='port'?'从这里再出航':'先靠正式港再出航';
  if(quest.action==='mail'&&work?.mail)
    return '本航次的邮件已签收。'+nextVoyage+'，回'+quest.island+'送下一封信。';
  if(quest.action==='signal'){
    const region=regions[quest.region],code=region.places.find(p=>p.id===quest.island)?.signal;
    if(code&&work&&work.signals>=code.length)
      return '本航次已收到回灯。'+nextVoyage+'，回'+quest.island+'重发灯谱。';
    if(!region.exits.some(e=>w.progress.charts[region.id]?.places.includes('航口/'+e.id)))
      return '先驶近'+region.id+'的一处航口，等航口出现在海图上，再回'+quest.island+'传讯。';
  }
  return quest.advice;
}
