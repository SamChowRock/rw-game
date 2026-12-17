import type { Ship } from './types.ts';
import type { DamageCause } from './loss-review.ts';

// A frame may contain several simulation steps. Only actual impacts should
// reach the renderer, never a restored HP value or a loss due to starvation.
const impacts=new WeakMap<Ship,number>();

export function damageHull(ship:Ship,amount:number,cause:DamageCause){
  const loss=Math.min(ship.hp,amount);
  if(loss<=0)return 0;
  ship.hp-=loss;
  const costs=ship.voyage.log?.costs;
  if(costs){
    costs.damage[cause]=(costs.damage[cause]??0)+loss;
    if(!ship.hp)costs.fatal=cause;
  }
  impacts.set(ship,(impacts.get(ship)??0)+loss);
  return loss;
}

export function consumeHullDamage(ship:Ship){
  const amount=impacts.get(ship)??0;
  if(amount)impacts.delete(ship);
  return amount;
}

export function cannonHit(s:Ship,damage:number,attack:string) {
  if(s.shield){
    s.shield=false;
    s.message='龟甲护板挡住'+attack+'，免受 '+damage+' 点船体伤害。';
    return;
  }
  const loss=damageHull(s,damage,'炮击');
  s.message=attack+'命中，船体损失 '+loss+' 点。';
}
