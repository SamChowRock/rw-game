import { gear, isAid } from '../game/campaign.ts';
import { button, el } from './dom.ts';
import { applyOutfit, canUseOutfits, outfitItems, outfitName, outfitNumbers, recommendedOutfits, saveOutfit, type OutfitKey } from './outfit-presets.ts';
import { firstOutfitDue } from './passage-gear.ts';
import type { World } from './types.ts';

function action(label:string,handle:()=>void){
  const b=document.createElement('button');
  b.type='button';b.textContent=label;b.onclick=handle;
  return b;
}

function describe(w:World,key:OutfitKey){
  const items=outfitItems(w,key);
  if(!items)return '尚未保存';
  return items.slice(0,w.ship.loadout.length).map(item=>{
    if(!item)return '空槽';
    const {id,quantity}=item;
    let note='';
    if(isAid(id))note=w.progress.aids.includes(id)?'':'（未学）';
    else if(typeof key==='number')note=' ×'+quantity;
    else if(!w.ship.inventory[id])note='（缺货）';
    return gear[id].name+note;
  }).join('　/　');
}

export function createOutfitControls(act:(command:(w:World)=>unknown)=>void){
  const panel=el('outfit-presets'),toggle=button('outfit-presets-toggle');
  const list=document.createElement('div'),custom=document.createElement('div');
  const result=document.createElement('p'),hint=document.createElement('p');
  list.className='outfit-choices';custom.className='outfit-custom';
  result.setAttribute('role','status');
  panel.append(hint,list,custom,result);
  let shown:World|undefined,confirming:number|undefined,lastLoadout='';
  function swap(key:OutfitKey){
    act(w=>{
      confirming=undefined;
      result.textContent=applyOutfit(w,key);
      lastLoadout=loadout(w);
    });
  }
  const recommended=(Object.keys(recommendedOutfits) as (keyof typeof recommendedOutfits)[]).map(key=>{
    const b=action(outfitName(key),()=>swap(key));
    const summary=document.createElement('span');
    b.dataset.outfit=key;
    b.append(summary);list.append(b);
    return {b,summary,key};
  });
  const saved=outfitNumbers.map(key=>{
    const row=document.createElement('div'),title=document.createElement('strong'),summary=document.createElement('span');
    const name=outfitName(key);
    title.textContent=name;
    const use=action('套用',()=>swap(key));
    use.setAttribute('aria-label','套用'+name);
    const save=action('',()=>{
      if(!shown)return;
      if(shown.progress.outfitPresets?.[key]&&confirming!==key){
        confirming=key;
        result.textContent='将用上方的船上装配替换「'+name+'」。';
        sync(shown);
        return;
      }
      act(w=>{
        confirming=undefined;
        if(saveOutfit(w,key))result.textContent='已保存「'+name+'」 · '+describe(w,key)+'。';
      });
    });
    const cancel=action('取消',()=>{
      confirming=undefined;
      result.textContent='';
      if(shown)sync(shown);
      save.focus();
    });
    row.append(title,summary,use,save,cancel);custom.append(row);
    return {key,name,summary,use,save,cancel};
  });
  function loadout(w:World){return w.ship.loadout.join()+':'+w.ship.slotReserves.join();}
  function expand(open:boolean){
    confirming=undefined;
    result.textContent='';
    panel.hidden=!open;
    toggle.setAttribute('aria-expanded',String(open));
    if(open&&shown)sync(shown);
  }
  toggle.onclick=()=>expand(panel.hidden);
  el('backpack-dialog').addEventListener('close',()=>expand(false));
  function sync(w:World){
    toggle.hidden=firstOutfitDue(w)||!!w.progress.pilotNewSkill;
    if(shown!==w||toggle.hidden)expand(false);
    shown=w;
    if(panel.hidden)return;
    if(loadout(w)!==lastLoadout){
      lastLoadout=loadout(w);
      result.textContent='';
      confirming=undefined;
    }
    const enabled=canUseOutfits(w);
    hint.textContent=enabled?'点选方案按槽位换装，推荐道具尽量装满。缺货、未学或锁定时保留原槽。':
      '航行中仅可查看。抵达正式港或登上友岛后可套用和保存方案。';
    for(const {b,summary,key} of recommended){
      b.disabled=!enabled;summary.textContent=describe(w,key);
    }
    for(const {key,name,summary,use,save,cancel} of saved){
      const exists=!!w.progress.outfitPresets?.[key],pending=confirming===key;
      summary.textContent=describe(w,key);
      use.hidden=!exists||pending;
      save.disabled=use.disabled=cancel.disabled=!enabled;
      save.textContent=pending?'确认覆盖':exists?'覆盖':'保存当前';
      save.setAttribute('aria-label',save.textContent+(!exists?'到':'')+name);
      cancel.hidden=!pending;
    }
  }
  return sync;
}
