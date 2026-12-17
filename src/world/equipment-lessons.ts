import { gear, isAid } from '../game/campaign.ts';
import { firstOutfitDue } from './passage-gear.ts';
import { button, el, select } from './dom.ts';
import { approachingLookout, lookoutShot } from './encounters.ts';
import { canFit } from './harbor.ts';
import { gearEffects } from './labels.ts';
import type { createPilotCoach } from './pilot-coach.ts';
import { gearCooldownSeconds } from './sailing.ts';
import { shipSlots, slotForKey, slotNames } from './ship-upgrades.ts';
import type { World } from './types.ts';

// Only an award from a live transaction starts this lesson. Restores and starter skills establish a baseline.
export function recordSkillAward(w:World,previousCount:number){
  const p=w.progress;
  if(!p.pilotLessons||p.pilotLessons.skill||p.pilotNewSkill||p.aids.length<=previousCount)return;
  const first=p.aids.slice(previousCount).find(isAid);
  if(first)p.pilotNewSkill=first;
}

type Coach=ReturnType<typeof createPilotCoach>;
type Step=Parameters<Coach['show']>[0];
export function createEquipmentLessons(coach:Coach,remember:(id:string)=>void,
  afterFit:(depart:boolean)=>void,refresh:()=>void){
  const bag=el<HTMLDialogElement>('backpack-dialog'),entry=button('open-outfit');
  let departAfterFit:World|undefined;
  el('bag-skills').addEventListener('click',event=>{
    if(coach.id==='equip-skill-find'&&event.target instanceof Element&&event.target.closest('button.coach-target')){
      button('coach-action').click();
    }
  });

  function show(step:Step){
    coach.show(step);
    return true;
  }
  function finish(id:string){
    remember(id);
    coach.close();
    refresh();
  }
  function openBag(id:string,title:string,speech:string){
    return show({id,title,speech,targets:[entry],arrow:true,key:(code,shift)=>{
      if(code!=='KeyB'||shift)return false;
      entry.click();
      return true;
    }});
  }
  function outfit(w:World){
    const s=w.ship,fitted=s.loadout.indexOf('turtle');
    const intro=w.progress.pilotIntroPending==='outfit';
    if(intro&&!bag.open&&coach.id!=='equip-stowed'){
      return openBag('equip-open','3 / 3 · 打开背包',fitted>=0?
        '龟甲护板已装好。按 B 或点「背包与装配」，看看它在哪个槽位。':
        '最后，点右下角的「背包与装配」或按 B。我们把一件龟甲护板装上船。');
    }
    if(fitted>=0&&bag.open){
      const targets:HTMLElement[]=[button('backpack-close')],allowed:HTMLElement[]=[];
      const other=shipSlots.find(slot=>slot!==fitted&&canFit(w,slot,null));
      let optional='';
      if(other!==undefined){
        const equipped=s.loadout[other];
        targets.push(select('equip-'+other));
        if(equipped){
          optional=slotNames[other]+'的'+gear[equipped].name+'按 Shift+'+(other+1)+' 发动。';
          if(!isAid(equipped))allowed.push(select('equip-count-'+other));
        }else{
          const choices=(['sailfish','cruise'] as const).filter(id=>canFit(w,other,id));
          if(choices.length)optional=slotNames[other]+'可选'+choices.map(id=>gear[id].name).join('或')+'，也可留空。';
          for(const id of choices){
            const tile=bag.querySelector<HTMLButtonElement>('button[data-gear='+id+']');
            if(tile)targets.push(tile);
          }
        }
      }
      const next=!w.progress.quests['main-first']?'收包后去领「湾口试航」。':
        intro?'收包后可直接出航。':'现在收起背包。';
      return show({id:'equip-stowed',title:'装配完成 · 龟甲护板 1/1',speech:'护板在'+slotNames[fitted]+'，出海后按 Shift+'+(fitted+1)+' 展开。'+optional+next,targets,allowed,key:(code,shift)=>{
        if(shift||!['KeyB','Escape'].includes(code))return false;
        bag.close();return true;
      }});
    }
    if(fitted>=0){
      const depart=departAfterFit===w;
      departAfterFit=undefined;
      remember('outfit');
      if(coach.id?.startsWith('equip-'))coach.close();
      afterFit(depart);
      return false;
    }
    if(!bag.open)return openBag('equip-open','新手任务 · 装配道具','先装一件龟甲护板。点右下角的「背包与装配」，或按 B 打开背包。');
    if(s.inventory.turtle<=0)return show({id:'equip-replace',title:'补领一件护板',speech:'护板已经离开背包。点「补领龟甲护板」，拿上首航用的这一件。',targets:[button('take-passage-spare')]});
    const slots=shipSlots.filter(slot=>canFit(w,slot,'turtle'));
    if(!slots.length)return show({id:'equip-locked',title:'装备槽暂时锁定',speech:'这次没有可以换装的槽位。保持距离，从哨岛射程外绕行；后续炮圈锁定后横向驶离。',targets:[],action:{label:'记住绕行路线',run:()=>{
      const depart=departAfterFit===w;
      departAfterFit=undefined;
      bag.close();
      finish('outfit');
      if(depart)afterFit(true);
    }}});
    const empty=slots.some(slot=>s.loadout[slot]===null);
    const targets=slots.map(slot=>select('equip-'+slot)) as HTMLElement[];
    const tile=el('bag-items').querySelector<HTMLElement>('button[data-gear="turtle"]');
    if(empty&&tile)targets.unshift(tile);
    return show({id:'equip-fit',title:'装配道具 · 龟甲护板 0/1',speech:empty?
      '点亮框里的「龟甲护板」，把它装入第一个空槽。想换个位置，也可以在上方的槽位菜单里选择它。':
      '槽位已经装满。在一个可换装的槽位选择「龟甲护板」，原来装在这里的物品或技能会留在背包里。',targets});
  }
  function lookout(w:World){
    const {ship:s}=w,slot=shipSlots.find(n=>s.loadout[n]==='turtle');
    if(coach.id==='equip-fire'&&s.shield){finish('lookout');return false;}
    const alert=el('alert');
    const sparse=!!w.progress.lights['湾口灯'];
    const warning='前方是西湾哨岛，距岛 150 单位内会遭岸炮攻击。'+(sparse?'橙圈追船，变红后横向驶出。':'暗灯下首轮跟船，后续橙圈变红时横向驶出。');
    if(slot!==undefined&&s.inventory.turtle>0&&!s.shield&&!gearCooldownSeconds(s,'turtle')){
      const use=button('use-'+slot);
      return show({id:'equip-fire',title:'展开龟甲护板',speech:warning+'点击'+slotNames[slot]+'的护板或按 Shift+'+(slot+1)+'，护住下一次命中。',targets:[use,alert],key:(code,shift)=>{
        if(slotForKey(code,shift)!==slot)return false;
        use.click();return true;
      }});
    }
    const advice=s.shield?'护板已展开，能挡一次命中。':slot!==undefined&&gearCooldownSeconds(s,'turtle')?'护板还在冷却，先绕开炮程。':'船上没有可发动的护板，沿炮程外缘绕行。';
    return show({id:'equip-evade',title:'认清哨岛的炮程',speech:warning+advice,targets:[alert],action:{label:'看清炮区，继续掌舵',run:()=>finish('lookout')}});
  }
  function skill(w:World){
    const id=w.progress.pilotNewSkill!;
    if(!bag.open)return openBag('equip-skill-open','学会了'+gear[id].name,'按 B 或点「背包与装配」，看看刚学会的「'+gear[id].name+'」在哪一格。');
    const tile=el('bag-skills').querySelector<HTMLElement>('[data-gear="'+id+'"]')!;
    const confirm=()=>{delete w.progress.pilotNewSkill;finish('skill');};
    return show({id:'equip-skill-find',title:'永久技能 · '+gear[id].name,speech:gearEffects[id]+' 靠岸可把它装进装备槽，航行时按 Shift 加槽号发动。点技能格可装入空槽，也可点「已找到技能」保留当前装配。',targets:[tile],action:{label:'已找到技能',run:confirm}});
  }

  function sync(w:World){
    const p=w.progress,own=coach.id?.startsWith('equip-');
    if(!p.pilotLessons||coach.id&&!own||document.querySelector('dialog[open]:not(#backpack-dialog)'))return false;
    if(firstOutfitDue(w))return outfit(w);
    if(p.pilotNewSkill&&!p.pilotLessons.skill&&p.aids.includes(p.pilotNewSkill))return skill(w);
    if(!bag.open&&!p.pilotLessons.lookout&&w.ship.phase==='sailing'&&!el('water-hud').inert&&
      (approachingLookout(w)||lookoutShot(w)))return lookout(w);
    return false;
  }
  return {sync,
    afterQuest(w:World,depart:boolean){
      if(!firstOutfitDue(w))return false;
      departAfterFit=depart?w:undefined;
      sync(w);
      return true;
    },
  };
}
