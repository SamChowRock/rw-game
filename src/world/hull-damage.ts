import type { Ship } from './types.ts';

// A frame may contain several simulation steps. Only actual impacts should
// reach the renderer, never a restored HP value or a loss due to starvation.
const impacts=new WeakMap<Ship,number>();

export function damageHull(ship:Ship,amount:number){
  const loss=Math.min(ship.hp,amount);
  if(loss<=0)return 0;
  ship.hp-=loss;
  impacts.set(ship,(impacts.get(ship)??0)+loss);
  return loss;
}

export function consumeHullDamage(ship:Ship){
  const amount=impacts.get(ship)??0;
  if(amount)impacts.delete(ship);
  return amount;
}
