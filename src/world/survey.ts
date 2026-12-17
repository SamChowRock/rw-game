import { entryInset, hasSailed, headSeaCost, headSeaDepth, headSeaProgress, unitsPerSupply } from './head-seas.ts';
import {actionRadius,bearing,distance,dockRadius,harborReef,landAt,regions,routeRadius,segmentFraction,sight,village} from './atlas.ts';
import {harborReefOpen} from './passage-gear.ts';
import {isInletCoast} from './inlets.ts';
import {canSeeAtSea, daylight} from './daylight.ts';
import type { World } from './types.ts';
import {cruisingSpeed,towingSpeed} from './ship-upgrades.ts';
import type {Exit,Marker,Place,Point,Progress,Region,Ship,Survey} from './types.ts';

export const oceanRegions=Object.values(regions).filter(r=>r.id!==village);
export const oceanLights=[...new Set(oceanRegions.flatMap(r=>r.exits.filter(e=>e.to!==village).map(e=>e.id)))];
export function worldCoverage(p:Progress){
  return {seas:oceanRegions.filter(r=>hasSailed(p,r.id)).length,lights:oceanLights.filter(id=>p.lights[id]).length};
}
export function hasChartedWorld(p:Progress){
  const {seas,lights}=worldCoverage(p);
  return seas===oceanRegions.length&&lights===oceanLights.length;
}
export function isRescuedRaft(progress:Progress,place:Place){
  return place.kind==='raft'&&progress.rescued.includes(place.id);
}
export function chartShowsPlace(progress:Progress,region:string,place:Place){
  if(place.id===harborReef.id)return !harborReefOpen(progress)&&isMapped(progress,region,place.point);
  if(place.reef)return !!progress.lights?.[place.reef.lamp]&&isMapped(progress,region,place.point);
  return !!progress.charts[region]?.places.includes(place.id)&&!isRescuedRaft(progress,place);
}

export const cellSize=48;
export const cellKey=([x,y]:Point)=>Math.floor(x/cellSize)+','+Math.floor(y/cellSize);
function inside(r:Region,[x,y]:Point){return x>=0&&y>=0&&x<=r.width&&y<=r.height;}
function chartKey(r:Region,[x,y]:Point){
  return cellKey([Math.max(0,Math.min(x,r.width-.001)),Math.max(0,Math.min(y,r.height-.001))]);
}
export function isMapped(progress:Progress,id:string,p:Point){
  const r=regions[id];
  return !!r&&inside(r,p)&&!!progress.charts[id]?.cells[chartKey(r,p)];
}
function surveyPlaces(progress:Progress,r:Region,chart:Survey,contains:(point:Point)=>boolean){
  for(const place of r.places){
    if(place.kind==='seamark'||place.reef&&!progress.lights?.[place.reef.lamp])continue;
    if(contains(place.point)&&!chart.places.includes(place.id)){
      chart.places.push(place.id);
      chart.cells[chartKey(r,place.point)]=1;
    }
  }
}
export function surveyTile(progress:Progress,r:Region,column:number,row:number,cellsPerSide:number){
  const chart=progress.charts[r.id]??={cells:{},places:[]};
  const left=column*cellsPerSide,top=row*cellsPerSide;
  const right=Math.min(left+cellsPerSide,Math.ceil(r.width/cellSize));
  const bottom=Math.min(top+cellsPerSide,Math.ceil(r.height/cellSize));
  const tile=new Set<string>();
  let added=0;
  for(let y=top;y<bottom;y++)for(let x=left;x<right;x++){
    const key=x+','+y;
    tile.add(key);
    if(!chart.cells[key]){
      chart.cells[key]=1;
      added++;
    }
  }
  surveyPlaces(progress,r,chart,point=>tile.has(chartKey(r,point)));
  if(added)routeCache.delete(progress);
  return added;
}
// A lookout, purchased tile or chart reward still maps its full stated area.
// Only passive observations follow the night horizon and the bow lamp.
export function observeAtSea(w:World){
  const light=daylight(w),s=w.ship;
  if(light.radius===sight||!light.lamp)return observe(w.progress,s.region,s.point,light.radius);
  observe(w.progress,s.region,s.point,sight,point=>canSeeAtSea(w,point,light));
}
export function observe(progress:Progress,id:string,p:Point,radius=sight,contains=(point:Point)=>distance(point,p)<=radius){
  const r=regions[id];
  if(!r||!progress.visited.includes(id)||!inside(r,p)||!Number.isFinite(radius)||radius<0)return;
  const chart=progress.charts[id]??={cells:{},places:[]};
  const here=chartKey(r,p);
  let changed=!chart.cells[here];
  const xmin=Math.max(0,Math.floor((p[0]-radius)/cellSize)),xmax=Math.min(Math.ceil(r.width/cellSize)-1,Math.floor((p[0]+radius)/cellSize));
  const ymin=Math.max(0,Math.floor((p[1]-radius)/cellSize)),ymax=Math.min(Math.ceil(r.height/cellSize)-1,Math.floor((p[1]+radius)/cellSize));
  for(let y=ymin;y<=ymax;y++)for(let x=xmin;x<=xmax;x++){
    const key=x+','+y;
    if(chart.cells[key])continue;
    const center:Point=[(x*cellSize+Math.min((x+1)*cellSize,r.width))/2,(y*cellSize+Math.min((y+1)*cellSize,r.height))/2];
    if(contains(center)){chart.cells[key]=1;changed=true;}
  }
  chart.cells[here]=1;
  const known=chart.places.length;
  surveyPlaces(progress,r,chart,contains);
  if(progress.destination&&(changed||known!==chart.places.length))routeCache.delete(progress);
}
function markerSiteName(progress:Progress,region:string,p:Point,existing=false):string|null{
  const r=regions[region],chart=progress.charts[region];
  if(!Object.hasOwn(regions,region)||!chart||!progress.visited.includes(region)||!inside(r,p))return null;
  const site=r.places.find(s=>distance(s.point,p)<1&&chartShowsPlace(progress,region,s));
  if(!site){
    if(!isMapped(progress,region,p))return null;
    // Retain a captain's old chart notes where new land replaced surveyed water.
    // These positions remain outside cruise range. New pins still require water.
    const bank=landAt(r,p);
    if(bank&&!(existing&&(isInletCoast(bank)||r.places.some(site=>site.id===bank&&site.kind==='pirate'))))return null;
  }
  return site&&!isRescuedRaft(progress,site)?site.name:'海图标记';
}
export function addMarker(progress:Progress,region:string,p:Point,label?:string):Marker|null{
  const name=markerSiteName(progress,region,p);
  if(name===null)return null;
  const id=globalThis.crypto?.randomUUID?.()??('mark-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2));
  const marker:Marker={region,id,point:[...p],label:label?.trim()||name};
  progress.markers.push(marker);
  return marker;
}
export function removeMarker(progress:Progress,id:string){
  progress.markers=progress.markers.filter(m=>m.id!==id);
  if(progress.destination===id)progress.destination=null;
}
// Old or damaged saves can contain markers that the player could never place.
export function cleanMarkers(progress:Progress){
  const ids=new Set<string>();
  progress.markers=(Array.isArray(progress.markers)?progress.markers:[]).filter(m=>{
    if(!m||typeof m.id!=='string'||!m.id||ids.has(m.id)||typeof m.label!=='string'||typeof m.region!=='string'||
      !Array.isArray(m.point)||m.point.length!==2||!m.point.every(Number.isFinite)||
      markerSiteName(progress,m.region,m.point,true)===null)return false;
    ids.add(m.id);return true;
  });
  if(!ids.has(progress.destination??''))progress.destination=null;
}
export function setDestination(progress:Progress,id:string|null){
  cleanMarkers(progress);
  if(id===null||progress.markers.some(m=>m.id===id))progress.destination=id;
}
export function nextKnownExit(progress:Progress,from:string,to:string):Exit|null{
  if(from===to||!regions[from])return null;
  const seen=new Set([from]),pending:{region:string;first:Exit|null}[]=[{region:from,first:null}];
  for(let i=0;i<pending.length;i++)for(const e of regions[pending[i].region].exits){
    if(seen.has(e.to)||!progress.crossings.includes(e.id))continue;
    const first=pending[i].first??e;
    if(e.to===to)return first;
    pending.push({region:e.to,first});seen.add(e.to);
  }
  return null;
}

type Location={region:string;point:Point};
const portsByRegion=Object.fromEntries(Object.values(regions).map(r=>[r.id,r.places.filter(p=>p.kind==='port')]));
interface Edge {to:number;cells:string[];heading:number;seam?:string}
interface Node extends Location {edges:Edge[]}
const nodes:Node[]=[],byLocation=new Map<string,number>();
function node(region:string,p:Point){
  const key=region+':'+p.map(n=>Math.round(n*100)).join(',');
  const old=byLocation.get(key);if(old!==undefined)return old;
  const id=nodes.length;
  nodes.push({region,point:p,edges:[]});byLocation.set(key,id);
  return id;
}
const lerp=(a:Point,b:Point,t:number):Point=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
// Split a segment at every grid line so even a tiny diagonal through an unknown cell is checked.
function waterCells(r:Region,a:Point,b:Point){
  const breaks=[0,1];
  for(const axis of [0,1] as const){
    const lo=Math.min(a[axis],b[axis]),hi=Math.max(a[axis],b[axis]);
    for(let grid=(Math.floor(lo/cellSize)+1)*cellSize;grid<hi;grid+=cellSize)breaks.push((grid-a[axis])/(b[axis]-a[axis]));
  }
  breaks.sort((x,y)=>x-y);
  const cells=new Set([chartKey(r,a),chartKey(r,b)]);
  for(let i=1;i<breaks.length;i++)cells.add(chartKey(r,lerp(a,b,(breaks[i]+breaks[i-1])/2)));
  // At most 180 units for the player's approach, 40 units for a charted leg.
  const steps=Math.ceil(distance(a,b)/5);
  for(let i=0;i<=steps;i++)if(landAt(r,lerp(a,b,i/(steps||1))))return null;
  return [...cells];
}
function join(a:number,b:number,seam?:string){
  if(a===b||nodes[a].edges.some(e=>e.to===b))return;
  const cells=seam?[]:waterCells(regions[nodes[a].region],nodes[a].point,nodes[b].point);
  if(!cells)return;
  for(const [from,to] of [[a,b],[b,a]]){
    const start=nodes[from];
    const mouth=seam&&regions[start.region].exits.find(exit=>exit.id===seam);
    const heading=mouth?Math.atan2(mouth.normal[1],mouth.normal[0]):bearing(start.point,nodes[to].point);
    start.edges.push({to,cells,heading,seam});
  }
}
function buildGraph(){
  const epsilon=1e-9;
  for(const r of Object.values(regions)){
    const segments=r.routes.flatMap(line=>line.slice(1).map((b,i)=>({a:line[i],b,cuts:[0,1]})));
    // A lane inside the harbor circle is reachable from the quay. Without the
    // short link a ship can take the pier to the hub, then sail back into port.
    for(const {a,b} of segments.slice())for(const {point} of portsByRegion[r.id]){
      const foot=lerp(a,b,segmentFraction(point,a,b)),gap=distance(foot,point);
      if(gap>1e-6&&gap<=dockRadius)segments.push({a:point,b:foot,cuts:[0,1]});
    }
    for(const s of segments){
      const dx=s.b[0]-s.a[0],dy=s.b[1]-s.a[1],len=distance(s.a,s.b);
      if(!len)continue;
      for(const other of segments){
        const ex=other.b[0]-other.a[0],ey=other.b[1]-other.a[1],det=dx*ey-dy*ex;
        const ox=other.a[0]-s.a[0],oy=other.a[1]-s.a[1];
        if(Math.abs(det)>1e-6){
          const t=(ox*ey-oy*ex)/det,u=(ox*dy-oy*dx)/det;
          // Lamp branches and quay links meet the lane at a computed endpoint.
          // Its projected fraction can be just above one or below zero.
          if(t>epsilon&&t<1-epsilon&&u>=-epsilon&&u<=1+epsilon)s.cuts.push(t);
        }else if(Math.abs(ox*dy-oy*dx)<.01){
          for(const p of [other.a,other.b]){
            const t=((p[0]-s.a[0])*dx+(p[1]-s.a[1])*dy)/(len*len);
            if(t>epsilon&&t<1-epsilon)s.cuts.push(t);
          }
        }
      }
      const cuts=[...new Set(s.cuts)].sort((a,b)=>a-b);
      let last=node(r.id,s.a);
      for(let i=1;i<cuts.length;i++){
        const lo=cuts[i-1],hi=cuts[i],count=Math.ceil(len*(hi-lo)/40);
        for(let k=1;k<=count;k++){
          // Keep an exact mouth at the boundary, including y=0 at 松针灯.
          const next=node(r.id,k===count&&hi===1?s.b:lerp(s.a,s.b,lo+(hi-lo)*k/count));
          join(last,next);last=next;
        }
      }
    }
  }
  for(const r of Object.values(regions))for(const e of r.exits){
    const back=regions[e.to].exits.find(b=>b.id===e.id)!;
    join(node(r.id,e.point),node(e.to,back.point),e.id);
  }
}
function* nearbyLegs(region:string,p:Point){
  if(!nodes.length)buildGraph();
  for(let i=0;i<nodes.length;i++){
    const a=nodes[i];
    if(a.region!==region)continue;
    for(const edge of a.edges){
      if(edge.seam||edge.to<=i)continue;
      const b=nodes[edge.to],point=lerp(a.point,b.point,segmentFraction(p,a.point,b.point));
      const gap=distance(p,point);
      if(gap<=routeRadius)yield {a:i,b:edge.to,heading:edge.heading,point,gap};
    }
  }
}
function routeApproach(progress:Progress,region:string,p:Point){
  const r=regions[region],chart=progress.charts[region];
  const mapped=(a:Point,b:Point)=>waterCells(r,a,b)?.every(cell=>chart.cells[cell]);
  let best:{node:number;other:number;point:Point}|null=null,gap=routeRadius,along=Infinity;
  for(const leg of nearbyLegs(region,p)){
    if(leg.gap>gap||!mapped(p,leg.point))continue;
    for(const end of [leg.a,leg.b]){
      const remaining=distance(leg.point,nodes[end].point);
      if((leg.gap<gap||remaining<along)&&mapped(leg.point,nodes[end].point)){
        best={node:end,other:end===leg.a?leg.b:leg.a,point:leg.point};gap=leg.gap;along=remaining;
      }
    }
  }
  return best;
}

export function followNearbyRoute(ship:Ship):Location[]|null{
  const {region,point,heading}=ship;
  let entry:{behind:number;ahead:number;point:Point}|undefined;
  let bestGap=routeRadius,bestAlignment=-Infinity;
  for(const leg of nearbyLegs(region,point)){
    if(leg.gap>bestGap||!waterCells(regions[region],point,leg.point))continue;
    for(const [behind,ahead,course] of [[leg.a,leg.b,leg.heading],[leg.b,leg.a,leg.heading+Math.PI]]){
      const end=nodes[ahead];
      // When casting at the very end of a pier, take its only outgoing leg.
      if(distance(point,end.point)<1e-6&&end.edges.length===1)continue;
      const alignment=Math.cos(course-heading);
      if(leg.gap===bestGap&&alignment<=bestAlignment)continue;
      entry={behind,ahead,point:leg.point};bestGap=leg.gap;bestAlignment=alignment;
    }
  }
  if(!entry)return null;
  const path:Location[]=[{region,point:entry.point}],visited=new Set([entry.behind]);
  let previous=entry.behind,current=entry.ahead;
  while(!visited.has(current)){
    const here=nodes[current];
    path.push({region:here.region,point:here.point});
    if(regions[here.region].places.some(p=>(p.kind==='port'||p.kind==='island')&&p.id!==ship.latch&&distance(p.point,here.point)<1e-6))break;
    visited.add(current);
    // The reverse edge also gives the inward heading on the far side of a strait.
    const incoming=here.edges.find(edge=>edge.to===previous)!.heading+Math.PI;
    let forward:Edge|undefined,alignment=-Infinity;
    for(const edge of here.edges){
      const score=Math.cos(edge.heading-incoming);
      if(!visited.has(edge.to)&&score>alignment){forward=edge;alignment=score;}
    }
    if(!forward)break;
    previous=current;current=forward.to;
  }
  return path;
}
type Navigator=Location & Partial<Pick<Ship,'cruise'|'voyage'|'latch'>>;
export const waypointRadius=5;
// The stretch of the inbound lane north of the reef is within hammer range.
const reefApproach:Location={region:harborReef.region,point:[1465,1322]};
export function needsReefClearance(progress:Progress,destination:Location){
  const {region,point}=destination;
  return region===harborReef.region&&!harborReefOpen(progress)&&
    (distance(point,harborReef.point)<1e-6||portsByRegion[region].some(port=>port.id===harborReef.port&&distance(port.point,point)<=dockRadius));
}

export function courseStatus(progress:Progress,ship:Navigator,destination:Location){
  const {region,point}=destination;
  if(needsReefClearance(progress,destination)){
    return ship.region===region&&distance(ship.point,harborReef.point)<=harborReef.range?'clearing':'approach';
  }
  if(ship.region===region){
    const gap=distance(ship.point,point);
    if(gap<=waypointRadius||ship.latch&&gap<=actionRadius&&
      regions[region].places.some(p=>p.id===ship.latch&&distance(p.point,point)<1e-6))return 'arrived';
  }
  return 'underway';
}

export function knownRoute(progress:Progress,region:string,from:Point,destination:Location):Location[]|null{
  if(!isMapped(progress,region,from)||!isMapped(progress,destination.region,destination.point))return null;
  if(needsReefClearance(progress,destination))destination=reefApproach;
  if(region===destination.region&&distance(from,destination.point)<1e-6)return [];
  const start=routeApproach(progress,region,from),goal=routeApproach(progress,destination.region,destination.point);
  if(!start||!goal)return null;
  const previous=new Map<number,number>([[start.node,-1]]),queue=[start.node];
  for(let i=0;i<queue.length;i++){
    const here=queue[i],n=nodes[here];
    if(here===goal.node){
      const path:number[]=[];
      for(let k=goal.node;k>=0;k=previous.get(k)!)path.push(k);
      path.reverse();
      // Join and leave the route at the projected points. Going back to the
      // nearest graph node first can force a U-turn on a straight lane.
      const sameEdge=path.length===1&&start.other===goal.other;
      const first=sameEdge||path[1]===start.other?1:0;
      const last=path.length-(path.at(-2)===goal.other?1:0);
      return [{region,point:start.point},...path.slice(first,last).map((k):Location=>({region:nodes[k].region,point:[...nodes[k].point]})),
        {region:destination.region,point:goal.point},{region:destination.region,point:[...destination.point]}];
    }
    for(const edge of n.edges){
      if(previous.has(edge.to))continue;
      if(edge.seam?!progress.crossings.includes(edge.seam):!edge.cells.every(k=>progress.charts[n.region]?.cells[k]))continue;
      previous.set(edge.to,here);queue.push(edge.to);
    }
  }
  return null;
}

export interface RouteLeg {port?:string;seconds:number;waveCost?:number}
interface LegDistance {port?:string;length:number;waveCost?:number}

// A port circle can straddle a lane between waypoints. Split at the closest
// point so an ordinary port-to-port estimate still measures quay to quay.
function measureCourse(progress:Progress,from:Navigator,path:Location[],to:Location){
  const stops=new Map<string,{at:number;gap:number;waves:number}>();
  let waves=0,entry=regions[from.region].exits.find(e=>e.id===from.voyage?.headSea);
  let previous:Location=from,length=0;
  for(const next of path){
    const {region,point:a}=previous,b=next.point;
    previous=next;
    if(region!==next.region){
      entry=unitsPerSupply(next.region)?regions[next.region].exits.find(e=>e.to===region):undefined;
      // The route graph includes the shore point, while crossing places us just inside.
      if(entry){
        const [nx,ny]=entry.normal;
        previous={region:next.region,point:[b[0]-nx*entryInset,b[1]-ny*entryInset]};
      }
      continue;
    }
    const span=distance(a,b);
    if(!span)continue;
    if(entry){
      waves+=headSeaCost(entry,unitsPerSupply(region),a,b);
      if(headSeaProgress(entry,b)>=headSeaDepth)entry=undefined;
    }
    for(const port of portsByRegion[region]){
      const t=segmentFraction(port.point,a,b),gap=distance(port.point,lerp(a,b,t));
      if(gap>dockRadius||gap>=(stops.get(port.id)?.gap??Infinity))continue;
      if(region===from.region&&(port.id===from.latch||distance(port.point,from.point)<=dockRadius)||
        region===to.region&&distance(port.point,to.point)<=dockRadius||
        port.id===harborReef.port&&!harborReefOpen(progress)||!chartShowsPlace(progress,region,port))continue;
      stops.set(port.id,{at:length+span*t,gap,waves});
    }
    length+=span;
  }
  const legs:LegDistance[]=[];
  let start=0,previousCost=0;
  for(const [port,stop] of stops){
    legs.push({port,length:stop.at-start,waveCost:stop.waves-previousCost});
    start=stop.at;
    previousCost=stop.waves;
  }
  legs.push({length:length-start,waveCost:waves-previousCost});
  return legs;
}
function timeCourse(progress:Progress,from:Navigator,distances:LegDistance[],adjustment=0){
  const speed=cruisingSpeed(progress);
  // Both tows end at the first port. Keep distances in the cache so a
  // pickup, release or rigging upgrade takes effect without another search.
  const legs:RouteLeg[]=distances.map(({length,port,waveCost},i)=>{
    const seconds=i?length/speed:Math.max(0,length+adjustment)/towingSpeed(speed,from.voyage);
    const leg:RouteLeg=port?{port,seconds}:{seconds};
    if(waveCost)leg.waveCost=waveCost;
    return leg;
  });
  return {seconds:legs.reduce((total,leg)=>total+leg.seconds,0),legs};
}
function activeCourse(ship:Navigator,target:Location){
  const end=ship.cruise?.at(-1);
  return end?.region===target.region&&distance(end.point,target.point)<1e-6?ship.cruise:null;
}
export function knownRoutePlan(progress:Progress,from:Navigator,destination:Location){
  const target=needsReefClearance(progress,destination)?reefApproach:destination;
  const path=activeCourse(from,target)??knownRoute(progress,from.region,from.point,destination);
  if(!path)return null;
  return timeCourse(progress,from,measureCourse(progress,from,path,destination));
}
export function knownRouteSeconds(progress:Progress,from:Navigator,destination:Location):number|null{
  return knownRoutePlan(progress,from,destination)?.seconds??null;
}

interface NavigationCache extends Location {
  marker:Marker; crossings:number; cruise?:Location[]|null; first?:Location; headSea?:string; latch?:string|null;
  exit:Exit|null; distances:LegDistance[]|null; reefOpen:boolean;
}
const routeCache=new WeakMap<Progress,NavigationCache>();

// The HUD, both maps, the pilot and the weather card share the cruise planner.
// Outside the waves, reuse the active cruise plan. In waves or under manual helm
// allow at most a quarter chart cell of movement between route searches.
export function destinationRoute(progress:Progress,ship:Navigator){
  const marker=progress.markers.find(m=>m.id===progress.destination);
  if(!marker)return;
  const status=courseStatus(progress,ship,marker);
  if(status==='arrived'||status==='clearing')return {marker,status,direction:null,exit:null,seconds:null,legs:null};
  const {region,point,latch}=ship,target=status==='approach'?reefApproach:marker,cruise=activeCourse(ship,target);
  let plan=routeCache.get(progress);
  const reefOpen=harborReefOpen(progress),headSea=ship.voyage?.headSea;
  if(!plan||plan.marker!==marker||plan.region!==region||plan.crossings!==progress.crossings.length||plan.reefOpen!==reefOpen||
    plan.latch!==latch||plan.cruise!==cruise||plan.headSea!==headSea||cruise&&plan.first!==cruise[0]||
    (!cruise||headSea)&&distance(plan.point,point)>=cellSize/4){
    const path=cruise??knownRoute(progress,region,point,marker);
    const next=path?.find(leg=>leg.region!==region);
    const exit=next?regions[region].exits.find(e=>e.to===next.region)??null:
      path?null:nextKnownExit(progress,region,marker.region);
    const distances=path?measureCourse(progress,ship,path,marker):null;
    plan={region,point:[...point],latch,marker,headSea,crossings:progress.crossings.length,cruise,exit,distances,first:path?.[0],reefOpen};
    routeCache.set(progress,plan);
  }
  const adjustment=cruise&&plan.first?distance(point,plan.first.point)-distance(plan.point,plan.first.point):0;
  const estimate=plan.distances?timeCourse(progress,ship,plan.distances,adjustment):null;
  const direction=plan.exit?.point??(target.region===region?target.point:null);
  return {marker,status,direction,exit:plan.exit,seconds:estimate?.seconds??null,legs:estimate?.legs??null};
}
