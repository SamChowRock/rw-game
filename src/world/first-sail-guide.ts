import { portLocation, startPort, village } from './atlas.ts';
import { button, el, write } from './dom.ts';
import { nearbyRaft } from './sailing.ts';
import { shipLimit } from './ship-upgrades.ts';
import { firstSailWindLimit } from './wind.ts';
import type { Progress, World } from './types.ts';

export type SailLesson=NonNullable<Progress['firstSailLesson']>;

const quay=portLocation(startPort).place.point;
// Keep the first steering exercise on the water. The seaward leg of the
// western pier runs due east, so a keyboard correction can be shown directly.
export function firstHelmAdvice(w:World){
  const {ship:s,progress:p}=w;
  if(p.firstSailLesson!=='rescue'||s.phase!=='sailing'||s.region!==village||
    s.lastPort!==startPort||p.tutorial||s.cruise||s.point[0]>1215)return '';
  const offset=s.point[1]-quay[1];
  const limit=firstSailWindLimit(w);
  if(limit&&Math.abs(offset)<30)return '引航员稳帆 · 受风上限 '+limit+' · 沿白线按住 → 接人';
  if(Math.abs(offset)>=15)return offset<0?'偏北了 · 按住 →，短按 ↓ 修回白线':'偏南了 · 按住 →，短按 ↑ 修回白线';
  return '沿白线按住 →，靠近救生圈接人';
}
const lessons={
  helm:{
    title:'把船驶出栈桥',button:'向东掌舵',key:'→',code:'ArrowRight',
    speech:'船长，航线向东。按住右方向键，或点下面的按钮驶出栈桥。留意左上角的航迹，横风会把船吹离航线。松舵后船会滑行一段，再随风漂。',
  },
  rescue:{
    title:'接起遇险者',button:'接人上船',key:'E',code:'KeyE',
    speech:'看，橙色救生圈！已经到救援距离了。按 E 把人拉进救援舱，再送到灯塔、友岛或正式港交接。',
  },
} as const;

export function sailLessonDue(w:World):SailLesson|undefined {
  const {ship,progress}=w,lesson=progress.firstSailLesson;
  if(!lesson||ship.phase!=='sailing'||ship.lastPort!==startPort||ship.region!==village||progress.tutorial)return;
  if(lesson==='helm')return lesson;
  if(lesson==='rescue'&&ship.aboard<shipLimit(w,'berths')&&nearbyRaft(w))return lesson;
}

export function createSailGuide(perform:(step:SailLesson,code?:string)=>void){
  const dialog=el<HTMLDialogElement>('sailing-guide'),action=button('sailing-guide-action');
  let step:SailLesson='helm';
  dialog.oncancel=event=>event.preventDefault();
  action.onclick=()=>{if(dialog.open)perform(step);};
  return {
    isOpen:()=>dialog.open,
    open(lesson:SailLesson){
      step=lesson;
      const text=lessons[step];
      dialog.dataset.step=step;
      write('sailing-guide-title',text.title);
      write('sailing-guide-speech',text.speech);
      write('sailing-guide-label',text.button);
      write('sailing-guide-key',text.key);
      action.setAttribute('aria-keyshortcuts',text.key==='→'?'ArrowRight':text.key);
      dialog.showModal();
    },
    press(code:string){
      if(code===lessons[step].code){perform(step,code);return true;}
      return false;
    },
    close:()=>dialog.close(),
  };
}
