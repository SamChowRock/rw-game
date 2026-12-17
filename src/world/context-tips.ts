import { regions, routeDistance, startPort } from './atlas.ts';
import { el, write } from './dom.ts';
import { bearingDegrees, compassName } from './labels.ts';
import { lowSupplies } from './passage-events.ts';
import type { Place, Point, World } from './types.ts';

interface Conditions {
  findReady?:boolean;
  offCourse?:boolean;
  island?:Place;
  stationOpen:boolean;
  overview?:boolean;
}
// Only one-time tips have an id to remember. Task directions follow the actual quest.
interface Tip { id?:string; speech:string; target?:string }

export function contextTip(w:World,conditions:Conditions,eligible:(id:string)=>boolean):Tip|undefined {
  const {ship:s,progress:p}=w,{island,stationOpen}=conditions;
  if(s.phase==='port'&&s.berth===startPort&&!p.tutorial&&!p.pilotIntroPending&&p.pilotLessons?.outfit&&!p.quests['main-first']){
    if(!stationOpen)return {target:'quest-track',speech:'点「打开任务」，领取「湾口试航」。'};
    if(conditions.overview===false)return {target:'station-overview',speech:'点「航线与任务」，回到「湾口试航」任务卡。'};
    return {target:'quest-action',speech:'点金色按钮或按回车，领取「湾口试航」。'};
  }
  if(s.phase==='sailing'&&!stationOpen){
    if(conditions.findReady&&eligible('first-find'))
      return {id:'first-find',target:'passage-use',speech:'够得着了！按 F 或点金箭头指的按钮，就能收下这份沿途发现。'};
    if(island&&!w.progress.pilotLessons?.['island-land']&&!w.progress.pilotLessons?.['island-services']&&eligible('island-moor'))
      return {id:'island-moor',target:'moor',speech:island.name+'的青绿双尾旗是友岛的标记。点「靠泊」系缆，登岛就能存档。'};
    if(s.supplies<=lowSupplies&&eligible('low-supplies'))
      return {id:'low-supplies',speech:s.voyage.headSea?'逆浪中无法补给，尽量少横移。可掉头沿原路返航。':'余粮只剩 '+s.supplies+' 点。找缠白带的补给桶，靠近按 F 打捞，或驶回正式港免费补满。'};
    if(conditions.offCourse&&eligible('off-course')){
      const nearest:Point=[...s.point];
      routeDistance(regions[s.region],s.point,nearest);
      const back=compassName(bearingDegrees(s.point,nearest));
      return {id:'off-course',speech:'偏航了，补给消耗加倍。看准水道，朝'+back+'方掌舵。遇到岔路可按 M 看来时的岸线。'};
    }
  }
  if(s.phase==='moored'&&island&&!w.progress.pilotLessons?.['island-services']&&eligible('island-land'))
    return {id:'island-land',target:'land',speech:'缆绳系好了。按 E 或点「上岛」踏上'+island.name+'，这段航程就会存下来。'};
  if(s.phase==='ashore'&&island&&eligible('island-services'))
    return {id:'island-services',target:stationOpen?'station-services':'station-toggle',speech:'已登上'+island.name+'。在「岛务与补给」可以交接乘客、办邮务和购买补给。'};
}

export function createContextTips(remember:(id:string)=>void){
  const card=el('context-tip');
  let showing:{id:string;world:World;until:number}|undefined,target:HTMLElement|undefined;
  return (w:World,blocked:boolean,conditions:Conditions)=>{
    const seen=w.progress.pilotLessons,now=performance.now();
    const eligible=(id:string)=>!seen?.[id]||showing?.id===id&&showing.world===w&&now<showing.until;
    const tip=seen&&!blocked?contextTip(w,conditions,eligible):undefined;
    const next=tip?.target?el(tip.target):undefined;
    if(target!==next){
      target?.classList.remove('context-tip-target');
      next?.classList.add('context-tip-target');
      if(next?.id==='quest-action')el('station-keys').dataset.defaultButton=next.id;
      else if(target?.id==='quest-action')delete el('station-keys').dataset.defaultButton;
      target=next;
    }
    card.hidden=!tip;
    if(!tip)return;
    if(tip.id&&!seen?.[tip.id]){
      showing={id:tip.id,world:w,until:now+9000};
      remember(tip.id);
    }
    write('context-tip-speech',tip.speech);
  };
}
