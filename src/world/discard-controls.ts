import { isConsumable, itemGrade, worldItemIds, worldItems, type WorldItem } from '../game/campaign.ts';
import { chartFragment, discardChartFragments } from './chart-fragments.ts';
import { button, el, write } from './dom.ts';
import { discardItem, spareItemCount } from './harbor.ts';
import { chartFragmentCount } from './shop-ledger.ts';
import type { World } from './types.ts';

type Discardable=WorldItem|typeof chartFragment.id;
function spareCount(w:World,id:string){
  if(id===chartFragment.id)return chartFragmentCount(w);
  return isConsumable(id)?spareItemCount(w,id):0;
}

export function createDiscardControls(act:(command:(w:World)=>unknown)=>void){
  const bag=el<HTMLDialogElement>('backpack-dialog'),grid=el('bag-items'),toggle=button('discard-toggle');
  const dialog=el<HTMLDialogElement>('discard-dialog'),quantity=el<HTMLInputElement>('discard-quantity');
  const confirm=button('discard-confirm');
  let world:World|undefined,pending:Discardable|null=null,choosing=false;

  function reset(){
    choosing=false;pending=null;
    if(dialog.open)dialog.close();
    write('discard-note','');
  }
  function showQuantity(){
    if(!world||!pending)return;
    const s=world.ship,item=pending,isChart=item===chartFragment.id,unit=isChart?'片':'件';
    const total=isChart?chartFragmentCount(world):s.inventory[item],spare=spareCount(world,item);
    const amount=quantity.valueAsNumber,valid=Number.isSafeInteger(amount)&&amount>=1&&amount<=spare;
    quantity.max=String(spare);
    confirm.disabled=!valid;button('discard-all').disabled=spare===0;
    const equipped=total-spare;
    const kind=isChart?chartFragment.kind:itemGrade(item)+'道具';
    write('discard-stock',kind+' · 持有 '+total+' '+unit+(equipped?'（已装 '+equipped+' 件）':'')+' · 可抛弃 '+spare+' '+unit);
    let preview='确认后背包剩余 '+(total-amount)+' '+unit+'。';
    if(amount===total)preview=!isChart&&s.loadout.includes(item)?'确认后保留已开舱的余弹，本格仍占用。':'确认后腾出 1 个道具格。';
    if(!valid)preview=spare?'请输入 1 至 '+spare+' 之间的整数。':'这些道具已装配。';
    write('discard-preview',preview);
  }
  function sync(){
    const w=world;
    if(!w)return;
    const hasSpare=chartFragmentCount(w)>0||worldItemIds.some(id=>spareItemCount(w,id)>0);
    if(!hasSpare)choosing=false;
    toggle.disabled=!hasSpare;
    toggle.setAttribute('aria-pressed',String(choosing));
    write('discard-toggle',choosing?'结束抛弃':'抛弃道具');
    grid.classList.toggle('discarding',choosing);
    for(const tile of grid.querySelectorAll<HTMLButtonElement>('button[data-gear]')){
      const id=tile.dataset.gear!;
      tile.disabled=choosing&&spareCount(w,id)===0;
    }
    if(dialog.open)showQuantity();
  }

  toggle.onclick=()=>{
    choosing=!choosing;
    write('discard-note',choosing?'请选择要抛弃的道具，已装配的件数会保留。':'');
    sync();
  };
  grid.addEventListener('click',event=>{
    const tile=event.target instanceof Element?event.target.closest<HTMLButtonElement>('button[data-gear]'):null;
    const id=tile?.dataset.gear;
    if(!choosing||!world||dialog.open||!id||id!==chartFragment.id&&!isConsumable(id)||!spareCount(world,id))return;
    pending=id;quantity.value='1';
    write('discard-item',id===chartFragment.id?chartFragment.name:worldItems[id].name);showQuantity();
    dialog.showModal();
  });
  quantity.oninput=showQuantity;
  button('discard-all').onclick=()=>{quantity.value=quantity.max;showQuantity();};
  button('discard-cancel').onclick=()=>dialog.close();
  dialog.addEventListener('keydown',event=>event.stopPropagation());
  dialog.addEventListener('close',()=>{if(!dialog.open)pending=null;});
  bag.addEventListener('close',()=>{if(!bag.open)reset();});
  el<HTMLFormElement>('discard-form').onsubmit=event=>{
    event.preventDefault();
    if(!world||!pending||!bag.open||!dialog.open)return;
    const item=pending,amount=quantity.valueAsNumber,expected=world;
    showQuantity();
    if(confirm.disabled)return;
    pending=null;dialog.close();
    act(w=>{
      if(w!==expected)return;
      const removed=item===chartFragment.id?discardChartFragments(w,amount):discardItem(w,item,amount);
      write('discard-note',removed?w.ship.message:'可抛弃数量已变化，请重新选择道具。');
    });
    if(!grid.contains(document.activeElement))(toggle.disabled?el('bag-items-title'):toggle).focus({preventScroll:true});
  };
  return (w:World)=>{
    if(w!==world){reset();world=w;}
    sync();
  };
}
