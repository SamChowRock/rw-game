import { voyages } from '../game/game.ts';
import { button, el, write } from './dom.ts';

export type PracticeMode='calm'|'swift';

export function practiceStation(record:(mode:PracticeMode,score:number)=>void,onClose:()=>void){
  const dialog=el<HTMLDialogElement>('practice-dialog');
  let mode:PracticeMode='calm',attempts=0,score=0,clock=0,lastCycle=-1;
  function draw(){
    el('training-needle').style.left=(clock%4000/40)+'%';
    write('training-count',attempts+'/5　'+score+' 分');
    button('training-flash').disabled=attempts>=5||lastCycle===Math.floor(clock/4000);
  }
  function transmit(){
    if(!dialog.open||attempts>=5||lastCycle===Math.floor(clock/4000))return;
    lastCycle=Math.floor(clock/4000);
    const delta=Math.abs(clock%4000-2000),rules=voyages[mode];
    const points=delta<=rules.perfect?150:delta<=rules.window?100:0;
    attempts++;score+=points;
    const result=points===150?'金区正中 +150':points===100?'绿区点亮 +100':'错过绿区';
    write('training-message',attempts===5?result+'。练习结束，共 '+score+' 分。':result+'。下一圈可再次发信。');
    if(attempts===5)record(mode,score);
    draw();
  }
  button('training-flash').onclick=transmit;
  button('training-close').onclick=()=>dialog.close();
  dialog.addEventListener('close',onClose);
  return {
    isOpen:()=>dialog.open,
    open(next:PracticeMode){
      mode=next;attempts=score=clock=0;lastCycle=-1;
      const rules=voyages[mode];
      write('training-title',(mode==='calm'?'缓潮':'急潮')+' · 点灯练习');
      write('training-info','每圈可发信一次。绿色窗口前后各 '+rules.window/1000+' 秒，金区前后各 '+rules.perfect/1000+' 秒。');
      write('training-message','等指针进入绿区，按空格或点「发信」。');
      el('training-zone').style.width=rules.window/20+'%';
      el('training-center').style.width=rules.perfect/20+'%';
      dialog.showModal();draw();button('training-flash').focus();
    },
    tick(ms:number){if(attempts<5){clock+=ms;draw();}},
    transmit,
  };
}
