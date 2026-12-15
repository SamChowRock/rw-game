import { startPort } from './atlas.ts';
import { button, el } from './dom.ts';
import type { createPilotCoach } from './pilot-coach.ts';
import type { World } from './types.ts';

type Coach=ReturnType<typeof createPilotCoach>;

// The panel itself is the source of truth. A saved lesson starts with the
// panel closed, so a reload cannot stand in for the player's close action.
export function presentHarborTour(w:World,coach:Coach,save:()=>void){
  const {progress:p,ship:s}=w;
  if(s.phase!=='port'||s.berth!==startPort||p.tutorial)return false;
  let stage=p.pilotIntroPending;
  if(stage!=='station'&&stage!=='atlas')return false;

  const stationOpen=!el('station-panel').hidden;
  const atlasOpen=el<HTMLDialogElement>('atlas-dialog').open;
  if(coach.id==='tour-'+stage+'-close'&&!(stage==='station'?stationOpen:atlasOpen)){
    coach.close();
    stage=p.pilotIntroPending=stage==='station'?'atlas':'outfit';
    save();
    if(stage==='outfit')return false;
  }

  const station=stage==='station',open=station?stationOpen:atlasOpen;
  const id='tour-'+stage+(open?'-close':'-open');
  if(coach.id===id)return true;
  const accepted=!!p.quests['main-first'];
  const entry=button(station?'station-toggle':'map-toggle');
  const toggle=open?button(station?'station-close':'atlas-close'):entry;
  const offer=station&&open&&!accepted&&!button('quest-action').hidden;
  let title:string,speech:string;
  if(offer){
    title='1 / 3 · 领取「湾口试航」';
    speech='点右侧的领取按钮，或按回车接下第一单。想稍后再领，也可以先点「收起」或按 J。';
  }else if(station&&open){
    title='1 / 3 · 收起港务所';
    speech='「湾口试航」已领取。点右上角的「收起」或按 J，接着去海图上找找你的船。';
  }else if(station){
    title='1 / 3 · 打开港务所';
    speech='点右下角的「港务所」或按 J，'+(accepted?'查看已领取的「湾口试航」。':'领取第一份任务「湾口试航」。');
  }else if(open){
    title='2 / 3 · 收起海图';
    speech='图上的箭头就是你的船。以后可以在测过的水面上做标记。点「收起海图」或再按 M，回到港口。';
  }else{
    title='2 / 3 · 打开海图';
    speech=(accepted?'':'装好护板后，我会带你回来领「湾口试航」。')+'点右下角的「海图」或按 M，看看船停在哪里。';
  }
  const allowed=station&&open?[entry]:[];
  if(offer)allowed.unshift(toggle);
  coach.show({id,title,speech,targets:[offer?button('quest-action'):toggle],arrow:!open,allowed,
    key:(code,shift)=>{
      if(shift||code!==(station?'KeyJ':'KeyM')&&!(open&&code==='Escape'))return false;
      toggle.click();
      return true;
    }});
  return true;
}
