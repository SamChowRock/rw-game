import { gear, isAid, skillIds, type Gear } from '../game/campaign.ts';
import { choices, el, select, write } from './dom.ts';
import { createDiscardControls } from './discard-controls.ts';
import { createGearGrid } from './gear-grid.ts';
import { atShipyard, canFit, fit } from './harbor.ts';
import { gearEffects } from './labels.ts';
import { blueprintIds, hasFitting, shipSlots } from './ship-upgrades.ts';
import type { World } from './types.ts';

export function backpackControls(act:(command:(w:World)=>unknown)=>void){
  const updateGrid=createGearGrid();
  const updateDiscard=createDiscardControls(act);
  for(const jump of el('backpack-nav').querySelectorAll('button')){
    const heading=el(jump.getAttribute('aria-controls')!);
    jump.onclick=()=>{
      heading.focus({preventScroll:true});
      heading.scrollIntoView({block:'start'});
    };
  }
  for(const slot of shipSlots){
    const control=select('equip-'+slot);
    control.onchange=()=>act(w=>fit(w,slot,(control.value||null) as Gear|null));
  }
  return (w:World)=>{
    const ship=w.ship;
    const items=skillIds.filter(id=>ship.inventory[id]>0||ship.loadout.includes(id));
    const bagItems=[...items,...blueprintIds.filter(id=>!hasFitting(w,id)&&ship.fragments[id]?.length)];
    const skills=[...new Set(w.progress.aids.filter(isAid))];
    for(const slot of shipSlots){
      const equipped=ship.loadout[slot],control=select('equip-'+slot);
      control.closest('label')!.hidden=slot>=ship.loadout.length;
      if(slot>=ship.loadout.length){control.disabled=true;continue;}
      const options:[string,string][]=[['','空槽']];
      for(const id of [...items,...skills]){
        if(id!==equipped&&!canFit(w,slot,id))continue;
        const rounds=equipped===id?ship.rounds[slot]:0;
        const detail=rounds?' · 余 '+rounds+' 轮':isAid(id)?' · 技能':' ×'+ship.inventory[id];
        options.push([id,gear[id].name+detail]);
      }
      choices(control,options,equipped??'');
      control.disabled=!canFit(w,slot,null);
      control.title=equipped?gearEffects[equipped]:'空槽';
    }
    const notes:string[]=[];
    if(!atShipyard(w))notes.push('到正式港或登上任一友岛即可换装。');
    if(ship.rounds.some(n=>n>0))notes.push('直航飞鱼舱用完余弹后会腾出槽位。');
    write('outfit-note',notes.join(''));
    el('outfit-note').hidden=!notes.length;
    write('bag-item-count',bagItems.length+' 种');
    write('bag-skill-count',skills.length+' 项');
    const itemGrid=el('bag-items');
    updateGrid(itemGrid,bagItems,w,30);
    updateGrid(el('bag-skills'),skills,w,10);
    write('bag-space','空余 '+(itemGrid.childElementCount-bagItems.length)+' 格');
    updateDiscard(w);
    el('bag-empty').hidden=bagItems.length>0;
    el('skills-empty').hidden=skills.length>0;
  };
}
