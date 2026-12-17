import { button, el, write } from './dom.ts';
import type { Voyage } from './types.ts';

export function createInstrumentMode(storage?:Storage){
  const key='fog-harbor-full-instruments',scene=el('scene'),toggle=button('instruments-mode');
  let always=false,current:Voyage|undefined,quietSince=0;
  try {always=storage?.getItem(key)==='true';} catch { /* Session only. */ }
  function display(){
    scene.toggleAttribute('data-compact',!!current&&!always&&current.ms-quietSince>=8000);
  }
  function update(){
    toggle.setAttribute('aria-pressed',String(always));
    toggle.title=always?'按 H 启用自动收起，遇险时展开':'平稳航行 8 秒后收起详细读数，按 H 常显';
    write('instruments-label',always?'常显仪表':'自动仪表');
    display();
  }
  update();
  toggle.onclick=()=>{
    always=!always;
    try {storage?.setItem(key,String(always));} catch { /* Session only. */ }
    update();
  };
  // Use the voyage clock so time spent on charts and in the backpack never counts.
  return (voyage?:Voyage,warning=false)=>{
    if(voyage&&(voyage!==current||warning))quietSince=voyage.ms;
    current=voyage;
    toggle.hidden=!voyage;
    display();
  };
}
