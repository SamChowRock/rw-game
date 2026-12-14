import { aids, gear, isAid, itemGrade, type Gear } from '../game/campaign.ts';
import { chartFragment } from './chart-fragments.ts';
import { el, write } from './dom.ts';
import { slotQuantity } from './harbor.ts';
import { gearEffects } from './labels.ts';
import { chartFragmentCount } from './shop-ledger.ts';
import { blueprintEffect, blueprints, hasPage, isBlueprint, shipSlots, slotNames, type Blueprint } from './ship-upgrades.ts';
import type { World } from './types.ts';

// Reading order of the 4 × 3 atlas. Its last cell is a satchel for new gear.
const illustrations:readonly Gear[]=[
  'breaker','sailfish','turtle','dolphin','ray','windlass','flyingfish','net','cruise','survey','bearing',
];
export type BagItem=Gear|Blueprint|typeof chartFragment.id;

function itemInfo(id:BagItem){
  if(id===chartFragment.id)return {...chartFragment,sprite:null,unlock:''};
  if(isBlueprint(id))return {name:blueprints[id].name,kind:'改装图页',effect:'',sprite:11,unlock:''};
  const kind=isAid(id)?'永久技能':itemGrade(id)+'道具';
  const index=illustrations.indexOf(id);
  const sprite=index<0&&!isAid(id)&&id!=='waterBag'?11:index;
  return {name:gear[id].name,kind,effect:gearEffects[id],sprite,unlock:isAid(id)?aids[id].unlock:''};
}

function makeCell(id:BagItem){
  const row=document.createElement('li'),button=document.createElement('button');
  button.type='button';
  button.className='gear-cell';
  button.dataset.gear=id;
  const {name:label,kind,effect,sprite,unlock}=itemInfo(id);
  button.dataset.kind=kind;

  const art=document.createElement('span'),name=document.createElement('span');
  art.setAttribute('aria-hidden','true');
  if(sprite===null)art.className='chart-paper';
  else if(sprite<0){
    art.className='gear-art gear-skill-art';
    art.dataset.skill=id;
  }else{
    art.className='gear-art';
    art.style.backgroundPosition=(sprite%4)*100/3+'% '+Math.floor(sprite/4)*50+'%';
  }
  name.className='gear-name';
  name.textContent=label;
  const slot=document.createElement('span'),quantity=document.createElement('span');
  slot.className='gear-slot';quantity.className='gear-quantity';
  button.append(art,name,slot,quantity);
  row.append(button);
  return {id,kind,row,button,name,slot,quantity,effect,unlock,details:''};
}
type Cell=ReturnType<typeof makeCell>;

function updateCell(cell:Cell,w:World){
  const {id}=cell,s=w.ship;
  if(id===chartFragment.id){
    const count=chartFragmentCount(w);
    cell.quantity.textContent='×'+count;
    cell.details='持有 '+count+' 片。点道具栏的「使用海图碎片」抄录一幅。';
    return;
  }
  if(isBlueprint(id)){
    const {pages}=blueprints[id];
    const found=pages.filter(p=>hasPage(w,id,p.sea)).map(p=>p.sea);
    const missing=pages.filter(p=>!hasPage(w,id,p.sea)).map(p=>p.sea);
    cell.slot.textContent='图纸';
    cell.quantity.textContent=found.length+'/'+pages.length;
    cell.effect=blueprintEffect(w,id)+'。这套图页共占一个道具格，收齐自动安装。';
    cell.details='已收 · '+found.join('、')+'\n尚缺 · '+missing.join('、');
    return;
  }
  const equipped=shipSlots.filter(slot=>s.loadout[slot]===id);
  const stock=isAid(id)?0:s.inventory[id];
  const rounds=equipped.reduce<number>((sum,slot)=>sum+s.rounds[slot],0);
  cell.quantity.textContent=stock?'×'+stock:rounds?'余'+rounds+'轮':'';
  cell.slot.textContent=equipped.map(slot=>slotNames[slot]).join('·');
  const status=equipped.map(slot=>{
    const packed=isAid(id)?'':'已装 '+slotQuantity(s,slot)+' 件';
    const ammo=s.rounds[slot]?'（本舱余 '+s.rounds[slot]+' 轮）':'';
    return slotNames[slot]+packed+ammo;
  });
  if(isAid(id)){
    const learned=w.progress.aids.includes(id);
    cell.button.dataset.learned=String(learned);
    if(!equipped.length)cell.slot.textContent=learned?id==='aboutFace'?'按 R':'已学':'未学';
    status.unshift(learned?'已学会':'未学会');
  }
  if(stock)status.unshift('持有 '+stock+' 件');
  if(gear[id].cooldown)status.push('冷却 '+gear[id].cooldown/1000+' 秒');
  cell.details=status.join(' · ');
}

export function createGearGrid(equip:(id:Gear)=>void){
  const dialog=el<HTMLDialogElement>('backpack-dialog'),body=el('backpack-body'),tip=el('gear-tooltip');
  const cells=new Map<BagItem,Cell>();
  let active:Cell|null=null;

  function hide(){
    active?.button.removeAttribute('aria-describedby');
    active=null;tip.hidden=true;
  }
  function place(){
    if(!active||!dialog.open)return;
    const cell=active.button.getBoundingClientRect(),bounds=dialog.getBoundingClientRect(),scroll=body.getBoundingClientRect();
    if(cell.bottom<=scroll.top||cell.top>=scroll.bottom){hide();return;}
    const left=cell.left-bounds.left-dialog.clientLeft+(cell.width-tip.offsetWidth)/2;
    const below=cell.bottom-bounds.top-dialog.clientTop+5;
    const above=cell.top-bounds.top-dialog.clientTop-tip.offsetHeight-5;
    tip.style.left=Math.max(8,Math.min(left,dialog.clientWidth-tip.offsetWidth-8))+'px';
    tip.style.top=Math.max(8,below+tip.offsetHeight<=dialog.clientHeight-8?below:above)+'px';
  }
  function show(cell:Cell){
    if(!dialog.open)return;
    if(active!==cell)active?.button.removeAttribute('aria-describedby');
    active=cell;
    write('gear-tip-name',cell.name.textContent??'');
    write('gear-tip-kind',cell.id==='calmSeas'?'永久技能 · 高级':cell.kind);
    write('gear-tip-unlock',cell.unlock?'获取方式 · '+cell.unlock:'');
    write('gear-tip-effect',cell.effect);
    write('gear-tip-status',cell.details);
    tip.hidden=false;
    cell.button.setAttribute('aria-describedby',tip.id);
    place();
  }
  function getCell(id:BagItem){
    const existing=cells.get(id);
    if(existing)return existing;
    const cell=makeCell(id),button=cell.button;
    button.onmouseenter=button.onfocus=()=>show(cell);
    button.onclick=()=>{
      show(cell);
      if(id!==chartFragment.id&&!isBlueprint(id)&&!button.closest('.discarding'))equip(id);
    };
    button.onmouseleave=()=>{
      if(active!==cell)return;
      const focused=body.querySelector<HTMLButtonElement>('.gear-cell:focus-visible');
      const other=focused&&cells.get(focused.dataset.gear as BagItem);
      if(other)show(other);else hide();
    };
    button.onblur=()=>{if(active===cell&&!button.matches(':hover'))hide();};
    cells.set(id,cell);
    return cell;
  }
  dialog.addEventListener('pointerdown',e=>{
    if(active&&e.target instanceof Node&&!active.button.contains(e.target))hide();
  });
  body.addEventListener('scroll',place);
  window.addEventListener('resize',place);
  dialog.addEventListener('close',hide);

  return (list:HTMLElement,ids:readonly BagItem[],w:World,minimumSlots:number)=>{
    const entries=ids.map(getCell);
    for(const cell of entries)updateCell(cell,w);
    const current=list.querySelectorAll('button');
    const gridSize=minimumSlots?Math.max(minimumSlots,Math.ceil(ids.length/10)*10):ids.length;
    if(list.childElementCount!==gridSize||current.length!==ids.length||entries.some((cell,i)=>current[i]!==cell.button)){
      if(active&&list.contains(active.button)&&!ids.includes(active.id))hide();
      const rows=entries.map(cell=>cell.row);
      while(rows.length<gridSize){
        const vacant=document.createElement('li');
        vacant.className='gear-vacant';vacant.setAttribute('aria-hidden','true');
        rows.push(vacant);
      }
      const focused=document.activeElement;
      list.replaceChildren(...rows);
      if(focused instanceof HTMLButtonElement&&list.contains(focused))focused.focus({preventScroll:true});
    }
    if(active&&list.contains(active.button))show(active);
  };
}
