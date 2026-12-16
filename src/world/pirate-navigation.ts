import { distance, landAt, segmentsTouch } from './atlas.ts';
import type { Point, Region } from './types.ts';

function coastBounds(r:Region) {
  return r.land.map(({polygon})=>{
    const x=polygon.map(p=>p[0]),y=polygon.map(p=>p[1]);
    return {polygon,left:Math.min(...x),right:Math.max(...x),top:Math.min(...y),bottom:Math.max(...y)};
  });
}
const coasts=new WeakMap<Region,ReturnType<typeof coastBounds>>();

// One endpoint is already known to be in water. Test the entire segment so
// even a narrow tip between two successive positions blocks the crossing.
function crossesCoast(r:Region,a:Point,b:Point){
  let bounds=coasts.get(r);
  if(!bounds)coasts.set(r,bounds=coastBounds(r));
  const x0=Math.min(a[0],b[0]),x1=Math.max(a[0],b[0]),y0=Math.min(a[1],b[1]),y1=Math.max(a[1],b[1]);
  for(const {polygon,left,right,top,bottom} of bounds){
    if(x1<left||x0>right||y1<top||y0>bottom)continue;
    for(let i=0,j=polygon.length-1;i<polygon.length;j=i++){
      if(segmentsTouch(a,b,polygon[j],polygon[i]))return true;
    }
  }
  return false;
}
export function clearPassage(r:Region,from:Point,to:Point){
  return !landAt(r,from)&&!crossesCoast(r,from,to);
}

// The narrowest charted gaps are 55 units across. Only use the grid if a
// headland blocks the direct course. The real endpoints can lie beside a quay.
const spacing=24;
const offsets:Point[]=[[0,-1],[0,1],[-1,0],[1,0],[-1,-1],[1,-1],[-1,1],[1,1]];
type Search={goal:number; queue:number[]; head:number; next:Map<number,number>};
const searches=new WeakMap<Region,Search>();

export function patrolWaypoint(r:Region,from:Point,to:Point):Point {
  if(landAt(r,from)||landAt(r,to))return from;
  if(!crossesCoast(r,from,to))return to;

  const cols=Math.ceil(r.width/spacing),rows=Math.ceil(r.height/spacing);
  const dx=r.width/cols,dy=r.height/rows;
  const center=(id:number):Point=>[(id%cols+.5)*dx,(Math.floor(id/cols)+.5)*dy];
  function nearest(p:Point){
    let best=Infinity,id=-1;
    const cx=Math.floor(p[0]/dx),cy=Math.floor(p[1]/dy);
    for(let x=Math.max(cx-1,0);x<=Math.min(cx+1,cols-1);x++){
      for(let y=Math.max(cy-1,0);y<=Math.min(cy+1,rows-1);y++){
        const q=center(y*cols+x),d=distance(p,q);
        if(d<best&&!crossesCoast(r,p,q)){best=d;id=y*cols+x;}
      }
    }
    return id;
  }

  const start=nearest(from),goal=nearest(to);
  if(start<0||goal<0)return from;
  // Both patrols share one reverse search. Extend it only as far as needed
  // and keep its directions until the target changes cells.
  let search=searches.get(r);
  if(search?.goal!==goal){
    search={goal,queue:[goal],head:0,next:new Map([[goal,goal]])};
    searches.set(r,search);
  }
  const {next,queue}=search;
  while(!next.has(start)&&search.head<queue.length){
    const id=queue[search.head++],point=center(id);
    for(const [ox,oy] of offsets){
      const x=id%cols+ox,y=Math.floor(id/cols)+oy;
      if(x<0||x>=cols||y<0||y>=rows)continue;
      const other=y*cols+x;
      if(next.has(other)||crossesCoast(r,point,center(other)))continue;
      next.set(other,id);
      queue.push(other);
    }
  }
  if(!next.has(start))return from;
  // Skip intermediate cells on a visible stretch rather than zigzagging.
  let waypoint=center(start);
  for(let id=start;id!==goal;){
    id=next.get(id)!;
    const point=center(id);
    if(crossesCoast(r,from,point))break;
    waypoint=point;
  }
  return waypoint;
}
