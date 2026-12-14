import type { Ship } from './types.ts';

export function returnWindow(s:Ship){
  const turn=s.voyage.returnTurn;
  if(turn&&turn.until>s.voyage.ms&&s.loadout.includes('aboutFace'))return turn;
}

// Only a successful pickup after the first turn lets the player double back.
export function rewardPickup(s:Ship){
  const turn=returnWindow(s);
  if(!turn||turn.ready)return;
  turn.ready=true;
  s.message+='　还可按 R 折返一次。';
}
