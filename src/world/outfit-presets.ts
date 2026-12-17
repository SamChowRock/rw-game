import { gear, isAid, type Gear } from '../game/campaign.ts';
import { atShipyard, canFit, fit, maxFitQuantity, slotCapacity, slotQuantity } from './harbor.ts';
import { firstOutfitDue } from './passage-gear.ts';
import { shipSlots, slotNames } from './ship-upgrades.ts';
import type { Progress, World } from './types.ts';

export const recommendedOutfits={
  voyage:{name:'远洋赶路',items:['cruise','sailfish','waterBag']},
  rescue:{name:'海上救援',items:['dolphin','rescueBoat','aboutFace']},
  danger:{name:'危险海域',items:['turtle','patchHull','ballast']},
  explore:{name:'自由探索',items:['survey','soundReefs','seaBrake']},
} as const satisfies Record<string,{name:string;items:readonly Gear[]}>;
export const outfitNumbers=[0,1,2] as const;
type Custom=typeof outfitNumbers[number];
export type OutfitKey=keyof typeof recommendedOutfits|Custom;
type Outfit=({id:Gear;quantity:number}|null)[];
export type OutfitPresets=Partial<Record<Custom,Outfit>>;

export function restoreOutfitPresets(p:Progress){
  const saved=p.outfitPresets;
  delete p.outfitPresets;
  if(!saved||typeof saved!=='object'||Array.isArray(saved))return;
  for(const index of outfitNumbers){
    const plan=saved[index];
    if(!Array.isArray(plan)||plan.length<2||plan.length>shipSlots.length)continue;
    const seen=new Set<Gear>();
    const valid=plan.every(entry=>{
      if(entry===null)return true;
      if(!entry||typeof entry.id!=='string'||!Object.hasOwn(gear,entry.id)||
        !Number.isInteger(entry.quantity)||entry.quantity<1||entry.quantity>slotCapacity)return false;
      if(!isAid(entry.id))return true;
      if(entry.quantity!==1||seen.has(entry.id))return false;
      seen.add(entry.id);
      return true;
    });
    if(valid)(p.outfitPresets??={})[index]=plan.map(item=>item&&{id:item.id,quantity:item.quantity});
  }
}

export function canUseOutfits(w:World){
  return (w.ship.phase==='port'||w.ship.phase==='ashore')&&atShipyard(w)&&!firstOutfitDue(w)&&!w.progress.pilotNewSkill;
}

export function saveOutfit(w:World,index:Custom){
  if(!canUseOutfits(w))return false;
  const saved=w.progress.outfitPresets??={};
  saved[index]=w.ship.loadout.map((id,i)=>id&&{id,quantity:slotQuantity(w.ship,i)});
  return true;
}

export function outfitName(key:OutfitKey){
  return typeof key==='number'?'自定义 '+(key+1):recommendedOutfits[key].name;
}

export function outfitItems(w:World,key:OutfitKey):Outfit|undefined{
  if(typeof key==='number')return w.progress.outfitPresets?.[key];
  return recommendedOutfits[key].items.map(id=>({id,quantity:isAid(id)?1:slotCapacity}));
}

// Plan a swap on a working copy. A slot that cannot be filled keeps its old
// contents, which can in turn reserve an item wanted by a different slot.
function planOutfit(w:World,items:Outfit,recommended:boolean){
  const s=w.ship,reasons:string[]=[];
  let changing=shipSlots.filter(slot=>{
    if(items[slot]===undefined||slot>=s.loadout.length)return false;
    if(canFit(w,slot,null))return true;
    reasons.push(slotNames[slot]+(s.rounds[slot]?'有余弹':'拖艇载人')+'，保留原装配');
    return false;
  });
  while(true){
    const ship={...s,loadout:[...s.loadout],slotReserves:[...s.slotReserves],
      voyage:{...s.voyage,resupplySlots:{...s.voyage.resupplySlots}}};
    const draft={...w,ship};
    for(const slot of changing)fit(draft,slot,null);
    // Allocate one per slot first, then pack extra copies in slot order.
    const failed=changing.find(slot=>items[slot]&&!fit(draft,slot,items[slot]!.id));
    if(failed!==undefined){
      const id=items[failed]!.id;
      const why=isAid(id)?w.progress.aids.includes(id)?'已装在其他槽':'未学':'缺货';
      reasons.push(slotNames[failed]+gear[id].name+why+'，保留原装配');
      changing=changing.filter(slot=>slot!==failed);
      continue;
    }
    for(const slot of changing){
      const item=items[slot];
      if(!item||item.quantity<=1)continue;
      const n=Math.min(item.quantity,maxFitQuantity(draft,slot,item.id));
      if(!recommended&&n<item.quantity)reasons.push(slotNames[slot]+gear[item.id].name+'库存不足，仅装 '+n+' 件');
      fit(draft,slot,item.id,n);
    }
    return {ship,reasons};
  }
}

export function applyOutfit(w:World,key:OutfitKey){
  if(!canUseOutfits(w))return '请在正式港或友岛靠岸后换装。';
  const items=outfitItems(w,key);
  if(!items)return '此处尚未保存方案。';
  const s=w.ship,{ship,reasons}=planOutfit(w,items,typeof key==='string');
  // Leave refill targets on untouched slots intact, including on friend islands.
  const changed=shipSlots.filter(i=>s.loadout[i]!==ship.loadout[i]||s.slotReserves[i]!==ship.slotReserves[i]);
  for(const slot of changed)fit(w,slot,null);
  for(const slot of changed)fit(w,slot,ship.loadout[slot],slotQuantity(ship,slot));
  const label=changed.length?reasons.length?'已部分套用':'已套用':'装配未变';
  const current=s.loadout.map((id,i)=>slotNames[i]+' '+(id?gear[id].name+(isAid(id)?'':' ×'+slotQuantity(s,i)):'空槽'));
  return label+'「'+outfitName(key)+'」 · '+current.join('、')+'。'+(reasons.length?reasons.join('。')+'。':'');
}
