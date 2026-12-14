import { button, el, write } from './dom.ts';

interface CoachStep {
  id:string;
  title:string;
  speech:string;
  targets:HTMLElement[];
  allowed?:HTMLElement[];
  key?:(code:string,shift:boolean)=>boolean;
  action?:{label:string;run:()=>void};
  arrow?:boolean;
  meter?:HTMLElement;
}

// Lessons point at the same controls that handle ordinary gameplay, including native selects.
export function createPilotCoach(releaseHelm:()=>void){
  const card=el('pilot-coach'),action=button('coach-action'),extra=el('coach-extra');
  let step:CoachStep|undefined;
  const controls=()=>[...(step?.targets??[]),...(!action.hidden?[action]:[]),...(step?.allowed??[])];
  const allowed=(target:EventTarget|null)=>target instanceof Node&&controls().some(node=>node.contains(target));
  const stop=(event:Event)=>{event.preventDefault();event.stopImmediatePropagation();};
  for(const type of ['pointerdown','mousedown','click','dblclick','change','submit','contextmenu']){
    window.addEventListener(type,event=>{if(step&&!allowed(event.target))stop(event);},true);
  }
  document.addEventListener('cancel',event=>{if(step)stop(event);},true);
  function clearMarks(){
    for(const node of step?.targets??[])node.classList.remove('coach-target','coach-arrow');
  }
  function focusable(){
    return controls().filter(node=>node.matches('button,select,input,summary,[tabindex]')&&
      !node.matches(':disabled')&&node.getClientRects().length);
  }
  function position(){
    card.classList.remove('align-right','above-tools');
    const overlaps=()=>{
      const box=card.getBoundingClientRect();
      return step?.targets.some(node=>{
        const target=node.getBoundingClientRect();
        return box.left<target.right+10&&box.right>target.left-10&&box.top<target.bottom+10&&box.bottom>target.top-10;
      });
    };
    if(overlaps())card.classList.add('align-right');
    if(overlaps())card.classList.add('above-tools');
  }
  function close(){
    clearMarks();step=undefined;card.hidden=true;delete card.dataset.step;
    el('scene').append(card);
  }
  window.addEventListener('resize',()=>{if(step)position();});
  action.onclick=()=>step?.action?.run();
  return {
    get id(){return step?.id;},
    show(next:CoachStep){
      const changed=step?.id!==next.id||step?.targets.length!==next.targets.length||next.targets.some((node,i)=>node!==step?.targets[i]);
      if(!step)releaseHelm();
      if(changed)clearMarks();
      step=next;
      const parent=document.querySelector('dialog[open]:modal')??el('scene');
      if(card.parentElement!==parent)parent.append(card);
      card.dataset.step=next.id;
      write('coach-title',next.title);write('coach-speech',next.speech);
      action.hidden=!next.action;
      if(next.action)write('coach-action',next.action.label);
      if((next.meter??null)!==extra.firstElementChild){
        extra.replaceChildren(...(next.meter?[next.meter]:[]));
      }
      for(const node of next.targets){
        node.classList.add('coach-target');
        node.classList.toggle('coach-arrow',!!next.arrow);
      }
      card.hidden=false;
      if(changed){
        const first=focusable()[0];
        if(first?.closest('#station-scroll,#backpack-body'))first.scrollIntoView({block:'nearest'});
        first?.focus({preventScroll:true});
        position();
      }
    },
    press(code:string,target:HTMLElement|null,shift:boolean){
      if(!step)return false;
      if(step.key?.(code,shift))return true;
      const items=focusable();
      if(code==='Tab'){
        const index=target?items.indexOf(target):-1;
        items[(index+(shift?-1:1)+items.length)%items.length]?.focus({preventScroll:true});
        return true;
      }
      if(allowed(target)&&target instanceof HTMLSelectElement&&code!=='Escape')return false;
      if(allowed(target)&&(code==='Enter'||code==='NumpadEnter'||code==='Space')&&target instanceof HTMLButtonElement){
        target.click();return true;
      }
      return true;
    },
    close,
  };
}
