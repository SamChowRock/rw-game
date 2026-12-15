import { startPort } from './atlas.ts';
import { button, el, write } from './dom.ts';
import type { Phase, World } from './types.ts';
import { stockAtBerth } from './shop-stock.ts';

const pages=['overview','services','shop','notebook','guide'] as const;
type Page=typeof pages[number];

export function createStationPanel(onPageChange:()=>void){
  const scene=el('scene'),panel=el('station-panel'),toggle=button('station-toggle');
  const water=el('water-hud'),scroll=el('station-scroll');
  let page:Page='overview',opener:HTMLElement=toggle;
  let lastWorld:World|undefined,lastPhase:Phase|undefined,lastBerth:string|null=null;

  function selectPage(next:Page){
    page=next;
    for(const id of pages){
      button('station-'+id).setAttribute('aria-pressed',String(id===page));
      el('pane-'+id).hidden=id!==page;
    }
    scroll.scrollTop=0;
  }
  for(const id of pages)button('station-'+id).onclick=()=>{selectPage(id);onPageChange();};

  function display(open:boolean){
    panel.hidden=!open;
    scene.classList.toggle('station-open',open);
    toggle.setAttribute('aria-expanded',String(open));
    water.inert=open&&lastPhase==='sailing';
  }
  return {
    isOpen:()=>!panel.hidden,
    open(from:HTMLElement,quest=false){
      opener=from;
      display(true);
      selectPage('overview');
      // Focus the whole group: opening the task must not preselect a locked-in route.
      const action=button('quest-action'),routes=el('quest-post-routes');
      const taskTarget=!routes.hidden?routes:action.hidden?el('quest-title'):action;
      const target=quest?taskTarget:el('station-keys');
      target.focus({preventScroll:true});
      if(quest)target.scrollIntoView({block:'nearest'});
    },
    close(returnTo?:HTMLElement){
      display(false);
      (returnTo??(opener.getClientRects().length?opener:toggle)).focus({preventScroll:true});
    },
    sync(w:World,heading:string){
      const {phase,berth,loadout}=w.ship;
      const port=phase==='port',ashore=phase==='ashore';
      const services=port||ashore||phase==='sailing'&&loadout.includes('bearing');
      button('station-services').hidden=!services;
      button('station-shop').hidden=!stockAtBerth(w);
      write('station-services',port?'港口整备':ashore?'岛务与补给':'航标测距');
      write('station-label',heading);
      if(lastWorld!==w||lastPhase!==phase||lastBerth!==berth){
        const wasInside=panel.contains(document.activeElement);
        lastWorld=w;lastPhase=phase;lastBerth=berth;
        opener=toggle;
        const guided=berth===startPort&&w.progress.pilotIntroPending&&!w.progress.tutorial;
        display(port&&!guided||ashore);
        selectPage('overview');
        if(wasInside)(panel.hidden?toggle:el('panel-heading')).focus({preventScroll:true});
      }else if(!services&&page==='services')selectPage('overview');
    },
  };
}
