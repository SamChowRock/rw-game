import { distance, regions } from './atlas.ts';
import { trackedLeg } from './itineraries.ts';
import { missingChartQuest } from './quests.ts';
import { addMarker, chartShowsPlace, courseStatus, knownRoute, setDestination } from './survey.ts';
import type { Marker, Point, World } from './types.ts';

interface NavigationOffer {
  advice:string;
  target?:{name:string; point:Point; existing?:Marker};
  previous?:Marker;
}

// Each choice is for one local leg. Crossing a strait never silently replaces
// a personal destination or discloses the coordinates of an uncharted site.
export function itineraryNavigation(w:World):NavigationOffer|undefined{
  const {ship:s,progress:p}=w;
  if(s.phase!=='sailing'&&s.phase!=='port')return;
  const route=trackedLeg(w);
  if(!route)return;
  const lamp=route.next?.id;
  const visual=!!lamp&&!p.lights[lamp]&&!!missingChartQuest(p,s.region);
  const mouth=visual||!!lamp&&!!p.lights[lamp];
  const name=lamp?lamp+(mouth?'航口':''):route.port;
  const id=lamp?(mouth?'航口/':'')+lamp:route.port;
  const site=regions[s.region].places.find(place=>place.id===id);
  const previous=p.markers.find(m=>m.id===p.destination);
  const current=previous?'当前导航至「'+previous.label+'」。':'';
  const hint=visual?'目视航行，请提前转舵进湾找灯。':'';
  if(!site||!chartShowsPlace(p,s.region,site)){
    return {advice:current+name+'航路尚未测通，请先目视探路。'};
  }
  const point=site.point;
  const same=(m:Marker)=>s.region===m.region&&distance(m.point,point)<1e-6;
  if(courseStatus(p,s,{region:s.region,point})==='arrived'){
    const action=!lamp?'靠港取件。':visual?'目视航行，请进湾找灯。':mouth?'手动掌舵穿峡。':'请向航标发信。';
    return {advice:'已抵达'+name+'。'+action};
  }
  const path=knownRoute(p,s.region,s.point,{region:s.region,point});
  if(!path?.length||path.some(leg=>leg.region!==s.region)){
    return {advice:current+'前往'+name+'的本地航路尚未测通，请先沿航线探路。'};
  }
  if(previous&&same(previous)){
    const alias=previous.label===name?'':'（标记「'+previous.label+'」）';
    const slot=s.loadout.indexOf('cruise');
    const steer=s.cruise?'巡航中。':slot<0?'请手动掌舵。':'航行时可按 Shift+'+(slot+1)+' 发动巡航。';
    return {advice:'已导航至'+name+alias+'。'+hint+steer};
  }
  const advice=current+(s.cruise?'切换目的地将停止巡航。':previous?'切换后保留原标记。':'可将本段目标设为海图目的地。')+hint;
  return {advice,target:{name,point,existing:p.markers.find(same)},previous};
}

export function followItinerary(w:World){
  const {ship:s,progress:p}=w,target=itineraryNavigation(w)?.target;
  if(!target)return false;
  const marker=target.existing??addMarker(p,s.region,target.point,target.name);
  if(!marker)return false;
  setDestination(p,marker.id);
  const cruising=!!s.cruise;
  s.cruise=null;
  s.message='已设本段目的地「'+target.name+'」。'+
    (cruising?'原巡航已停止，收起引航台后可重新发动巡航。':'航行时可按 M 更改目的地。');
  return true;
}
