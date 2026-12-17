import { actionRadius } from './atlas.ts';
import { button, el, write } from './dom.ts';
import { acceptInlet, activeReport, cancelInlet, inletReady, inletReports, inletSignal, inletVisible, localReport, markRadius, rescueInlet } from './inlet-rescue.ts';
import { courseTo } from './sea-passengers.ts';
import { shipLimit } from './ship-upgrades.ts';
import type { World } from './types.ts';

export function createInletUI(act:(command:(w:World)=>unknown)=>void){
  const desk=el('inlet-desk'),cue=button('inlet-cue');
  const title=document.createElement('h3'),count=document.createElement('span');
  const report=document.createElement('p'),terms=document.createElement('p'),action=document.createElement('button');
  count.className='rescue-count';terms.className='inlet-terms';
  action.type='button';action.id='inlet-action';
  action.onclick=()=>act(w=>w.ship.inlet?cancelInlet(w):acceptInlet(w));
  desk.append(count,title,report,terms,action);
  function update(node:HTMLElement,value:string){
    if(node.textContent!==value)node.textContent=value;
  }
  function details(){
    if(el('station-panel').hidden)button('station-toggle').click();
    else if(el('pane-overview').hidden)button('station-overview').click();
    desk.scrollIntoView({block:'nearest'});
    if(!action.hidden)action.focus({preventScroll:true});
  }
  const rescue=()=>act(rescueInlet);
  return (w:World)=>{
    const {ship:s,progress:p}=w,job=s.inlet,active=activeReport(w);
    const sailing=s.phase==='sailing',done=p.inletRescues?.includes(s.region);
    const site=active??localReport(w)??(done&&s.phase==='port'?inletReports.find(item=>item.region===s.region):undefined);
    if(!site||s.phase==='lost'||s.phase==='setup'){
      desk.hidden=cue.hidden=true;
      return false;
    }
    const signal=inletSignal(w),step=job?.trail??0,here=s.region===site.region;
    const ready=inletReady(w),full=s.aboard>=shipLimit(w,'berths');
    const course=signal?signal.label+' · '+courseTo(s.point,signal.point):'';
    const clue=site.marks[step-1]?.clue??site.notice;
    const completed=!active&&done;
    const location=here?'':'回到'+site.region+'继续搜救。';
    const handIn='送往灯塔、友岛或正式港交接';
    const target=signal?.kind==='survivor';
    const instruction=full?'舱满，请先交接乘客':ready?'接人上船 E':'靠近至 '+actionRadius+' 单位按 E';
    if(!el('station-panel').hidden&&!el('pane-overview').hidden){
      desk.hidden=false;
      update(count,'已救 '+(p.inletRescues?.length??0)+' / '+inletReports.length);
      update(title,'岛后搜救 · '+site.title);
      update(report,completed?site.person+'已平安上岸。':
        job?.aboard?'“'+site.reply+'” '+handIn+'。':
        target?course+'。'+instruction+'。':location+clue);
      const search=job?.aboard||target?'':step===site.marks.length?
        '找举红旗的遇险者，靠近至 '+actionRadius+' 单位按 E 接人。':
        '距蓝白浮标 '+markRadius+' 单位内读线索，须留 1 舱。';
      update(terms,completed?'在潮门湾、松门峡、蓝瓷海和珍珠浅湾留意搜救通报。':
        (!target&&signal?course+'。':'')+search+'交接另得 '+site.bonus+' 金币。'+
        (!job?.aboard?'偏航耗粮翻倍，留足回程补给。':''));
      action.hidden=!!job?.aboard||!!completed;
      update(action,job?'撤下线索':'接下搜救');
    }
    cue.hidden=!!completed||(!sailing&&s.phase!=='port'&&s.phase!=='ashore')||
      (!job&&sailing&&!inletVisible(w,site.marks[0].point));
    if(!cue.hidden){
      const hint=!job?'岛后搜救 · '+site.title+'  ›':
        job.aboard?site.person+'在船上 · '+(course||handIn):
        !here?location:target?course+'\n'+instruction:course?course+(step?'\n'+clue:''):'搜救 · '+clue;
      write('inlet-cue',hint);
      cue.classList.toggle('ready',ready);
      const handler=ready?rescue:details;
      if(cue.onclick!==handler){
        if(ready)cue.removeAttribute('aria-controls');
        else cue.setAttribute('aria-controls','inlet-desk');
        cue.title=ready?'按 E 或点击接人':'查看岛后搜救通报';
        cue.onclick=handler;
      }
    }
    return ready;
  };
}
