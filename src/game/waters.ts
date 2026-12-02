import {forkAt,splitOffset} from './forks.ts';
import { templateIndex, reachCount, portCount, mapExpansion } from './atlas.ts';
import { channel } from './channels.ts';
// 手绘底图在导入时转为世界坐标。船体与救援标记使用世界单位。
export const chartScale = 2*mapExpansion;
export const worldSize = { width: 840 * chartScale, height: 460 * chartScale };
export type Point = [number, number];
type Island = [x:number,y:number,radiusX:number,radiusY:number];
type Waters = {
  ports: [string,string]; waypoints: Point[]; islands: Island[]; islets?:Island[];
  sea: [string,string,string]; gates: readonly number[];
};
const harborPlans: Waters[] = [
  {ports:['西湾邮埠','东港'],sea:['#0c303f','#123e49','#0d3340'],
    waypoints:[[57,354],[146,346],[222,288],[292,235],[400,246],[477,203],[542,141],[626,144],[716,117],[790,82]],
    islands:[],gates:[.15,.32,.5,.69,.87]},
  // 一条狭长的东西向深水道，北岸峡壁与南岸沙洲相夹。
  {ports:['风口渡','海峡驿'],sea:['#113548','#216071','#174654'],
    waypoints:[[54,210],[170,210],[285,247],[410,245],[535,200],[660,184],[785,218]],
    islands:[[175,24,270,110],[565,40,220,66],[360,434,415,105],[770,400,120,62]],gates:[.14,.33,.48,.72,.88]},
  // 在两座礁屿之间画出一道横 S。
  {ports:['石鲸埠','双礁港'],sea:['#153947','#22534d','#123b45'],
    waypoints:[[65,310],[172,313],[271,239],[354,168],[433,141],[523,191],[610,261],[694,300],[784,281]],
    islands:[[184,175,64,55],[431,264,60,59],[680,145,63,47],[390,485,260,71]],gates:[.16,.31,.52,.7,.89]},
  // 自西入湾，从半岛北岸驶向东面出口。
  {ports:['北汊口','回湾渡'],sea:['#163245','#28585d','#173449'],
    waypoints:[[63,111],[173,90],[287,119],[390,110],[496,99],[596,132],[689,179],[783,206]],
    islands:[[125,230,235,59],[395,222,145,48],[843,47,67,79],[630,482,220,57]],gates:[.15,.33,.51,.70,.88]},
  {ports:['南堤','白浪哨'],sea:['#103d52','#286776','#184955'],
    waypoints:[[65,331],[169,306],[274,274],[383,248],[482,207],[587,182],[677,137],[783,111]],
    islands:[[154,181,212,56],[365,169,113,37],[789,334,95,112],[486,444,198,76]],gates:[.15,.3,.49,.69,.9]},
  {ports:['浮标站','群岛渡'],sea:['#105156','#257363','#17575c'],
    waypoints:[[65,106],[161,156],[246,232],[344,302],[442,280],[536,206],[619,147],[702,170],[774,229]],
    islands:[[95,307,62,76],[356,174,55,59],[506,410,95,53],[626,255,45,54],[520,37,96,39],[800,65,75,39]],gates:[.16,.32,.48,.71,.89]},
  {ports:['回流渡','上游埠'],sea:['#123943','#1c5257','#193c48'],
    waypoints:[[775,349],[632,326],[558,218],[459,173],[357,239],[273,273],[171,201],[96,76]],
    islands:[[660,171,82,57],[435,331,65,49],[254,98,70,49],[55,354,98,102],[510,8,157,65]],gates:[.15,.31,.5,.7,.87]},
  {ports:['暮湾渡','落霞港'],sea:['#363849','#544958','#324250'],
    waypoints:[[60,256],[185,196],[305,184],[412,221],[531,286],[653,304],[782,241]],
    islands:[[192,358,136,58],[440,80,165,63],[697,143,109,49],[552,465,190,73]],gates:[.16,.32,.49,.7,.9]},
  {ports:['礁南站','北灯埠'],sea:['#10313e','#164555','#142e42'],
    waypoints:[[144,385],[265,344],[344,270],[412,183],[499,109],[628,87],[747,110]],
    islands:[[100,127,158,104],[268,175,47,42],[498,296,57,61],[617,230,58,55],[717,378,140,86]],gates:[.14,.31,.5,.7,.89]},
  {ports:['外海锚地','东港总埠'],sea:['#183947','#25576a','#173844'],
    waypoints:[[69,373],[164,311],[248,255],[337,259],[422,295],[513,306],[605,268],[697,201],[778,134]],
    islands:[[63,91,46,69],[263,155,58,52],[548,147,60,69],[779,384,96,67],[390,455,120,65]],gates:[.15,.32,.51,.7,.88]},
];

export const waters: Waters[]=Array.from({length:reachCount*portCount},(_,id)=>{
  const template=templateIndex(id+1), plan=harborPlans[template], reach=Math.floor(id/portCount);
  // Inland bends and islands move together. All sectors lie east of the previous one.
  const east=(x:number)=>template===6 ? 840-x : x;
  const drift=(x:number)=>reach ? 15*Math.sin(x/146+id*1.7)+9*Math.cos(x/92+reach) : 0;
  const point=([x,y]:Point):Point=>[east(x)*chartScale,(y+drift(x))*chartScale];
  const waypoints=plan.waypoints.map(point);
  const islets:Island[]=[];
  for(let cluster=0;cluster<12;cluster++) {
    const u=(cluster+.55)/12*(waypoints.length-1), segment=Math.floor(u);
    const center=curve(waypoints,segment,u-segment);
    const side=(cluster+id)%2 ? -1 : 1;
    const seed=id*19+cluster*23;
    const toCoast=side<0?center[1]:worldSize.height-center[1];
    const bank=Math.max(320,toCoast*(.22+.48*((cluster+id)%4)/3)+110*Math.sin(seed*.9));
    for(let j=0;j<2+(cluster+id)%3;j++) {
      const x=center[0]+(j-1)*132+48*Math.sin(seed+j);
      const y=center[1]+side*(bank+120*j)+65*Math.cos(seed-j);
      if(x>120 && x<worldSize.width-120 && y>110 && y<worldSize.height-110)
        islets.push([x,y,45+42*(1+Math.sin(seed*7+j)),28+25*(1+Math.cos(seed*.3-j))]);
    }
  }
  return {...plan,waypoints,islets,
    islands:plan.islands.map(([x,y,rx,ry])=>[...point([x,y]),rx*chartScale,ry*chartScale])};
});

function curve(points:Point[], i:number, t:number): Point {
  const a=points[Math.max(0,i-1)], b=points[i], c=points[i+1], d=points[Math.min(points.length-1,i+2)];
  function axis(k:number) {
    return .5*(2*b[k]+(-a[k]+c[k])*t+(2*a[k]-5*b[k]+4*c[k]-d[k])*t*t+(-a[k]+3*b[k]-3*c[k]+d[k])*t*t*t);
  }
  return [axis(0),axis(1)];
}

export const moonBayCoasts: Point[][] = [
  [[-50,-30],[264,-30],[241,9],[211,15],[205,30],[176,35],[163,52],[136,57],[128,73],[98,70],[81,84],[52,87],[42,103],[13,101],[-20,121]],
  [[880,-25],[759,-25],[744,0],[752,17],[738,28],[750,40],[776,44],[770,56],[802,62],[804,74],[831,87],[857,81]],
  [[-30,324],[5,327],[16,343],[26,344],[32,357],[48,368],[45,383],[65,392],[63,406],[81,413],[103,442],[122,470],[-30,480]],
  [[434,502],[456,461],[486,450],[499,429],[522,429],[545,411],[565,413],[572,394],[597,390],[610,369],[628,366],[641,350],[659,354],[677,346],[690,355],[711,345],[731,352],[744,341],[772,339],[795,319],[819,321],[856,306],[876,495]],
  [[477,77],[487,66],[508,61],[524,68],[521,78],[507,84],[488,85]],
  [[317,100],[329,89],[343,93],[356,84],[370,88],[365,100],[348,109],[334,108],[322,115],[312,111]]
];

export function islandCoasts(level:number):Point[][] {
  const coast:Point[][]=level===1 ? moonBayCoasts.map(poly=>poly.map(([x,y])=>[x*chartScale,y*chartScale]))
    : waters[level-1].islands.map((island,i)=>shoreline(island,templateIndex(level)*7+i));
  return coast.concat((waters[level-1].islets ?? []).map((islet,i)=>shoreline(islet,level*13+i)));
}

function bankDistance(origin:Point, normal:Point, coasts:Point[][], limit:number) {
  const [x,y]=origin, [nx,ny]=normal;
  let distance=limit;
  for (const polygon of coasts) {
    let a=polygon[polygon.length-1];
    for (const b of polygon) {
      const dx=b[0]-a[0], dy=b[1]-a[1], cross=nx*dy-ny*dx;
      if (Math.abs(cross)>1e-8) {
        const ax=a[0]-x, ay=a[1]-y;
        const along=(ax*dy-ay*dx)/cross, edge=(ax*ny-ay*nx)/cross;
        if (along>=0 && edge>=0 && edge<=1) distance=Math.min(distance,along);
      }
      a=b;
    }
  }
  return Math.max(0,distance-12);
}

export function survey(points:Point[],level:number) {
  const route:Point[]=[points[0]], lengths=[0];
  for(let i=0;i<points.length-1;i++) for(let j=1;j<=24;j++) {
    const p=curve(points,i,j/24), last=route[route.length-1];
    route.push(p); lengths.push(lengths[lengths.length-1]+Math.hypot(p[0]-last[0],p[1]-last[1]));
  }
  const total=lengths[lengths.length-1];
  // Each section is perpendicular to the map's overall sailing direction.
  // Even the outer guides keep advancing along that axis through a bend.
  const ny=points.at(-1)![0]>points[0][0] ? 1 : -1;
  const geography=islandCoasts(level);
  const continental=(poly:Point[])=>poly.some(([x,y])=>x<=0 || y<=0 || x>=worldSize.width || y>=worldSize.height);
  const shores=geography.map((poly,id)=>({poly,id,left:Math.min(...poly.map(p=>p[0])),right:Math.max(...poly.map(p=>p[0])),
    top:Math.min(...poly.map(p=>p[1])),bottom:Math.max(...poly.map(p=>p[1]))}));
  const coasts=geography.filter(continental);
  coasts.push([[0,0],[worldSize.width,0],[worldSize.width,worldSize.height],[0,worldSize.height]]);
  const islands=geography.filter(poly=>!continental(poly)).map((poly,id)=>({
    poly,id,left:Math.min(...poly.map(p=>p[0])),right:Math.max(...poly.map(p=>p[0])),
    middle:poly.reduce((sum,p)=>sum+p[1],0)/poly.length
  }));
  const sections=route.map(p=>({
    port:bankDistance(p,[0,-ny],coasts,worldSize.height),
    starboard:bankDistance(p,[0,ny],coasts,worldSize.height)
  }));

  function sample(f:number) {
    const target=Math.min(1,Math.max(0,f))*total;
    let lo=1, hi=lengths.length-1;
    while (lo<hi) {
      const mid=(lo+hi)>>>1;
      if (lengths[mid]<target) lo=mid+1;
      else hi=mid;
    }
    return {i:lo, t:(target-lengths[lo-1])/(lengths[lo]-lengths[lo-1])};
  }
  const mix=(a:number,b:number,t:number)=>a+(b-a)*t;
  function position(f:number):Point {
    const {i,t}=sample(f), a=route[i-1], b=route[i];
    return [mix(a[0],b[0],t),mix(a[1],b[1],t)];
  }
  function sideWidth(f:number,side:number) {
    const {i,t}=sample(f), key=side<0?'port':'starboard';
    const taper=Math.max(0,Math.min(1,f/.025,(1-f)/.025));
    return mix(sections[i-1][key],sections[i][key],t)*taper*taper*(3-2*taper);
  }
  function raw(f:number,lane:number,minWidth=0,branch=0):Point {
    const fork=forkAt(level,f);
    if(fork) lane=splitOffset(lane,branch || (lane<fork.cut?-1:1),fork,f);
    const p=position(f);
    return [p[0],p[1]+ny*lane*sideWidth(f,lane)*Math.max(minWidth,channel(level,f).width)];
  }
  function laneAtY(f:number,y:number,side=0) {
    const center=position(f)[1], width=channel(level,f).width;
    if (!width || f<=0 || f>=1) return 0;
    const dy=(y-center)*ny;
    const span=sideWidth(f,dy)*width;
    if (!span) return 0;
    const offset=Math.max(-1,Math.min(1,dy/span));
    const fork=forkAt(level,f);
    if (!fork) return offset;
    const bank=side || (offset<fork.cut ? -1 : 1);
    const edge=splitOffset(fork.cut,bank,fork,f);
    const fraction=Math.max(0,Math.min(1,(offset-bank)/(edge-bank)));
    const lane=bank+(fork.cut-bank)*fraction;
    return bank<0 ? Math.min(lane,fork.cut-.00001) : Math.max(lane,fork.cut+.00001);
  }
  function normalAt(f:number,y:number) {
    let lo=-1,hi=1;
    for(let i=0;i<15;i++) {
      const mid=(lo+hi)/2;
      if(raw(f,mid)[1]<y)lo=mid;else hi=mid;
    }
    return (lo+hi)/2;
  }
  function sectionAt(x:number) {
    const spans=[];
    for(const island of islands) {
      if(x<=island.left || x>=island.right)continue;
      let top=Infinity,bottom=-Infinity, a=island.poly.at(-1)!;
      for(const b of island.poly) {
        if((a[0]<=x)!==(b[0]<=x)) {
          const y=a[1]+(b[1]-a[1])*(x-a[0])/(b[0]-a[0]);
          top=Math.min(top,y);bottom=Math.max(bottom,y);
        }
        a=b;
      }
      if(top<bottom)spans.push({id:island.id,top:top-14,bottom:bottom+14});
    }
    return spans;
  }
  // Select a side of each island as its bow enters the current cross-section.
  // Keep that side until the stern clears it, even if the helm is reversed.
  function islandCuts(f:number) {
    return sectionAt(position(f)[0]).map(s=>({...s,cut:normalAt(f,(s.top+s.bottom)/2)}));
  }
  function lanePosition(f:number,lane:number,minWidth=0,branch=0):Point {
    const p=raw(f,lane,minWidth,branch);
    for(const bank of sectionAt(p[0])) {
      if(p[1]>=bank.top && p[1]<=bank.bottom) p[1]=p[1]<(bank.top+bank.bottom)/2 ? bank.top : bank.bottom;
    }
    return p;
  }
  function shoreAt(f:number,lane:number,range=45) {
    const p=lanePosition(f,lane);
    let nearest=range, id:string|null=null;
    for(const shore of shores) {
      if(p[0]<shore.left-range || p[0]>shore.right+range || p[1]<shore.top-range || p[1]>shore.bottom+range)continue;
      let a=shore.poly.at(-1)!;
      for(const b of shore.poly) {
        const dx=b[0]-a[0],dy=b[1]-a[1],len=dx*dx+dy*dy;
        const u=len ? Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/len)) : 0;
        const gap=Math.hypot(p[0]-a[0]-u*dx,p[1]-a[1]-u*dy);
        if(gap<=nearest){nearest=gap;id='shore-'+shore.id;}
        a=b;
      }
    }
    const fork=forkAt(level,f);
    if(fork) {
      const a=raw(f,fork.cut,0,-1),b=raw(f,fork.cut,0,1);
      const gap=Math.min(Math.abs(a[1]-p[1]),Math.abs(b[1]-p[1]));
      if(b[1]-a[1]>6 && gap<=nearest)id='bar-'+fork.seed;
    }
    return id;
  }
  function progressAtX(x:number) {
    let lo=0,hi=1;
    for(let i=0;i<28;i++) {
      const mid=(lo+hi)/2;
      if(position(mid)[0]<x)lo=mid;else hi=mid;
    }
    return (lo+hi)/2;
  }
  const tips=islands.flatMap(island=>[progressAtX(island.left),progressAtX(island.right)])
    .filter(f=>f>.0001 && f<.9999).sort((a,b)=>a-b);
  return {route,total,position,laneAtY,lanePosition,sideWidth,islandCuts,tips,progressAtX,shoreAt};

}

export function shoreline([x,y,rx,ry]:Island,seed:number):Point[] {
  return Array.from({length:52},(_,i)=>{
    const angle=2*Math.PI*i/52;
    const radius=1+.06*Math.sin(3*angle+seed)+.05*Math.cos(7*angle-seed)+.022*Math.sin(17*angle+seed);
    return [x+rx*radius*Math.cos(angle),y+ry*radius*Math.sin(angle)];
  });
}
