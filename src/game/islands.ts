import { mapId } from './atlas.ts';
import { fish, slots } from './campaign.ts';
import { observeCourse } from './exploration.ts';
import { friendlyIsland, type Addressee } from './factions.ts';
import { lightLane, voyageGates, type State } from './game.ts';

export const mailReward = 3;
export const islandMail = {
  market: {name:'渔市摊主', clue:'请趁早潮收下这包粗盐，今天的鱼获要赶紧腌好。'},
  yard: {name:'船坊木匠', clue:'上次量好的船肋尺寸随信附上，修船要用的铜钉也到了。'},
  tower: {name:'守灯人', clue:'入夜前请换上随包送来的新灯芯，旧灯罩上的盐霜也该擦了。'},
} as const;
export const prices = {sailfish:2, turtle:3, breaker:3} as const;
export type Goods = keyof typeof prices;
export const resalePrice = 1;
export type IslandAction = {type:'mail'; to:Addressee} | {type:'signal'; pulse:'短'|'长'} |
  {type:'buy'|'sell'; item:Goods};

export function visitedIsland(s:State) {
  return s.phase==='ashore' && s.mode==='rescue' ? friendlyIsland(mapId(s),s.berth) : null;
}

export function islandProgress(s:State, shore:string) {
  return s.islandWork[shore] ?? {mail:false, signals:0};
}

export function canTrade(s:State, item:Goods, side:'buy'|'sell') {
  if (!Object.hasOwn(prices,item) || !visitedIsland(s)?.services.includes('trade')) return false;
  if (side==='buy') return s.vouchers >= prices[item];
  const equipped = slots.filter(slot => s.loadout[slot]===item).length;
  return s.inventory[item] > equipped;
}

export function islandAction(s:State, action:IslandAction):State {
  const island = visitedIsland(s);
  if (!island) return s;
  const work = islandProgress(s,island.shore);
  if (action.type==='mail') {
    if (work.mail) return s;
    if (action.to!==island.address) return {...s,message:'收件人对不上，请再读一遍信笺。'};
    return {...s, vouchers:s.vouchers+mailReward, message:islandMail[action.to].name+'已签收，领到 '+mailReward+' 张港券。',
      islandWork:{...s.islandWork,[island.shore]:{...work,mail:true}}};
  }
  if (action.type==='signal') {
    if (!island.services.includes('signal') || work.signals===island.signal.length) return s;
    const signals = action.pulse===island.signal[work.signals] ? work.signals+1 : 0;
    const islandWork = {...s.islandWork,[island.shore]:{...work,signals}};
    if (signals < island.signal.length) {
      return {...s,islandWork,message:signals ? '第 '+signals+' 拍已发出。' : '节拍有误，请从第一拍重新发送。'};
    }
    const index = s.marks.length, gate = voyageGates(s)[index];
    const lane = gate===undefined ? 0 : lightLane(s,index);
    const chart = observeCourse(mapId(s),s.chart,gate ?? 1,gate ?? 1,()=>lane);
    return {...s,islandWork,chart,message:'收到回灯，已测绘'+(gate===undefined?'海区出口':'下一座航标')+'附近的水道。'};
  }
  const {item,type} = action;
  if (!canTrade(s,item,type)) return s;
  const buying = type==='buy';
  return {...s, vouchers:s.vouchers+(buying ? -prices[item] : resalePrice),
    inventory:{...s.inventory,[item]:s.inventory[item]+(buying ? 1 : -1)},
    message:(buying ? '已购入' : '已售出')+fish[item].name+'一件。'};
}
