import { gear, isAid } from '../game/campaign.ts';
import { button, el, write } from './dom.ts';
import { gearEffects } from './labels.ts';
import { trappedNet } from './passage-events.ts';
import { resupplySlot, slotQuantity } from './resupply.ts';
import { gearCooldownSeconds, gearMotionBlock, patchPlan, waterBagGain } from './sailing.ts';
import { shipSlots } from './ship-upgrades.ts';
import { activeSounding, soundingInView } from './sounding.ts';
import { returnWindow } from './turnabout.ts';
import { seaBrakeActive } from './wind.ts';
import type { World } from './types.ts';

export function showGear(w:World,calmSpeed?:number){
  const s=w.ship,v=s.voyage,snag=trappedNet(s),stopped=seaBrakeActive(s);
  const remaining=(end:number)=>Math.ceil((end-v.ms)/1000)+' 秒';
  const turn=button('turn-around'),delay=gearCooldownSeconds(s,'aboutFace');
  const second=returnWindow(s);
  turn.hidden=!w.progress.aids.includes('aboutFace');
  turn.disabled=!!snag||stopped||delay>0;
  turn.classList.toggle('release',!!second?.ready);
  write('turn-label',second?.ready?'折返 '+remaining(second.until):delay?'掉头 '+delay+' 秒':'掉头');
  let visible=false;
  for(const slot of shipSlots){
    const equipped=s.loadout[slot],id=equipped??resupplySlot(s,slot)?.id;
    const b=button('use-'+slot);
    b.hidden=!id;
    if(!id)continue;
    visible=true;
    const wait=gearCooldownSeconds(s,id);
    const quantity=!equipped||isAid(id)?'':' ×'+slotQuantity(s,slot);
    const rounds=s.rounds[slot]?' · 余 '+s.rounds[slot]+' 轮':'';
    const release=id==='seaBrake'&&stopped;
    const blocked=gearMotionBlock(s,id);
    const follow=id==='aboutFace'&&second;
    let status='',busy=false;
    if(release)status='收锚 · 剩 '+remaining(v.seaBrakeUntil!);
    if(follow)status=(follow.ready?'可折返':'接人或打捞可折返')+' · '+remaining(follow.until);
    if(id==='calmSeas'&&calmSpeed!==undefined)status='本船受风 '+calmSpeed+' · 剩余 '+remaining(v.calmUntil!);
    if(id==='ballast'&&v.ballastGuard&&v.ballastGuard.until>v.ms)status='已压舱 · 剩余 '+remaining(v.ballastGuard.until);
    if(id==='windlass'&&s.anchorUntil>v.ms){status='稳船 '+remaining(s.anchorUntil);busy=true;}
    if(id==='turtle'&&s.shield){status='已展开';busy=true;}
    if(id==='ray'&&s.charge){status='已蓄能';busy=true;}
    if(id==='dolphin'&&s.escort){status='已就位 · E 接人';busy=true;}
    if(id==='rescueBoat'&&v.towedSurvivor){status='拖艇载客 1 人';busy=true;}
    if(id==='patchHull'){
      const plan=patchPlan(w);
      busy=!plan.cost;
      status=v.patchedHull?'本航次已用':plan.cost?'修 '+plan.cost+' · 余粮 '+plan.supplies+' · B 调整':
        s.supplies<2?'余粮不足':'船体完好';
    }
    if(id==='waterBag'&&equipped){
      const gain=waterBagGain(w);
      status=gain?'补给 +'+gain:'补给已满';busy=!gain;
    }
    const scan=id==='soundReefs'&&activeSounding(s);
    if(scan)status=(soundingInView(s).length?'前方有礁':'探测中')+' · '+remaining(scan.until);
    if(blocked)status=blocked;
    const timer=wait&&!release&&!scan&&!follow&&equipped?'冷却 '+wait+' 秒':'';
    write('gear-name-'+slot,[release?'':gear[id].name+quantity+rounds,status,timer,!equipped?'待补回':''].filter(Boolean).join(' · '));
    b.disabled=!equipped||busy||!!blocked||wait>0&&!release;
    b.classList.toggle('release',release||!!(follow&&follow.ready));
    b.title=equipped?gearEffects[id]:'本航次在海上再获得'+gear[id].name+'时，自动补回原槽。';
  }
  el('fitted-gear').hidden=!visible;
}
