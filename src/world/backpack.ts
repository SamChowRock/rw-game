import { aidIds, gear, isAid, worldGearTuning, worldItemIds, type Gear } from '../game/campaign.ts';
import { chartFragment, chartFragmentUseReason, useChartFragment } from './chart-fragments.ts';
import { button, choices, el, select, write } from './dom.ts';
import { createDiscardControls } from './discard-controls.ts';
import { createGearGrid, type BagItem } from './gear-grid.ts';
import { atShipyard, canFit, fit, fitEmptySlot, maxFitQuantity, slotCapacity, slotQuantity } from './harbor.ts';
import { gearEffects } from './labels.ts';
import { createOutfitControls } from './outfit-controls.ts';
import { firstOutfitDue, passageSpare, takePassageSpare } from './passage-gear.ts';
import { resupplySlot } from './resupply.ts';
import { patchPlan } from './sailing.ts';
import { chartFragmentCount } from './shop-ledger.ts';
import { blueprintIds, hasFitting, shipSlots } from './ship-upgrades.ts';
import type { World } from './types.ts';

export function backpackControls(act:(command:(w:World)=>unknown)=>void){
  let shownWorld:World|undefined;
  const updateGrid=createGearGrid(id=>{
    if(shownWorld&&atShipyard(shownWorld))act(w=>fitEmptySlot(w,id));
  });
  const updateDiscard=createDiscardControls(act);
  const updateOutfits=createOutfitControls(act);
  const bag=el<HTMLDialogElement>('backpack-dialog'),use=button('use-chart-fragment'),result=el('chart-fragment-result');
  const spare=button('take-passage-spare');
  const limit=select('patch-limit');
  for(let n=1;n<=worldGearTuning.patchLimit;n++)limit.add(new Option(n+' 点',String(n)));
  limit.onchange=()=>act(w=>{
    const value=Number(limit.value);
    if(Number.isInteger(value)&&value>=1&&value<=worldGearTuning.patchLimit)w.ship.patchLimit=value;
  });
  spare.onclick=()=>{
    act(takePassageSpare);
    if(spare.hidden)el('bag-items-title').focus();
  };
  use.onclick=()=>act(w=>{
    useChartFragment(w);
    write('chart-fragment-result',w.ship.message);
    if(!chartFragmentCount(w)&&document.activeElement===use)result.focus({preventScroll:true});
  });
  for(const jump of el('backpack-nav').querySelectorAll('button')){
    const heading=el(jump.getAttribute('aria-controls')!);
    jump.onclick=()=>{
      heading.focus({preventScroll:true});
      heading.scrollIntoView({block:'start'});
    };
  }
  for(const slot of shipSlots){
    const control=select('equip-'+slot),quantity=select('equip-count-'+slot);
    for(let n=1;n<=slotCapacity;n++)quantity.add(new Option(n+' 件',String(n)));
    control.onchange=()=>act(w=>{
      const id=(control.value||null) as Gear|null;
      return fit(w,slot,id,id?maxFitQuantity(w,slot,id):0);
    });
    quantity.onchange=()=>act(w=>fit(w,slot,w.ship.loadout[slot],Number(quantity.value)));
  }
  return (w:World)=>{
    const ship=w.ship,training=firstOutfitDue(w);
    if(!bag.open||w!==shownWorld)write('chart-fragment-result','');
    shownWorld=w;
    const spareId=passageSpare(w);
    spare.hidden=!spareId;
    if(spareId)write('take-passage-spare','补领'+gear[spareId].name+' ×1');
    const items=worldItemIds.filter(id=>ship.inventory[id]>0||ship.loadout.includes(id));
    const bagItems:BagItem[]=[...items];
    const fragments=chartFragmentCount(w);
    if(fragments)bagItems.push(chartFragment.id);
    bagItems.push(...blueprintIds.filter(id=>!hasFitting(w,id)&&ship.fragments[id]?.length));
    use.hidden=!fragments;
    const reason=chartFragmentUseReason(w);
    use.disabled=!!reason;
    write('chart-fragment-hint',fragments?(reason||'消耗 1 片，随机抄录'+ship.region+'的一幅海图。已绘图幅也可能抽中。'):'');
    const learned=aidIds.filter(id=>w.progress.aids.includes(id));
    const notes:string[]=[];
    if(learned.includes('aboutFace'))notes.push('直接按 R 可掉头。装配后，还可在接人或打捞后立即折返。');
    for(const slot of shipSlots){
      const equipped=ship.loadout[slot],control=select('equip-'+slot),quantity=select('equip-count-'+slot);
      control.closest<HTMLElement>('.equip-slot')!.hidden=slot>=ship.loadout.length;
      if(slot>=ship.loadout.length)continue;
      const refill=resupplySlot(ship,slot);
      const empty=refill&&!equipped?gear[refill.id].name+' · 待补回':'空槽';
      if(refill)notes.push('海上新得的'+gear[refill.id].name+'可补回槽'+(slot+1)+'，最多补至 '+refill.quantity+' 件。');
      const options:[string,string][]=[['',empty]];
      for(const id of [...items,...learned]){
        const optionalStarter=ship.loadout.includes('turtle')&&equipped!=='turtle'&&(id==='cruise'||id==='sailfish');
        if(training&&id!==equipped&&id!=='turtle'&&!optionalStarter)continue;
        if(id!==equipped&&!canFit(w,slot,id))continue;
        const rounds=equipped===id?ship.rounds[slot]:0;
        const detail=rounds?' · 余 '+rounds+' 轮':id==='aboutFace'?' · 可折返':isAid(id)?' · 技能':'';
        options.push([id,gear[id].name+detail]);
      }
      choices(control,options,equipped??'');
      control.disabled=!canFit(w,slot,null);
      control.title=equipped?gearEffects[equipped]:empty;
      const hasQuantity=!!equipped&&!isAid(equipped);
      quantity.closest('label')!.hidden=!hasQuantity;
      if(hasQuantity){
        const packed=slotQuantity(ship,slot),available=Math.max(packed,maxFitQuantity(w,slot,equipped));
        quantity.value=String(packed);
        quantity.disabled=control.disabled;
        for(const option of quantity.options)option.disabled=Number(option.value)>available;
      }
    }
    el('patch-settings').hidden=!ship.loadout.includes('patchHull');
    if(!el('patch-settings').hidden){
      const plan=patchPlan(w);
      limit.value=String(plan.limit);
      write('patch-preview',plan.reason||'船体 '+ship.hp+' → '+plan.hp+'　补给 '+ship.supplies+' → '+plan.supplies+'　每航次限一次');
    }
    if(!atShipyard(w))notes.push('到正式港或登上任一友岛即可换装。');
    if(ship.rounds.some(n=>n>0))notes.push('打完当前飞鱼舱的余弹后，靠岸即可调整该槽。');
    if(ship.voyage.towedSurvivor)notes.push('拖艇载着 1 名乘客，「放艇救人」所在的槽已锁定。交接乘客后即可在岸上换装。');
    write('outfit-note',notes.join(''));
    el('outfit-note').hidden=!notes.length;
    write('bag-item-count',bagItems.length+' 种');
    write('bag-skill-count','已学 '+learned.length+' / '+aidIds.length);
    const itemGrid=el('bag-items');
    updateGrid(itemGrid,bagItems,w,30);
    updateGrid(el('bag-skills'),aidIds,w,0);
    write('bag-space','空余 '+(itemGrid.childElementCount-bagItems.length)+' 格');
    updateDiscard(w);
    updateOutfits(w);
    el('bag-empty').hidden=bagItems.length>0;
  };
}
