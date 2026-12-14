import type { Gear, WorldItem } from '../game/campaign.ts';
import { shipSlots, slotNames } from './ship-upgrades.ts';
import type { Ship } from './types.ts';

export const slotCapacity=3;
export function slotQuantity(s:Ship,slot:number) {
  return s.loadout[slot]?1+(s.slotReserves[slot]??0):0;
}

const refillable=new Set<Gear>(['sailfish','turtle','dolphin','ray','windlass','breaker','waterBag'] satisfies WorldItem[]);
function canRefill(id:Gear|null):id is WorldItem {
  return id!==null&&refillable.has(id);
}

// The original stack is a target, never a reservation against the hold.
export function resupplySlot(s:Ship,slot:number) {
  const target=s.voyage.resupplySlots?.[slot],current=s.loadout[slot];
  if(!target||!canRefill(target.id)||s.rounds[slot]||current!==null&&current!==target.id||
      !Number.isInteger(target.quantity)||target.quantity>slotCapacity||target.quantity<=slotQuantity(s,slot))return;
  return target;
}
export function rememberSpentSlot(s:Ship,slot:number) {
  const id=s.loadout[slot];
  if(s.phase!=='sailing'||!canRefill(id)||s.rounds[slot])return;
  const slots=s.voyage.resupplySlots??={};
  slots[slot]??={id,quantity:slotQuantity(s,slot)};
}
export function forgetSpentSlot(s:Ship,slot:number) {
  const slots=s.voyage.resupplySlots;
  if(!slots)return;
  delete slots[slot];
  if(!Object.keys(slots).length)delete s.voyage.resupplySlots;
}

// One new item can return to one slot. Prefer a disabled key over topping up a stack.
export function receiveAtSea(s:Ship,id:WorldItem) {
  s.inventory[id]++;
  const slots=shipSlots.filter(slot=>resupplySlot(s,slot)?.id===id);
  const slot=slots.find(slot=>s.loadout[slot]===null)??slots[0];
  if(slot===undefined)return '';
  const packed=slotQuantity(s,slot);
  s.loadout[slot]=id;
  s.slotReserves[slot]=packed;
  if(!resupplySlot(s,slot))forgetSpentSlot(s,slot);
  return '补回'+slotNames[slot]+' ×1';
}
