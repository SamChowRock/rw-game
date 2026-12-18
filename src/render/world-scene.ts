import { createGPU } from './gpu.js';
import { swellSpeed } from './waves.js';
import { paintReefWaters } from './chart-ink.ts';
import { Mesh } from './mesh.js';
import { distance, harborReef, inPolygon, isShipwright, regions, sight, westBayLamp, withinLane } from '../world/atlas.ts';
import { cellSize, destinationRoute, isRescuedRaft } from '../world/survey.ts';
import { isInletCoast } from '../world/inlets.ts';
import { activeBearing, keeperRaft, nearbyRaft } from '../world/sailing.ts';
import { gateTide, linkedTrunks, litTideGate, moonWidth } from '../world/lighthouse.ts';
import { equippedSail, festivals } from '../world/shipping.ts';
import { passingShips } from '../world/traffic.ts';
import { drawSeaOrders } from './sea-orders.ts';
import { drawInletRescue } from './inlet-rescue.ts';
import { trialTarget } from '../world/wave-trial.ts';
import { drawTrialGuide, drawWaveLine } from './wave-trial.ts';
import { daylight, canSeeAtSea, lightReach } from '../world/daylight.ts';
import { drawBowLight, drawLighthouse, drawNightWater, navigationLight, visibleWater } from './night-sea.ts';
import { createSwimmingWildlife, drawWildlife } from './wildlife.ts';
import { shipLimit } from '../world/ship-upgrades.ts';
import { missingChartQuest } from '../world/quests.ts';
import { reefBeacon } from '../world/passage-gear.ts';
import { enemyRange, lookoutRules, batteryShot, shellRadius } from '../world/encounters.ts';
import { hostileShore, pirateFire, pirateHp, pirateMaxHp } from '../world/pirates.ts';
import { drawSeaMonster } from './sea-monster.ts';
import { findPage, hazardRadius, isWildlife, netRadius, passageCatalog, passageDistance, trappedNet, visiblePassage, type DepartingFisher, type PassageEvent, type PassageKind } from '../world/passage-events.ts';
import { driftwoodPositions, woodRadius } from '../world/driftwood.ts';
import { sightedHarborReef } from '../world/passage-gear.ts';
import { activeSounding, soundingHalfAngle, soundingInView, soundingRadius } from '../world/sounding.ts';
import { compassDegrees, placeName } from '../world/labels.ts';
import { seaBrakeActive, tackAngle, tackProgress, tackTolerance, windFor, windMotion } from '../world/wind.ts';
import { aids } from '../game/campaign.ts';
import { shotPoint } from '../game/fishing.ts';
import type { Place, Point, Region, Ship, World } from '../world/types.ts';

type Pen = CanvasRenderingContext2D;
type View = {x:number; y:number; width:number; height:number};
type Weather = ReturnType<typeof windFor>;
type Sky = ReturnType<typeof daylight>;
const tau = Math.PI * 2;
const waters:Record<string,string> = {
  '西湾':'#286665','内湾诸港':'#236660','北岸峡湾':'#355f68','东部外海':'#255162','南部群岛':'#287870',
};
const grasses:Record<string,string> = {
  '西湾':'#89976c','内湾诸港':'#84986b','北岸峡湾':'#78948a','东部外海':'#90937a','南部群岛':'#78985e',
};
function outline(points:Point[], closed=true) {
  const path=new Path2D();
  path.moveTo(...points[0]);
  for(let i=1;i<points.length;i++) path.lineTo(...points[i]);
  if(closed)path.closePath();
  return path;
}
function polygon(c:Pen,points:Point[],color:string){
  c.fillStyle=color;c.fill(outline(points));
}
function line(c:Pen,points:Point[],color:string,width=1){
  c.strokeStyle=color;c.lineWidth=width;c.stroke(outline(points,false));
}
function ring(c:Pen,x:number,y:number,r:number,color:string,width=1,fill=false){
  c.beginPath();c.arc(x,y,r,0,tau);
  if(fill){c.fillStyle=color;c.fill();}
  else{c.strokeStyle=color;c.lineWidth=width;c.stroke();}
}
function intersects(v:View,minX:number,minY:number,maxX:number,maxY:number){
  return maxX>=v.x&&maxY>=v.y&&minX<=v.x+v.width&&minY<=v.y+v.height;
}
function geometry(points:Point[]){
  const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
  return {path:outline(points),left:Math.min(...xs),right:Math.max(...xs),top:Math.min(...ys),bottom:Math.max(...ys)};
}
// Scatter once in chart coordinates. Keep the sandy rim and the gaps between groves clear.
function headlandDetails(points:Point[],box:ReturnType<typeof geometry>){
  const edge=[...points,points[0]],details:Point[]=[];
  for(let y=box.top+28;y<box.bottom-20;y+=23)for(let x=box.left+28;x<box.right-20;x+=23){
    const p:Point=[x+7*Math.sin(x+13*y),y+7*Math.cos(19*x-y)];
    if(inPolygon(p,points)&&!withinLane(p,edge,28)&&details.every(q=>distance(p,q)>92))details.push(p);
  }
  return details;
}
function drawHeadland(c:Pen,group:string,[x,y]:Point){
  const seed=Math.sin(x*13+y*7),side=seed<0?-1:1;
  const rock=seed<(group==='东部外海' ? .3 : -.56);
  const pine=group==='北岸峡湾'||(group!=='南部群岛'&&seed>.46);
  function tuft(dx:number,dy:number,size:number){
    c.save();c.translate(x+dx,y+dy);c.scale(size,size);
    polygon(c,[[-7,5],[1,2],[11,7],[3,9]],'#29474050');
    if(rock){
      polygon(c,[[-8,3],[-5,-4],[1,-7],[7,-2],[8,5],[1,7],[-6,6]],'#536462');
      polygon(c,[[-8,3],[-5,-4],[1,-7],[3,0],[-2,5]],'#9ca69a');
      polygon(c,[[-5,-4],[1,-7],[7,-2],[3,0]],'#c6c6ad');
    }else if(pine){
      c.fillStyle='#584d38';c.fillRect(-1,2,2,6);
      polygon(c,[[0,-14],[5,-4],[3,-5],[7,4],[0,5],[-7,4],[-3,-5],[-5,-4]],'#27514b');
      polygon(c,[[0,-14],[-1,-4],[1,-5],[-2,3],[-7,4],[-3,-5],[-5,-4]],'#497659');
    }else{
      c.fillStyle='#564d38';c.fillRect(-1,1,2,6);
      ring(c,-3,-1,5,'#355e43',1,true);ring(c,3,-2,5,'#355e43',1,true);
      ring(c,0,-5,6,'#4c7849',1,true);ring(c,-3,-7,3.5,'#77964d',1,true);
    }
    c.restore();
  }
  if(Math.abs(seed)>.72)tuft(-side*8,-3,.72);
  tuft(0,0,.9+.14*Math.cos(x+y));
  tuft(side*9,4,.55+.1*seed);
}
function coastData(r:Region){
  return {
    land:r.land.map(l=>{
      const box=geometry(l.polygon);
      return {...box,details:isInletCoast(l.id)?headlandDetails(l.polygon,box):[]};
    }),
    fog:r.fog.map(f=>({...geometry(f.polygon),id:f.id})),
  };
}
const geometries=new WeakMap<Region,ReturnType<typeof coastData>>();
function regionGeometry(r:Region){
  let data=geometries.get(r);
  if(!data){data=coastData(r);geometries.set(r,data);}
  return data;
}
function coastline(c:Pen,r:Region,v:View,w:World,sky:Sky){
  const data=regionGeometry(r);
  for(const land of data.land){
    if(!intersects(v,land.left-16,land.top-16,land.right+16,land.bottom+16))continue;
    for(const [width,color] of [[24,'#88d3b124'],[15,'#a0d5b740'],[6,'#c3d4ae'],[2,'#f4ddab']] as const){
      c.strokeStyle=color;c.lineWidth=width;c.stroke(land.path);
    }
    c.fillStyle=grasses[r.group]??'#8e9875';c.fill(land.path);
    c.save();c.clip(land.path);
    for(const [width,color] of [[18,'#b6b38a'],[9,'#cfbe95'],[3,'#e5d3a7']] as const){
      c.lineWidth=width;c.strokeStyle=color;c.stroke(land.path);
    }
    // Small engraved grass strokes stay fixed to the coast as the ship moves.
    const minX=Math.max(v.x,land.left),maxX=Math.min(v.x+v.width,land.right);
    const minY=Math.max(v.y,land.top),maxY=Math.min(v.y+v.height,land.bottom);
    c.beginPath();
    for(let y=Math.floor(minY/15)*15;y<maxY+15;y+=15)for(let x=Math.floor(minX/22)*22;x<maxX+22;x+=22){
      const seed=Math.sin(x*.83+y*.32);
      const a=x+6*seed,b=y+4*seed;
      c.moveTo(a,b);c.lineTo(a+4,b-2);c.moveTo(a+5,b+1);c.lineTo(a+8,b-1);
    }
    c.strokeStyle='#3c66534f';c.lineWidth=1;c.stroke();
    for(const p of land.details){
      if(intersects(v,p[0]-18,p[1]-18,p[0]+18,p[1]+18))drawHeadland(c,r.group,p);
    }
    if(sky.darkness){
      c.globalAlpha=sky.darkness*.63;
      c.fillStyle='#101737';c.fill(land.path);
      c.strokeStyle='#adecff';c.lineWidth=2;c.stroke(land.path);
    }
    c.restore();
  }
  for(const f of data.fog){
    if(w.progress.lights[f.id]||!intersects(v,f.left,f.top,f.right,f.bottom))continue;
    c.save();c.clip(f.path);c.fillStyle='#b4c9cb55';c.fill(f.path);
    const left=Math.max(v.x,f.left),right=Math.min(v.x+v.width,f.right);
    const top=Math.max(v.y,f.top),bottom=Math.min(v.y+v.height,f.bottom),span=bottom-top;
    c.beginPath();
    for(let k=Math.floor((left+top)/10)*10;k<=right+bottom;k+=10){
      c.moveTo(k-top,top);c.lineTo(k-top-span,bottom);
    }
    c.lineWidth=1.5;c.strokeStyle='#d2dcda9e';c.stroke();c.restore();
  }
}
// Clip before dashing. A trans-ocean leg may be many thousands of units long.
function routes(v:View,r:Region){
  const path=new Path2D();
  for(const route of r.routes)for(let i=1;i<route.length;i++){
    const [x,y]=route[i-1],dx=route[i][0]-x,dy=route[i][1]-y;
    let start=0,end=1;
    for(const [delta,a,low,high] of [[dx,x,v.x,v.x+v.width],[dy,y,v.y,v.y+v.height]]){
      if(!delta){if(a<low||a>high)end=-1;continue;}
      const lo=(low-a)/delta,hi=(high-a)/delta;
      start=Math.max(start,Math.min(lo,hi));end=Math.min(end,Math.max(lo,hi));
    }
    if(start>=end)continue;
    path.moveTo(x+dx*start,y+dy*start);path.lineTo(x+dx*end,y+dy*end);
  }
  return path;
}
function knownWater(w:World,r:Region,v:View,view:Path2D){
  const path=new Path2D(),cells=w.progress.charts[r.id]?.cells;
  if(cells){
    const lastX=Math.floor(Math.min(r.width-.001,v.x+v.width)/cellSize);
    const lastY=Math.floor(Math.min(r.height-.001,v.y+v.height)/cellSize);
    for(let y=Math.max(0,Math.floor(v.y/cellSize));y<=lastY;y++){
      for(let x=Math.max(0,Math.floor(v.x/cellSize));x<=lastX;x++)
        if(cells[x+','+y])path.rect(x*cellSize,y*cellSize,cellSize,cellSize);
    }
  }
  path.addPath(view);
  return path;
}

function cottage(c:Pen,x:number,y:number,size:number){
  c.save();c.translate(x,y);c.scale(size,size);
  polygon(c,[[-8,0],[3,-4],[15,1],[3,6]],'#48574677');
  polygon(c,[[-8,-5],[3,-8],[3,1],[-8,4]],'#e8d6ad');
  polygon(c,[[3,-8],[9,-4],[9,4],[3,1]],'#ab9976');
  polygon(c,[[-10,-5],[-5,-12],[6,-15],[2,-8]],'#c17958');
  polygon(c,[[2,-8],[6,-15],[11,-6],[9,-4]],'#905443');
  c.fillStyle='#425b54';c.fillRect(-5,-2,2,5);c.restore();
}
function flag(c:Pen,side:'敌'|'友'|'中'){
  line(c,[[0,0],[0,-23]],'#f3dab2',1.6);
  if(side==='敌')polygon(c,[[0,-23],[21,-17],[0,-10]],'#b24436');
  else if(side==='友')polygon(c,[[0,-23],[21,-23],[17,-17],[21,-10],[0,-10]],'#267a69');
  else polygon(c,[[0,-23],[16,-23],[16,-10],[0,-10]],'#f4e5bf');
  c.fillStyle=side==='中'?'#384b4b':'#fff4d9';c.font='bold 9px sans-serif';c.textAlign='left';c.fillText(side,3,-14);
}
function lantern(c:Pen,x:number,y:number){
  c.save();c.translate(x,y);
  polygon(c,[[-4,1],[4,1],[14,6],[6,6]],'#4a5a4c70');
  polygon(c,[[-4,0],[4,0],[2,-18],[-2,-18]],'#f0deb5');
  polygon(c,[[-3,-5],[3,-5],[3,-10],[-3,-10]],'#c26a51');
  c.fillStyle='#344d49';c.fillRect(-3.5,-22,7,5);c.fillStyle='#f9dd87';c.fillRect(-2,-21,4,3);
  polygon(c,[[-5,-22],[0,-26],[5,-22]],'#a85f46');c.restore();
}
function quay(c:Pen,r:Region,place:Place,darkness:number,festival?:string){
  const coast=r.land.find(l=>l.id===place.id)?.polygon;
  if(!coast)return;
  // The first edge follows the actual quay, including west/east facing ports.
  const a=coast[0],b=coast[1],angle=Math.atan2(b[1]-a[1],b[0]-a[0]);
  c.save();c.rotate(angle);
  c.fillStyle='#423e30';c.fillRect(-14,-7,29,7);
  c.fillStyle='#cead7c';c.fillRect(-14,-6,29,5);
  for(let x=-13;x<15;x+=4){line(c,[[x,-6],[x,-1]],'#987954',.8);}
  c.restore();
  const cx=coast.reduce((sum,p)=>sum+p[0],0)/coast.length-place.point[0];
  const cy=coast.reduce((sum,p)=>sum+p[1],0)/coast.length-place.point[1];
  line(c,[[0,0],[cx*.35,cy*.35],[cx-8,cy+4],[cx+10,cy-6]],'#d2c59a',3);
  cottage(c,cx-9,cy+2,1.05);cottage(c,cx+9,cy-7,.8);
  if(place.kind==='port'||place.address==='tower')lantern(c,cx*.56+6,cy*.56+3);
  if(place.kind==='port')cottage(c,cx+4,cy+11,.65);
  if(darkness&&(place.kind==='port'||place.kind==='island')){
    navigationLight(c,cx-13,cy+3,darkness);
    navigationLight(c,cx+6,cy-7,darkness);
    if(place.kind==='port'||place.address==='tower')navigationLight(c,cx*.56+6,cy*.56-16.5,darkness,'#ffcf68',1.8);
    if(place.kind==='port')navigationLight(c,cx+1,cy+11,darkness);
  }
  if(festival){
    // Suspend the regatta flags above the cottages, away from the berth.
    const y=cy-22;
    for(const x of [cx-22,cx+22])line(c,[[x,y+17],[x,y-2]],'#6c4e3d',1.5);
    line(c,[[cx-22,y],[cx,y+4],[cx+22,y]],'#ffecba');
    for(let i=-3;i<=3;i++){
      const x=cx+i*6,top=y+4-Math.abs(i);
      polygon(c,[[x-3,top],[x+3,top],[x,top+6]],i%2?festival:'#ffcf66');
    }
  }
}
function label(c:Pen,text:string,x:number,y:number,scale:number){
  c.save();c.translate(x,y);c.scale(1/scale,1/scale);
  c.font='600 12px system-ui, sans-serif';c.textAlign='center';c.textBaseline='middle';
  const half=c.measureText(text).width/2+6;
  c.fillStyle='#143d42e8';c.beginPath();c.roundRect(-half,-9,half*2,18,3);c.fill();
  c.fillStyle='#f1edd4';c.fillText(text,0,0);c.restore();
}
function site(c:Pen,w:World,r:Region,p:Place,scale:number,rescueTarget:Place|undefined,keeper:Place|undefined,darkness:number){
  const s=w.ship;
  c.save();c.translate(...p.point);
  let offset=19,caption=placeName(p,r,w.progress);
  switch(p.kind){
    case 'island':case 'port':case 'pirate':case 'fort':{
      const festival=p.kind==='port'?festivals(w.progress).find(f=>f.group===r.group&&f.open):undefined;
      quay(c,r,p,darkness,festival?.color);
      if(p.kind==='island')flag(c,'友');
      if(p.kind==='pirate'||p.kind==='fort'){
        if(hostileShore(w,p)){
          if(p.darkOnly)caption+=' · 点灯转中立';
          if(p.kind==='pirate'||!s.voyage.enemies[p.id]?.confronted||s.enemyId===p.id){
            c.setLineDash([4,6]);ring(c,0,0,enemyRange(p.id),'#f597708a',1.3);c.setLineDash([]);
          }
          if(p.kind==='fort'){
            c.save();c.rotate(Math.atan2(s.point[1]-p.point[1],s.point[0]-p.point[0]));
            ring(c,0,0,7,'#62675d',1,true);ring(c,0,0,7,'#293b3e',1.5);
            line(c,[[0,0],[10,0]],'#293b3e',5);line(c,[[1,-1],[10,-1]],'#b7b5a3',1.4);c.restore();
          }
          flag(c,'敌');
        }else{
          flag(c,'中');
          caption+=' · 中立';
        }
      }
      break;
    }
    case 'beacon':{
      const lit=!!w.progress.lights[p.id],col=lit?'#ffde8a':'#a8e9df';
      c.setLineDash([2,6]);ring(c,0,0,45,col+'9e');c.setLineDash([]);
      if(!lit&&p.id===reefBeacon){
        for(const [x,y] of [[-15,9],[11,12],[18,3]]){
          line(c,[[x-4,y],[x,y-5],[x+3,y]],'#d6b290',1.7);
        }
      }
      const diamond=outline([[0,-10],[8,0],[0,10],[-8,0]]);
      if(lit){ring(c,0,0,15,'#ffe6a126',1,true);c.fillStyle=col;c.fill(diamond);}
      else{c.fillStyle='#204e59';c.fill(diamond);}
      c.lineWidth=2;c.strokeStyle=col;c.stroke(diamond);
      if(lit)navigationLight(c,0,0,darkness,'#ffca68',2.5);
      if(p===westBayLamp&&s.voyage.keeper?.stage==='atLamp'){
        const seconds=(s.voyage.ms-s.voyage.keeper.since)/1000;
        if(seconds>=0&&seconds<2){
          const pulse=seconds%1;
          ring(c,0,0,13+24*pulse,`rgba(255,229,151,${1-pulse})`,2.4);
          ring(c,0,0,12,`rgba(255,239,182,${.7*(1-pulse)})`,1,true);
        }
      }
      break;
    }
    case 'raft':{
      const shipwright=isShipwright(p);
      offset=10*scale+12;
      if(shipwright){
        c.save();c.translate(5,-14);c.rotate(.6);
        line(c,[[0,4],[0,-5]],'#253c3a',4);
        line(c,[[0,4],[0,-5]],'#f6bd63',2.1);
        line(c,[[-5,-5],[5,-5]],'#253c3a',6);
        line(c,[[-5,-5],[5,-5]],'#ffdf91',4);
        c.restore();
      }
      if(p===keeper){
        c.save();c.translate(2+2*Math.sin(s.voyage.ms/330),-13);
        ring(c,0,0,9,'#ffda792b',1,true);
        line(c,[[-3,-2],[-2,-6],[2,-6],[3,-2]],'#55482d',1.6);
        polygon(c,[[-3.5,-3],[3.5,-3],[3,3],[-3,3]],'#ffda79');
        c.restore();caption='有人举灯求救';
      }
      if(p===rescueTarget){
        ring(c,0,0,14,'#ffe7a1',1.5);
        caption=s.aboard<shipLimit(w,'berths')?(shipwright?'E · 救船匠':'E · 救援'):'救援舱已满';
        offset=14*scale+12;
      }
      ring(c,0,0,8,'#15434b',4);ring(c,0,0,6.5,'#fc9553',4.7);
      for(let i=0;i<4;i++){
        c.beginPath();c.arc(0,0,6.5,i*Math.PI/2+.3,i*Math.PI/2+.85);
        c.lineWidth=4.7;c.strokeStyle='#fff3d8';c.stroke();
      }
      break;
    }
    case 'exit':
      ring(c,0,0,8,'#e6d2a6',1.5);offset=33;break;
    case 'shore':break;
  }
  label(c,caption,0,offset/scale,scale);
  c.restore();
}
function gatePost(c:Pen,p:Point,cap:string) {
  c.save();c.translate(...p);
  line(c,[[-4,1],[4,1]],'#e9d8b1',1.2);
  line(c,[[0,0],[0,-9]],'#582f28',3.7);
  line(c,[[0,-2],[0,-4]],'#ffeaca',2.8);
  polygon(c,[[-3,-8],[0,-13],[3,-8]],cap);c.restore();
}
function drawLinkedLights(c:Pen,w:World,r:Region,seconds:number,sky:Sky){
  const trunks=linkedTrunks(r,w.progress.lights);
  for(const [index,trunk] of trunks.entries()){
    const lamp=r.places.find(p=>p.kind==='beacon'&&p.id===trunk.id);
    const phase=(seconds*.6+index/trunks.length)%1;
    if(lamp&&distance(w.ship.point,lamp.point)<=sight)
      ring(c,...lamp.point,12+phase*12,`rgba(255,222,138,${.8*(1-phase)})`,2);
    let travelled=0;
    for(let i=1;i<trunk.lane.length;i++){
      const a=trunk.lane[i-1],b=trunk.lane[i],length=distance(a,b);
      for(let d=32+Math.ceil((travelled-32)/64)*64;d<travelled+length;d+=64){
        const t=(d-travelled)/length;
        const point:Point=[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
        if(!canSeeAtSea(w,point,sky))continue;
        const bright=Math.cos(seconds*3-d/64)>0;
        ring(c,...point,bright?7:4,bright?'#ffe4a54d':'#a4dfc336',1,true);
        ring(c,...point,2.4,bright?'#ffedb4':'#9ac9b6',1,true);
        navigationLight(c,...point,sky.darkness,bright?'#ffcf7e':'#8de9db',bright?1.35:1);
      }
      travelled+=length;
    }
  }
}

function lampBeam(c:Pen,origin:Point,target:Point,seconds:number,color:string){
  const reach=distance(origin,target)+12;
  const bearing=Math.atan2(target[1]-origin[1],target[0]-origin[0])+.07*Math.sin(seconds*1.4);
  c.save();c.translate(...origin);c.rotate(bearing);
  const glow=c.createRadialGradient(0,0,2,0,0,reach);
  glow.addColorStop(0,color+'80');glow.addColorStop(.7,color+'32');glow.addColorStop(1,color+'00');
  c.fillStyle=glow;c.beginPath();c.moveTo(0,0);c.arc(0,0,reach,-.095,.095);c.closePath();c.fill();c.restore();
}
function drawLampWaters(c:Pen,w:World,r:Region,scale:number,seconds:number,view:Path2D){
  const {ship:s,progress:p}=w,gate=litTideGate(r,p.lights),stars=r.starFix,moon=r.moonStream;
  const showGate=gate&&withinLane(s.point,gate.lane,sight+50);
  const showStars=stars&&p.lights['望星灯']&&[...stars.buoys,stars.boat].some(b=>distance(s.point,b.point)<sight+50);
  const showMoon=moon&&p.lights['月轮灯']&&moon.lane.some(q=>distance(s.point,q)<sight+50);
  if(!showGate&&!showStars&&!showMoon)return;
  c.save();c.clip(view);
  // Keep labels fully inside sight. The surrounding water and light can fade at the edge.
  const canLabel=(p:Point)=>distance(s.point,p)<sight-45/scale;
  if(showGate){
    const {lane,mouth}=gate,cap=gate.posts==='white'?'#f7f9e6':'#ff7759';
    const lamp=r.places.find(p=>p.kind==='beacon'&&p.id===mouth.id);
    if(lamp?.point===lane[0])lampBeam(c,lamp.point,lane[1],seconds,'#ffe7a2');
    const tide=gateTide(s.voyage.ms);
    line(c,lane,'#e6b86f23',18);
    c.save();c.setLineDash([3,8]);c.lineDashOffset=-seconds*8;
    line(c,lane,tide.open?'#fff2baad':'#dbba9868',1.6);c.restore();
    for(let i=1;i<lane.length;i++){
      const a=lane[i-1],b=lane[i],length=distance(a,b);
      const dx=(b[0]-a[0])/length,dy=(b[1]-a[1])/length;
      const inset=i===lane.length-1?4:0,center:Point=[b[0]-dx*inset,b[1]-dy*inset];
      const width=mouth.halfWidth;
      gatePost(c,[center[0]-dy*width,center[1]+dx*width],cap);
      gatePost(c,[center[0]+dy*width,center[1]-dx*width],cap);
      if(i!==lane.length-1)continue;
      c.save();c.translate(...center);c.rotate(Math.atan2(dy,dx));
      for(let v=3-width;v<=width-3;v+=8){
        if(tide.open&&Math.abs(v)<10)continue;
        const crest=-4+Math.sin(seconds*2+v)*2;
        line(c,[[crest,v-3],[crest-2,v],[crest,v+4]],'#fff4d7',2);
      }
      c.restore();if(canLabel(center))label(c,gate.mark.name+(tide.open?' · 通潮':' · 等潮'),center[0]-dx*21,center[1]+13/scale,scale);
    }
  }
  if(showStars){
    const lamp=r.places.find(b=>b.kind==='beacon'&&b.id==='望星灯')!;
    lampBeam(c,lamp.point,stars.buoys[Math.floor(seconds/3)%2].point,seconds,'#ffeec7');
    const known=p.charts[r.id]?.places??[],target=stars.boat.point;
    for(const [i,buoy] of stars.buoys.entries()){
      const [x,y]=buoy.point,fixed=known.includes(buoy.id);
      if(fixed){
        const dx=target[0]-x,dy=target[1]-y,far:Point=[x+dx*1.2,y+dy*1.2];
        c.save();c.setLineDash(i?[7,3,2,3]:[5,4]);line(c,[buoy.point,far],i?'#a7eaf1':'#ffdd96',1.8);c.restore();
      }
      const beat=seconds%3,bright=beat<.45||(i===1&&beat>.7&&beat<1.15);
      ring(c,x,y,24,fixed?'#b9e5d548':'#f4d79780',1);
      ring(c,x,y,bright?10:7,bright?'#ffe4a655':'#e5eab72b',1,true);
      polygon(c,[[x-5,y+3],[x+5,y+3],[x+2,y-5],[x-2,y-5]],'#e7ce83');
      for(let n=0;n<=i;n++)ring(c,x+(n-i/2)*5,y-7,2.1,bright?'#fff6cb':'#c3ad82',1,true);
      if(canLabel(buoy.point))label(c,buoy.name+(fixed?' ✓':''),x,y+16/scale,scale);
    }
    const [x,y]=target,found=known.includes(stars.boat.id);
    if(found||stars.buoys.every(b=>known.includes(b.id))&&distance(s.point,target)<=50){
      ring(c,x,y,28,'#bdedee80',1);
      polygon(c,[[x-13,y-4],[x+8,y-4],[x+16,y],[x+8,y+5],[x-12,y+5]],'#d3aa78');
      polygon(c,[[x-8,y-5],[x+3,y-5],[x+6,y],[x-6,y+1]],'#8dcde3');
      line(c,[[x-6,y-4],[x-2,y-9],[x+3,y-4]],'#e0f1e2',1.4);
      ring(c,x+8,y-2,2.2,'#fff1bd',1,true);if(canLabel(target))label(c,'守望水船',x,y+17/scale,scale);
    }
  }
  if(showMoon){
    const lamp=r.places.find(b=>b.kind==='beacon'&&b.id==='月轮灯')!;
    lampBeam(c,lamp.point,moon.lane[1],seconds,'#abf5db');
    line(c,moon.lane,'#65dcce26',moonWidth*2);
    line(c,moon.lane,'#8de6cd1c',moonWidth);
    for(let i=1;i<moon.lane.length;i++){
      const a=moon.lane[i-1],b=moon.lane[i],length=distance(a,b);
      c.save();c.translate(...a);c.rotate(Math.atan2(b[1]-a[1],b[0]-a[0]));
      for(let j=0;j<2;j++){
        const x=length*((j/2+seconds*.16)%1);
        line(c,[[x-5,-3],[x,0],[x-5,3]],'#d0ffdf',1.7);
        line(c,[[x-8,-14],[x-4,-15],[x+2,-15]],'#a9edd790',1);
        line(c,[[x-12,13],[x-6,14],[x-2,14]],'#a9edd790',1);
      }
      c.restore();
    }
    if(canLabel(moon.bend.point))label(c,'月弧流',moon.bend.point[0],moon.bend.point[1]+18/scale,scale);
  }
  c.restore();
}

function drawShipping(c:Pen,w:World,seconds:number,sky:Sky){
  for(const {kind,point,heading,opacity} of passingShips(w,seconds)){
    if(!canSeeAtSea(w,point,sky))continue;
    const mail=kind==='mail';
    c.save();c.translate(...point);c.rotate(heading);c.globalAlpha*=opacity*.9;
    if(mail)c.scale(.82,.82);
    for(const side of [-1,1]){
      line(c,[[-6,side*3],[-14,side*5],[-23,side*9]],'#b9e4db99');
    }
    const hull=outline([[-10,-4],[-4,-5],[6,-4],[12,0],[6,4],[-4,5],[-10,4]]);
    c.fillStyle=mail?'#2e8b89':'#a36d49';c.fill(hull);
    c.strokeStyle='#203c41';c.lineWidth=1.3;c.stroke(hull);
    if(mail){
      c.fillStyle='#ffe9ab';c.fillRect(-7,-3,10,6);
      line(c,[[-7,-3],[-2,1],[3,-3]],'#915636',1.1);
      polygon(c,[[3,-5],[9,0],[3,3]],'#f7faf0');
    }else{
      for(const x of [-8,-2]){
        c.fillStyle='#e2b775';c.fillRect(x,-3,5,6);
        line(c,[[x,-2],[x+5,2]],'#8c613b');
      }
      polygon(c,[[3,-8],[10,0],[3,4]],'#df9764');
      line(c,[[3,-5],[7,-3]],'#ffe5ac',1.2);
    }
    navigationLight(c,7,0,sky.darkness);
    c.restore();
  }
}

function hull(c:Pen,x:number,y:number,angle:number,enemy:boolean,sail?:ReturnType<typeof equippedSail>){
  c.save();c.translate(x,y);c.rotate(angle);
  const hull=outline([[-12,-5],[-2,-6],[8,-5],[17,0],[8,5],[-2,6],[-12,5],[-14,0]]);
  c.fillStyle=enemy?'#263739':'#bd7958';c.fill(hull);c.strokeStyle='#242f31';c.lineWidth=1.6;c.stroke(hull);
  polygon(c,[[-10,-3],[5,-4],[12,0],[5,4],[-10,3]],enemy?'#625a4e':'#eacb94');
  polygon(c,[[1,-9],[9,0],[-6,-1]],enemy?'#2f3433':sail?.color??'#fff3ce');
  polygon(c,[[-5,1],[5,1],[-2,7]],enemy?'#444744':sail?.color??'#e3e4cc');
  if(sail){
    const ink='#24435c';
    if(sail.group==='内湾诸港')line(c,[[-2,-2],[1,-4],[3,-2],[5,-3]],ink,1.1);
    if(sail.group==='北岸峡湾')polygon(c,[[-2,-2],[1,-7],[4,-2]],ink);
    if(sail.group==='东部外海')polygon(c,[[2,-7],[-1,-3],[2,-3],[1,-1],[5,-4],[2,-4]],ink);
    if(sail.group==='南部群岛')ring(c,2,-3.6,1.6,'#ffe9a6',1,true);
    line(c,[[-8,0],[-9,-9]],'#564237',1.1);
    polygon(c,[[-9,-9],[-17,-8],[-14,-6],[-17,-4],[-9,-5]],sail.color);
  }
  line(c,[[0,-7],[0,5]],'#705d43');c.restore();
}

function towDinghy(c:Pen){
  line(c,[[-13,0],[-20,1],[-28,0]],'#f1d9a6',1.2);
  const boat=outline([[-27,0],[-31,-4],[-40,-4.3],[-44,-2],[-44,2],[-40,4.3],[-31,4]]);
  c.fillStyle='#c39767';c.fill(boat);c.strokeStyle='#293c3d';c.lineWidth=1.3;c.stroke(boat);
  polygon(c,[[-29,0],[-32,-2.6],[-41,-2.8],[-42,0],[-41,2.8],[-32,2.6]],'#695e4a');
  line(c,[[-39,-3],[-39,3]],'#dab680',1.2);
  ring(c,-35,0,2.7,'#e8854c',1,true);
  ring(c,-34.2,-.5,1.5,'#ffdaaa',1,true);
}

function passageIcon(c:Pen,kind:PassageKind,seconds:number,wave:number,rowing?:DepartingFisher['direction']) {
  switch(kind){
    case 'mailbag':
      polygon(c,[[-6,-6],[-3,-9],[4,-9],[3,-5],[9,1],[8,8],[-7,9],[-10,3]],'#ddbb80');
      line(c,[[-6,-5],[3,-6]],'#675340',2);
      polygon(c,[[-5,-1],[4,-2],[5,4],[-4,5]],'#fff0c2');
      line(c,[[-5,-1],[0,2],[4,-2]],'#ad6246',1.1);break;
    case 'supplyBarrel':
      c.save();c.rotate(.22);
      polygon(c,[[-7,-8],[7,-8],[9,-2],[8,7],[5,10],[-5,10],[-8,7],[-9,-2]],'#b27d4c');
      line(c,[[-7,6],[0,8],[7,6]],'#533f35',2);
      polygon(c,[[-9,-4],[-1,-2],[9,-4],[9,2],[0,5],[-9,2]],'#fff0ce');
      polygon(c,[[0,-2],[2,1],[1,3],[-1,3],[-2,1]],'#267c7c');
      c.beginPath();c.ellipse(0,-8,7.3,3,0,0,tau);c.fillStyle='#e4bb83';c.fill();
      c.strokeStyle='#664c39';c.lineWidth=1.3;c.stroke();c.restore();break;
    case 'cargo':
      polygon(c,[[-10,-4],[5,-8],[11,-3],[11,6],[-5,10],[-10,5]],'#af7549');
      polygon(c,[[-10,-4],[5,-8],[11,-3],[-5,1]],'#e6b577');
      line(c,[[-5,-5],[1,0],[1,8]],'#f5d88b',2);
      line(c,[[3,-7],[8,-3],[8,6]],'#f5d88b',2);break;
    case 'fisher':
      if(rowing){
        c.save();c.scale(rowing,1);
        for(const side of [-1,1])line(c,[[-10,side*3],[-19,side*4],[-29,side*7]],'#c3e1c18c',1.2);
        c.restore();
      }
      polygon(c,[[-17,0],[-9,-5],[9,-4],[17,0],[8,6],[-9,6]],'#ebc991');
      polygon(c,[[-12,0],[-7,-3],[8,-2],[12,0],[7,3],[-7,3]],'#726953');
      line(c,[[1,1],[1,-17]],'#f1e6b9',1.8);
      if(rowing===undefined)polygon(c,[[2,-17],[14,-14+wave],[2,-10]],'#6cdce2');
      else polygon(c,[[2,-7],[6,-6],[4,-2],[2,-3]],'#6cdce2');
      line(c,[[-11,-3],[-4+(rowing??0)*wave*4,6]],'#dcc7a1',1.5);break;
    case 'net':
      c.rotate(-.3);
      for(let n=-9;n<=9;n+=6){
        line(c,[[n,-9],[n,9]],'#bebf92',1.1);line(c,[[-9,n],[9,n]],'#bebf92',1.1);
      }
      for(const [x,y] of [[-9,-9],[9,-9],[9,9],[-9,9]])ring(c,x,y,2,'#ffb779',1,true);
      break;
    case 'logs':
      for(const [x,y] of [[-9,-4],[2,4],[9,-5]]){
        line(c,[[x-5,y+3],[x+5,y-3]],'#624633',5);
        line(c,[[x-5,y+2],[x+4,y-3]],'#d1a077',2);
      }break;
    default:drawWildlife(c,kind,seconds,wave);
  }
}
export function drawPassagePortrait(canvas:HTMLCanvasElement,kind:PassageKind,scale=1) {
  canvas.width=152*scale;canvas.height=100*scale;
  const c=canvas.getContext('2d');
  if(!c)return;
  const info=passageCatalog[kind],period=info.family==='wildlife'?info.period:undefined;
  const water=period==='night'?'#193950':period==='day'?'#397577':'#386568';
  const ripple=period==='night'?'#416579':'#65928b';
  canvas.style.backgroundColor=water;
  c.scale(scale,scale);
  c.save();c.translate(76,51);c.scale(3,3);c.lineCap='round';c.lineJoin='round';
  line(c,[[-28,9],[-15,8],[-7,9]],ripple,.7);
  line(c,[[7,-10],[16,-11],[25,-10]],ripple,.7);
  if(period){
    c.save();c.translate(-20.25,-12);c.scale(.82,.82);
    if(period==='night'){
      c.fillStyle='#ffe6a2';c.beginPath();c.arc(0,0,3,.5,4.44);
      c.bezierCurveTo(-1,0,0,2,2.63,1.44);c.fill();
    }else{
      ring(c,0,0,1.9,'#ffdd86',1,true);
      for(let i=0;i<8;i++){
        const x=Math.cos(i*tau/8),y=Math.sin(i*tau/8);
        line(c,[[2.8*x,2.8*y],[3.6*x,3.6*y]],'#ffdd86',.65);
      }
    }
    c.restore();
    c.translate(1.5,.25);c.scale(.93,.93);
  }
  passageIcon(c,kind,0,0);
  c.restore();
  c.globalCompositeOperation='destination-over';
  c.fillStyle=water;c.fillRect(0,0,152,100);
  c.globalCompositeOperation='source-over';
}
function drawFishingNet(c:Pen,s:Ship,event:PassageEvent,scale:number,seconds:number){
  const {angle,halfLength:h,hit}=event.net!;
  const [x,y]=event.point,r=netRadius;
  c.save();c.translate(x,y);c.rotate(angle);
  // Only the floats move with the swell. The warning line follows the collision capsule.
  c.beginPath();c.roundRect(-h-r,-r,2*(h+r),2*r,r);
  c.fillStyle=hit?'#d9483b59':'#ec9c5129';c.fill();
  c.strokeStyle='#153c41b3';c.lineWidth=2.6;c.stroke();
  if(!hit)c.setLineDash([4,4]);
  c.strokeStyle=hit?'#ff8066':'#ffc083';c.lineWidth=hit?1.9:1.3;c.stroke();c.setLineDash([]);

  const rope:Point[]=[[-h,0],[-h+7,-5],[h-7,-5],[h,0]];
  const mesh=outline([...rope,[h-7,6],[-h+7,6]]);
  c.fillStyle='#163b41db';c.fill(mesh);
  c.save();c.clip(mesh);c.beginPath();
  for(let i=-h-8;i<=h+8;i+=8){
    c.moveTo(i-6,-6);c.lineTo(i+6,6);
    c.moveTo(i+6,-6);c.lineTo(i-6,6);
  }
  c.strokeStyle=hit?'#ffb697':'#b3c7ac';c.lineWidth=.8;c.stroke();c.restore();
  c.strokeStyle='#87a998';c.lineWidth=1;c.stroke(mesh);
  line(c,rope,'#513d32',2.6);line(c,rope,'#f5cf8d',1.35);
  const count=Math.round(2*h/18);
  for(let i=0;i<=count;i++){
    const end=i===0||i===count,at=-h+i*2*h/count;
    const bob=Math.sin(seconds*2+at*.09)*.7,level=(end?0:-5)+bob;
    const size=end?5.5:2.4;
    ring(c,at,level,size+1.1,'#1b393d',1,true);
    ring(c,at,level,size,hit?'#f45d45':'#ff9c49',1,true);
    if(end){
      ring(c,at,level,size,'#fff3c9',1.2);
      line(c,[[at-4,level],[at+4,level]],'#fff4ce',2.3);
    }else ring(c,at-.5,level-.7,1,'#ffe6a8',1,true);
  }
  c.restore();

  // Project the upright label onto the net normal, on the side away from the hull.
  const nx=-Math.sin(angle),ny=Math.cos(angle);
  const side=(s.point[0]-x)*nx+(s.point[1]-y)*ny;
  const [cx,cy]=hit?s.point:event.point;
  const clearance=hit?Math.max(22,r+Math.abs(side)):r;
  const pad=((hit?44:32)*Math.abs(nx)+9*Math.abs(ny)+5)/scale;
  const offset=(side<0?1:-1)*(clearance+pad);
  const caption=hit?'割网中 · '+Math.ceil((event.expiresAt-s.voyage.ms)/1000)+' 秒':passageCatalog.net.name;
  label(c,caption,cx+nx*offset,cy+ny*offset,scale);
}
function drawDriftwood(c:Pen,s:Ship,event:PassageEvent,scale:number,seconds:number){
  const drift=event.drift!;
  const centers=driftwoodPositions(event.point,drift,s.voyage.ms);
  for(const point of centers){
    c.save();c.translate(...point);
    ring(c,0,0,woodRadius,'#df793536',1,true);
    c.setLineDash([3,3]);ring(c,0,0,woodRadius,'#ffbd79',1.4);c.setLineDash([]);
    passageIcon(c,'logs',seconds,0);
    // Keep the gap clear. Place the arrows beside the drift path.
    c.rotate(drift.angle);c.translate(0,-woodRadius-6);
    for(const [color,width] of [['#243f44',4],['#ffcf8c',2]] as const){
      line(c,[[-7,0],[6,0]],color,width);
      line(c,[[2,-4],[6,0],[2,4]],color,width);
    }
    c.restore();
  }
  const [x,y]=centers[1],dx=Math.cos(drift.angle),dy=Math.sin(drift.angle);
  const offset=woodRadius+(26*Math.abs(dx)+10*Math.abs(dy)+4)/scale;
  label(c,passageCatalog.logs.name,x+dx*offset,y+dy*offset,scale);
}
function passageSite(c:Pen,kind:PassageKind,point:Point,scale:number,seconds:number,rowing?:DepartingFisher['direction'],page?:string) {
  const info=passageCatalog[kind];
  const wave=Math.sin(seconds*2+(kind==='fisher'?point[1]:point[0]));
  c.save();c.translate(...point);
  if(info.family==='hazard'){
    ring(c,0,0,hazardRadius,'#e8995c28',1,true);
    c.setLineDash([3,3]);ring(c,0,0,hazardRadius,'#ffc083',1.4);c.setLineDash([]);
  }
  c.save();c.translate(0,wave*1.3);
  passageIcon(c,kind,seconds,wave,rowing);
  if(page){
    c.save();c.translate(-11,-11);c.rotate(-.24);
    const leaf=outline([[-5,-7],[1,-7],[5,-3],[5,7],[-5,7]]);
    c.lineWidth=2;c.strokeStyle='#58452d';c.stroke(leaf);
    c.fillStyle='#ffdf8d';c.fill(leaf);
    polygon(c,[[1,-7],[1,-3],[5,-3]],'#bc742d');
    line(c,[[-3,-1],[2,-1]],'#95582f',1.2);
    line(c,[[-3,2],[1,2]],'#95582f',1.2);
    c.restore();
  }
  c.restore();
  label(c,page?page+' · 图页':info.name,0,info.family==='hazard'?hazardRadius+12/scale:14+10/scale,scale);
  c.restore();
}
function drawSplash(c:Pen,[x,y]:Point,radius:number,spread:number){
  c.save();c.globalAlpha*=1-spread;
  ring(c,x,y,radius*(.55+spread*1.3),'#e6f7eb',2);
  ring(c,x,y,radius*(.25+spread),'#b1dcd6',1);
  for(const side of [-1,1])line(c,[[x+side*2,y-2],[x+side*(5+spread*5),y-8-spread*5]],'#f2f7dc',2);
  c.restore();
}
function drawShellTarget(c:Pen,[x,y]:Point,radius:number){
  ring(c,x,y,radius,'#eb604d6e',1,true);ring(c,x,y,radius,'#ff9277',1.8);
  line(c,[[x-5,y],[x+5,y]],'#ffe7c2',1.4);line(c,[[x,y-5],[x,y+5]],'#ffe7c2',1.4);
}
function drawShellFlight(c:Pen,[ox,oy]:Point,[x,y]:Point,progress:number){
  const arc=(t:number):Point=>[ox+(x-ox)*t,oy+(y-oy)*t-72*t*(1-t)];
  const tip=arc(progress);
  line(c,[arc(Math.max(0,progress-.12)),arc(Math.max(0,progress-.06)),tip],'#ffcd89',2.6);
  ring(c,...tip,4,'#343d40',1,true);ring(c,...tip,4,'#ffe6ae',1.4);
}
function drawBatteryShell(c:Pen,shot:NonNullable<ReturnType<typeof batteryShot>>,target:Point){
  const origin=shot.contact.position,radius=lookoutRules.radius;
  if(shot.phase==='impact'){
    drawSplash(c,target,radius,Math.min(1,shot.elapsedMs/lookoutRules.splashMs));
    return;
  }
  c.save();
  if(shot.phase==='covering'||shot.phase==='tracking'){
    c.setLineDash([3,5]);line(c,[origin,target],'#ffc581b3',1);
    const closing=shot.phase==='covering'?18-7*shot.progress:22-5*shot.elapsedMs/shot.fire.trackingMs;
    ring(c,...target,closing,'#ffbe6c',2);c.setLineDash([]);
  }else drawShellTarget(c,target,radius);
  drawShellFlight(c,origin,target,shot.progress);
  c.restore();
}
function drawPirateShells(c:Pen,s:Ship){
  const {flightMs,splashMs,radius}=pirateFire;
  for(const {origin,target,at} of s.voyage.pirateShells??[]){
    const elapsed=s.voyage.ms-at;
    if(elapsed<0||elapsed>=flightMs+splashMs)continue;
    if(elapsed>=flightMs){
      drawSplash(c,target,radius,(elapsed-flightMs)/splashMs);
      continue;
    }
    const progress=elapsed/flightMs;
    drawShellTarget(c,target,radius);
    // The outer arc counts down while the red disk stays at the actual hit radius.
    c.beginPath();c.arc(...target,radius+2.5,-tau/4,tau*(.75-progress));
    c.strokeStyle='#ffe5ac';c.lineWidth=1.6;c.stroke();
    drawShellFlight(c,origin,target,progress);
  }
}
function drawPirateHp(c:Pen,[x,y]:Point,hp:number,max:number){
  const width=24/max;
  c.fillStyle='#1b2c32';c.fillRect(x-13,y-25,26,5);
  for(let i=0;i<max;i++){
    c.fillStyle=i<hp?'#ff856f':'#69464a';
    c.fillRect(x-12+i*width,y-24,width-1,3);
  }
}
function drawTackGuides(c:Pen,s:Ship,wind:Weather){
  const trim=s.voyage.trim;
  if(!trim||s.phase!=='sailing'||s.boostUntil>s.voyage.ms||s.anchorUntil>s.voyage.ms||
    s.voyage.turnabout||trappedNet(s))return;
  const progress=tackProgress(s,wind);
  c.save();c.translate(...s.point);c.rotate(wind.bearing+Math.PI);
  for(const side of [-1,1]){
    const active=trim.side===side?progress:0;
    c.save();c.rotate(side*tackAngle);
    c.beginPath();c.arc(0,0,39,-tackTolerance,tackTolerance);
    c.arc(0,0,24,tackTolerance,-tackTolerance,true);c.closePath();
    c.fillStyle=active?'#78f8dc70':'#79ebd732';c.fill();
    c.strokeStyle='#b7f5e1aa';c.lineWidth=.7;c.stroke();
    c.beginPath();c.arc(0,0,39,-tackTolerance,tackTolerance);
    c.lineWidth=3.8;c.strokeStyle='#123e45';c.stroke();
    c.lineWidth=2;c.strokeStyle=active===1?'#ffe18a':'#a0f5e0';c.stroke();
    if(active)line(c,[[24,0],[24+13*active,0]],'#ffdf90',1.8);
    c.restore();
  }
  c.restore();
}
function actionEffects(c:Pen,w:World,wind:Weather,sky:Sky){
  const s=w.ship,[x,y]=s.point,now=s.voyage.ms,contact=s.contact;
  drawTackGuides(c,s,wind);
  if(contact){
    const incoming=batteryShot(w);
    if(incoming){
      for(const target of incoming.targets)drawBatteryShell(c,incoming,target);
    }
    else if(contact.phase==='warning'||contact.phase==='impact'){
      const [tx,ty]=contact.target;
      ring(c,tx,ty,shellRadius,contact.phase==='impact'?'#ffbd6ca8':'#f06e594c',1,true);
      ring(c,tx,ty,shellRadius,'#ffac85',1.6);line(c,[[tx-5,ty],[tx+5,ty]],'#ffd4a5');
      line(c,[[tx,ty-5],[tx,ty+5]],'#ffd4a5');
    }
  }
  for(const pirate of s.pirates){
    const [ex,ey]=pirate.position;
    const home=regions[s.region].places.find(p=>p.id===pirate.homeId);
    hull(c,ex,ey,Math.atan2(pirate.target[1]-ey,pirate.target[0]-ex),true);
    if(pirate.snaredUntil>now)ring(c,ex,ey,17,'#d6c886',2);
    if(home)drawPirateHp(c,pirate.position,pirateHp(s,home,pirate.patrolIndex),pirateMaxHp(home));
  }
  for(const shot of s.shots){
    if(now<shot.at)continue;
    line(c,[shotPoint(shot,now-32),shotPoint(shot,now)],'#ffe7a6',2.3);
  }
  if(s.net){
    const [nx,ny]=s.net.point;
    ring(c,nx,ny,25,'#e0c992');c.save();
    c.beginPath();c.arc(nx,ny,25,0,tau);c.clip();
    for(let i=-48;i<=48;i+=8){
      line(c,[[nx+i-25,ny-25],[nx+i+25,ny+25]],'#d4ce956e');
      line(c,[[nx+i+25,ny-25],[nx+i-25,ny+25]],'#d4ce956e');
    }
    c.restore();
  }
  c.save();c.translate(x,y);
  const motion=s.phase==='sailing'?windMotion(s,wind):null;
  if(seaBrakeActive(s)){
    const left=(s.voyage.seaBrakeUntil!-s.voyage.ms)/aids.seaBrake.duration;
    ring(c,0,0,25,'#10464b',4);
    c.beginPath();c.arc(0,0,25,-Math.PI/2,tau*left-Math.PI/2);
    c.strokeStyle='#ffdb91';c.lineWidth=2.4;c.stroke();
    line(c,[[-4,32],[4,32]],'#ffdb91',2);
    line(c,[[0,30],[0,41]],'#ffdb91',2);
    line(c,[[-6,36],[-4,39],[0,41],[4,39],[6,36]],'#ffdb91',2);
  }
  if(motion&&motion.speed>.05){
    const length=16+motion.speed*1.5,spread=6+motion.speed*.35;
    const fast=s.speed>.05&&wind.fullDrive>wind.cruiseSpeed;
    const course=Math.atan2(motion.velocity[1],motion.velocity[0]);
    c.save();c.rotate(course);
    const foam=c.createLinearGradient(-5,0,-length,0);
    foam.addColorStop(0,fast?'#e8f7d8ff':'#d6ebd5cf');
    foam.addColorStop(.6,fast?'#e8f7d8db':'#c3e1c18c');
    foam.addColorStop(1,'#c3e1c100');
    c.strokeStyle=foam;c.lineWidth=fast?2.6:1.6;
    for(const sign of [-1,1]){
      c.beginPath();c.moveTo(-5,sign*4);c.quadraticCurveTo(-length*.55,sign*5,-length,sign*spread);
      c.stroke();
    }
    if(fast){c.setLineDash([7,6]);line(c,[[-10,0],[-length*.8,0]],'#e0f3d5a8',2);}
    // Keep the bow as the steering reference. Show the ground track when it
    // separates from the bow, including when the wind carries us backwards.
    const deviation=Math.abs((compassDegrees(course)-compassDegrees(s.heading)+540)%360-180);
    if(deviation>=6){
      const tip=s.voyage.towedSurvivor&&deviation>155?54:s.voyage.trim?50:29+Math.min(12,motion.speed*.4);
      const mark:Point[]=[[tip-6,-4],[tip,0],[tip-6,4]];
      c.setLineDash([]);
      line(c,mark,'#103b42',3.8);
      line(c,mark,deviation>90?'#ffc579':'#abf4e2',2);
    }
    c.restore();
  }
  c.rotate(s.heading);
  if(s.voyage.towedSurvivor)towDinghy(c);
  if(s.shield||s.charge||(s.phase==='sailing'&&s.anchorUntil>now))ring(c,0,0,20,s.charge?'#fbd47c':'#abe6d4',1.6);
  if(s.escort)polygon(c,[[-14,13],[-18,17],[-24,16],[-19,13],[-20,11]],'#8fcacb');
  c.restore();hull(c,x,y,s.heading,false,equippedSail(w.progress));
  if(sky.darkness){
    c.save();c.translate(x,y);c.rotate(s.heading);
    navigationLight(c,-9,-4,sky.darkness,'#fd7153',.76);
    navigationLight(c,-9,4,sky.darkness,'#53ffee',.76);
    if(sky.lamp)navigationLight(c,14,0,sky.darkness,'#ffca5c',1.55);
    c.restore();
  }
  drawPirateShells(c,s);
}

function drawSounding(c:Pen,s:Ship,r:Region,scale:number){
  const scan=activeSounding(s);
  if(!scan)return;
  const [x,y]=scan.origin,start=scan.heading-soundingHalfAngle,end=scan.heading+soundingHalfAngle;
  const sector=new Path2D();
  sector.moveTo(x,y);sector.arc(x,y,soundingRadius,start,end);sector.closePath();
  c.save();
  const water=new Path2D(),contacts=soundingInView(s);
  water.rect(0,0,r.width,r.height);
  for(const bank of regionGeometry(r).land)water.addPath(bank.path);
  c.clip(water,'evenodd');
  c.fillStyle=contacts.length?'#ed9a512b':'#92e2cd38';c.fill(sector);
  c.strokeStyle=contacts.length?'#ffcd86':'#b4eee0df';c.lineWidth=1.6/scale;c.stroke(sector);
  for(const fraction of [1/3,2/3]){
    c.beginPath();c.arc(x,y,soundingRadius*fraction,start,end);
    c.strokeStyle='#c2eee373';c.lineWidth=1/scale;c.stroke();
  }
  for(const {id,reef} of r.places){
    if(!reef||!scan.reefIds.includes(id)||s.voyage.cleared.includes(id))continue;
    const edge=outline(reef.polygon),current=contacts.includes(id);
    c.save();
    if(!current){c.globalAlpha=.72;c.setLineDash([6/scale,5/scale]);}
    c.fillStyle=current?'#ed9a5155':'#ed9a511f';c.fill(edge);
    c.strokeStyle='#704a35';c.lineWidth=4.5/scale;c.stroke(edge);
    c.strokeStyle='#ffad62';c.lineWidth=2.8/scale;c.stroke(edge);
    c.restore();
  }
  if(!contacts.length){
    const reach=soundingRadius*.63;
    label(c,'扇区内无礁',x+reach*Math.cos(scan.heading),y+reach*Math.sin(scan.heading),scale);
  }
  c.restore();
}

function drawGrapple(c:Pen,s:Ship){
  const hook=s.voyage.grappleMarker;
  if(!hook||hook.region!==s.region||s.voyage.ms>=hook.until)return;
  const length=distance(hook.origin,hook.target);
  c.save();c.globalAlpha*=Math.min(1,(hook.until-s.voyage.ms)/240);
  c.translate(...hook.origin);
  c.rotate(Math.atan2(hook.target[1]-hook.origin[1],hook.target[0]-hook.origin[0]));
  if(length>24){
    const rope:Point[]=[[13,0],[length-11,0]];
    line(c,rope,'#304644',2.8);line(c,rope,'#e6c48b',1.35);
  }
  c.translate(length,0);
  const iron=new Path2D();
  iron.moveTo(-10,0);iron.lineTo(-2,0);iron.bezierCurveTo(7,0,6,-11,0,-11);
  iron.quadraticCurveTo(-4,-11,-4,-6);
  c.strokeStyle='#24494b';c.lineWidth=4.6;c.stroke(iron);
  c.strokeStyle='#fff1ba';c.lineWidth=2.4;c.stroke(iron);
  polygon(c,[[-6,-8],[-4,-4],[-1,-8]],'#fff1ba');
  ring(c,-11,0,1.8,'#ffdfa2',1.2);c.restore();
}

function guidance(c:Pen,w:World,scale:number){
  const s=w.ship,navigation=destinationRoute(w.progress,s),marker=navigation?.marker;
  const destination=navigation?.direction;
  const lamp=activeBearing(w);
  const next=lamp?.via?lamp.via+'航口':lamp?.name;
  for(const [target,color,caption] of [[destination,'#f2cf83',null],[lamp?.point,'#a4e6de',next]] as const){
    if(!target)continue;
    const d=distance(s.point,target);if(d<1)continue;
    const gap=Math.min(sight-10,d);
    const end:Point=[s.point[0]+(target[0]-s.point[0])*gap/d,s.point[1]+(target[1]-s.point[1])*gap/d];
    c.setLineDash([4,5]);line(c,[s.point,end],color,1.2);c.setLineDash([]);
    c.save();c.translate(...end);c.rotate(Math.atan2(target[1]-s.point[1],target[0]-s.point[0]));
    line(c,[[-6,-4],[0,0],[-6,4]],color,2);c.restore();
    if(caption&&d>sight){
      label(c,'往'+caption,(s.point[0]+end[0])/2,(s.point[1]+end[1])/2-14/scale,scale);
    }
  }
  if(marker?.region===s.region){
    ring(c,...marker.point,14,'#f9d485',1.5);label(c,'⚑ '+marker.label,marker.point[0],marker.point[1]-26/scale,scale);
  }
}
// These small flecks stay in chart coordinates even when the ship keeps
// pace with the moving crests. Both rendering paths share this reference.
function flecks(c:Pen,v:View){
  c.beginPath();
  for(let y=Math.floor(v.y/38)*38;y<v.y+v.height;y+=38){
    for(let x=Math.floor(v.x/38)*38;x<v.x+v.width;x+=38){
      const seed=Math.sin(x*.63+y*2.17)*1733;
      const a=x+15+13*(seed%1),b=y+18+16*((seed*37)%1);
      const length=3.5+1.5*Math.sin(seed);
      c.moveTo(a,b);c.lineTo(a+length,b-.7);
      if(length>3){c.moveTo(a+6,b+1.5);c.lineTo(a+7,b+1.5);}
    }
  }
  c.strokeStyle='#c2eee260';c.lineWidth=1;c.stroke();
}
function fallback(c:Pen,v:View,wind:Weather,sea:string,origin:Point){
  c.fillStyle=sea;c.fillRect(v.x,v.y,v.width,v.height);
  const step=64,dx=Math.cos(wind.bearing),dy=Math.sin(wind.bearing);
  c.save();c.rotate(wind.bearing);
  c.beginPath();
  for(let row=Math.floor((v.y-origin[1])/step);row*step+origin[1]<v.y+v.height;row++){
    const start=origin[0]+step*Math.sin(row*43.1);
    for(let col=Math.floor((v.x-start)/step);col*step+start<v.x+v.width;col++){
      if(Math.sin(row*17.8+col*67.2)>wind.force*1.2-.2)continue;
      const seed=Math.sin(93.3*row+17.1*col);
      const a=start+col*step+32+seed*15,b=origin[1]+row*step+32+Math.sin(col*82.1+row)*15;
      const x=a*dx+b*dy,y=b*dx-a*dy;
      const span=8+5*wind.force+3*seed;
      c.moveTo(x-4,y-span);c.quadraticCurveTo(x+5+wind.force*4,y,x-4,y+span);
    }
  }
  c.strokeStyle='#c6e6d9';c.lineWidth=1+wind.force;c.globalAlpha=.35+.3*wind.force;c.stroke();c.restore();
}
export function createWorldScene(ocean:HTMLCanvasElement,chart:HTMLCanvasElement):(w:World)=>void{
  const c=chart.getContext('2d');
  if(!c)throw Error('无法创建航行画布');
  const drawSwimmingWildlife=createSwimmingWildlife();
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
  const swellOrigin:Point=[0,0];
  let waveTime=0,lastVoyage:Ship['voyage']|undefined;
  let gpu:ReturnType<typeof createGPU>|null=null,lastWorld:World|undefined;
  const seas=new Map<string,ReturnType<ReturnType<typeof createGPU>['upload']>>();
  function prepare(){try{gpu=createGPU(ocean);}catch{gpu=null;}}
  prepare();
  ocean.addEventListener('webglcontextlost',event=>{event.preventDefault();gpu=null;seas.clear();if(lastWorld)draw(lastWorld);});
  ocean.addEventListener('webglcontextrestored',()=>{prepare();if(lastWorld)draw(lastWorld);});
  function draw(w:World){
    lastWorld=w;
    const width=chart.clientWidth,height=chart.clientHeight;
    if(!width||!height||!c)return;
    const dpr=window.devicePixelRatio||1;
    if(chart.width!==Math.round(width*dpr))chart.width=Math.round(width*dpr);
    if(chart.height!==Math.round(height*dpr))chart.height=Math.round(height*dpr);
    const scale=Math.min(width/360,height/400,2.2);
    const s=w.ship,r=regions[s.region],wind=windFor(w);
    const sky=daylight(w),view=visibleWater(s,sky);
    const now=(s.voyage.ms+s.berthMs)/1000,seconds=reduced.matches?0:now;
    if(s.voyage!==lastVoyage||now<waveTime){
      swellOrigin[0]=swellOrigin[1]=0;
    }else if(!reduced.matches){
      // Integrate travel instead of applying the latest wind to the whole
      // voyage. A new wind changes the velocity without jumping the crests.
      const travel=(now-waveTime)*swellSpeed(wind.force);
      swellOrigin[0]+=travel*Math.cos(wind.bearing);
      swellOrigin[1]+=travel*Math.sin(wind.bearing);
    }
    lastVoyage=s.voyage;waveTime=now;
    const v:View={x:s.point[0]-width/(2*scale),y:s.point[1]-height/(2*scale),width:width/scale,height:height/scale};
    const color=wind.type==='storm'?'#274858':wind.type==='overcast'?'#38646a':waters[r.group]??'#2b6368';
    c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,chart.width,chart.height);
    c.setTransform(scale*dpr,0,0,scale*dpr,-v.x*scale*dpr,-v.y*scale*dpr);
    if(gpu){
      try{
        let sea=seas.get(color);
        if(!sea){
          const mesh=new Mesh();mesh.rect(-32000,-32000,64000,64000,color);sea=gpu.upload(mesh);seas.set(color,sea);
        }
        gpu.render(null,null,v,{sea,wind,seconds,swellOrigin});
      }catch{gpu.dispose();gpu=null;seas.clear();}
    }
    if(!gpu)fallback(c,v,wind,color,swellOrigin);
    c.lineJoin='round';c.lineCap='round';
    flecks(c,v);
    const vignette=c.createRadialGradient(...s.point,60,...s.point,Math.max(v.width,v.height)*.65);
    vignette.addColorStop(0,'#d7eabe06');vignette.addColorStop(1,'#06272d66');
    c.fillStyle=vignette;c.fillRect(v.x,v.y,v.width,v.height);
    drawNightWater(c,v,sky,wind,seconds);
    const trial=trialTarget(w);
    if(trial?.kind==='line')drawWaveLine(c,trial,s.point,seconds,sky.darkness);
    const mapped=knownWater(w,r,v,view);
    c.save();c.beginPath();c.rect(0,0,r.width,r.height);c.clip();
    const guided=!missingChartQuest(w.progress,r.id),path=guided?routes(v,r):null;
    c.globalAlpha=1-sky.darkness*.25;
    if(path){c.lineWidth=1.3;c.strokeStyle='#bdcdb393';c.setLineDash([5,7]);c.stroke(path);c.setLineDash([]);}
    c.save();c.clip(mapped);
    if(path){c.lineWidth=1.8;c.strokeStyle='#b9dec6';c.stroke(path);}
    c.globalAlpha=1;
    coastline(c,r,v,w,sky);
    paintReefWaters(c,r,w.progress,s.voyage.cleared,scale,true);
    c.restore();
    c.globalAlpha=1;
    drawSounding(c,s,r,scale);
    c.restore();
    // Keep the actual outer bank distinct from the open navigable passages.
    c.save();c.clip(mapped);
    const gate=litTideGate(r,w.progress.lights),mouths=gate?[...r.exits,gate.mouth]:r.exits;
    for(const [cx,cy,angle,span] of [[0,0,0,r.width],[r.width,0,Math.PI/2,r.height],
      [r.width,r.height,Math.PI,r.width],[0,r.height,-Math.PI/2,r.height]]){
      const dx=Math.cos(angle),dy=Math.sin(angle);
      if(!intersects(v,Math.min(cx,cx+dx*span)-sight,Math.min(cy,cy+dy*span)-sight,
        Math.max(cx,cx+dx*span)+sight,Math.max(cy,cy+dy*span)+sight))continue;
      c.save();c.translate(cx,cy);c.rotate(angle);
      const shore=new Path2D();shore.rect(0,-sight-48,span,sight+60);
      for(const e of mouths)if(Math.abs(e.normal[0]-dy)<.01&&Math.abs(e.normal[1]+dx)<.01){
        const along=(e.point[0]-cx)*dx+(e.point[1]-cy)*dy;
        shore.rect(along-e.halfWidth,-sight-48,e.halfWidth*2,sight+60);
      }
      c.clip(shore,'evenodd');
      c.fillStyle=grasses[r.group]??'#8e9875';c.fillRect(0,-sight-48,span,sight+48);
      c.fillStyle='#b7b58f';c.fillRect(0,-7,span,7);
      c.fillStyle='#e0cca1';c.fillRect(0,-2,span,2);
      c.fillStyle='#a0d5b738';c.fillRect(0,0,span,6);
      if(sky.darkness){
        c.globalAlpha=.62*sky.darkness;c.fillStyle='#101737';c.fillRect(0,-sight-48,span,sight+48);
      }
      c.restore();
    }
    c.restore();
    const known=w.progress.charts[r.id]?.places??[];
    if(sky.darkness)for(const p of r.places){
      if(p.kind!=='beacon'||!w.progress.lights[p.id])continue;
      const [x,y]=p.point;
      if(intersects(v,x-lightReach,y-lightReach,x+lightReach,y+lightReach)&&(known.includes(p.id)||canSeeAtSea(w,p.point,sky)))
        drawLighthouse(c,x,y,sky.darkness,seconds);
    }
    drawBowLight(c,s,sky,view);
    if(trial)drawTrialGuide(c,trial,s.point,scale,seconds);
    drawLinkedLights(c,w,r,seconds,sky);
    drawShipping(c,w,seconds,sky);
    drawLampWaters(c,w,r,scale,seconds,view);
    if(sightedHarborReef(w)!==undefined)label(c,'封港礁',...harborReef.point,scale);
    const rescueTarget=nearbyRaft(w),keeper=keeperRaft(w);
    for(const p of r.places){
      if(p.kind==='reef'||p.kind==='seamark'||isRescuedRaft(w.progress,p))continue;
      const [x,y]=p.point;
      const remembered=known.includes(p.id)&&(guided||p.kind!=='beacon'||sky.darkness&&w.progress.lights[p.id]);
      const enemy=p.kind==='pirate'||p.kind==='fort',margin=enemy?enemyRange(p.id):100;
      if(!intersects(v,x-margin,y-margin,x+margin,y+margin))continue;
      const visible=canSeeAtSea(w,p.point,sky);
      if(!remembered&&!visible&&!(enemy&&distance(s.point,p.point)<=sight))continue;
      if(sky.darkness&&p.kind==='raft'&&!visible)ring(c,x,y,5,'#ffe6bd85',1);
      else site(c,w,r,p,scale,rescueTarget,keeper,sky.darkness);
    }
    for(const event of s.voyage.passage?.active??[]){
      const gap=passageDistance(event,s.point,s.voyage.ms);
      if(gap>(event.net?.lookout??sight))continue;
      if(!visiblePassage(w,event,sky))continue;
      if(isWildlife(event)){
        const [x,y]=drawSwimmingWildlife(c,event,s,gap,seconds);
        const captionY=y+14+10/scale;
        c.save();
        c.globalAlpha*=Math.min(1,Math.max(0,(Math.hypot(x-s.point[0],captionY-s.point[1])-16)/16));
        label(c,passageCatalog[event.kind].name,x,captionY,scale);
        c.restore();
      }
      else if(event.kind==='net'&&event.net)drawFishingNet(c,s,event,scale,seconds);
      else if(event.drift)drawDriftwood(c,s,event,scale,seconds);
      else passageSite(c,event.kind,event.point,scale,seconds,undefined,findPage(w,event));
    }
    for(const boat of s.voyage.passage?.departingFishers??[]){
      const gap=distance(s.point,boat.point);
      if(gap>=sight||!canSeeAtSea(w,boat.point,sky))continue;
      c.save();c.globalAlpha*=Math.min(1,(sight-gap)/20);
      passageSite(c,'fisher',boat.point,scale,seconds,boat.direction);
      c.restore();
    }
    drawSeaOrders(c,w,scale,seconds);
    drawInletRescue(c,w,scale,seconds);
    drawSeaMonster(c,s,scale,seconds);
    guidance(c,w,scale);actionEffects(c,w,wind,sky);drawGrapple(c,s);
  }
  return draw;
}
