// Steer toward successive points on the requested channel using the same helm
// as the player. Voyage progress and wall time diverge when steering.
import { advance, bow, maxHelmAngle, shipTime, voyageRules, type State } from '../src/game/game.ts';
import { mapId } from '../src/game/atlas.ts';
import { tracks } from '../src/game/exploration.ts';

export function sailTo(s:State, target:number, lane:number, flash=false):State {
  const duration=voyageRules(s).duration, track=tracks[mapId(s)-1];
  while (s.phase==='sailing' && target-shipTime(s)>1e-6) {
    const next=Math.min(target,shipTime(s)+duration*.006);
    const point=bow(s).point, aim=track.lanePosition(next/duration,lane);
    const bearing=Math.max(-maxHelmAngle,Math.min(maxHelmAngle,Math.atan2(aim[1]-point[1],aim[0]-point[0])));
    const aimed=advance(s,{type:'aim',bearing,now:s.last});
    // Re-evaluate the approach while the bow swings. Near the signal, use the
    // distance actually sailed to stop at the crossing even during a turn.
    const distance=target-shipTime(s);
    const time=Math.min(1200,(next-shipTime(s))/Math.max(.15,Math.cos(bearing)));
    let nextState=advance(aimed,{type:'frame',now:s.last+time+1e-5});
    if (shipTime(nextState)>target+.01) {
      let lo=0,hi=time+1e-5;
      for(let i=0;i<20 && hi-lo>.001;i++){
        const mid=(lo+hi)/2, probe=advance(aimed,{type:'frame',now:s.last+mid});
        if (shipTime(probe)-shipTime(s)<distance) lo=mid;
        else {hi=mid;nextState=probe;}
      }
    }
    s=nextState;
  }
  return flash ? advance(s,{type:'flash',now:s.last}) : s;
}
