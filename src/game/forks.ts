export type Fork={start:number;end:number;cut:number;gap:number;seed:number};
const plans=new Map<number,Fork[]>();
export function forks(map:number) {
  if (!plans.has(map)) {
    const starting=[.055,.212,.365,.549,.726,.845];
    plans.set(map,starting.flatMap((start,i)=>{
      const seed=map*31+i*17;
      const head=start+.009*Math.sin(seed), span=.068+.021*Math.cos(seed*.7);
      const pieces=1+(map+i*7)%3, pass=.012;
      const length=(span-(pieces-1)*pass)/pieces;
      const cut=[-.28,.18,-.16,.32,-.38,.12][(map+i)%6];
      return Array.from({length:pieces},(_,j)=>({
        start:head+j*(length+pass),end:head+j*(length+pass)+length,
        cut:cut+.08*Math.sin(seed+j),gap:(.14+.06*Math.sin(seed*.4+j))*(pieces===1?1:.78),seed:seed+j
      }));
    }));
  }
  return plans.get(map)!;
}
export function forkAt(map:number,f:number) {
  return forks(map).find(k=>f>k.start && f<k.end);
}
export function islandGap(fork:Fork,f:number) {
  const t=Math.max(0,Math.min(1,(f-fork.start)/(fork.end-fork.start)));
  const ridge=Math.sin(Math.PI*t);
  return fork.gap*ridge*ridge*(1+.23*Math.sin(5*Math.PI*t+fork.seed));
}
// Open a gap at the chosen divide, tapering it at both island tips.
export function splitOffset(lane:number,side:number,fork:Fork,f:number) {
  const bank=side<0 ? -1 : 1;
  const t=(lane-bank)/(fork.cut-bank);
  return lane+side*islandGap(fork,f)*Math.max(0,Math.min(1,t));
}
