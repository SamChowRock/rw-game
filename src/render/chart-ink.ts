import type { Region, Point, Place, Progress, World } from '../world/types.ts';
import { missingChartQuest } from '../world/quests.ts';
import { harborReef } from '../world/atlas.ts';
import { placeName } from '../world/labels.ts';
import { harborReefOpen } from '../world/passage-gear.ts';
import { hostileShore } from '../world/pirates.ts';

type Chart = { region: Region; cells: Path2D; bounds: [number, number, number, number] };
const water = '#a5c9b9';
const ink = '#183f3f';
const outlines = new WeakMap<Point[], Path2D>();

function polygon(points: Point[]) {
  const saved = outlines.get(points);
  if (saved) return saved;
  const path = new Path2D();
  path.moveTo(...points[0]);
  for (const point of points.slice(1)) path.lineTo(...point);
  path.closePath();
  outlines.set(points, path);
  return path;
}

export function paintReefWaters(ctx:CanvasRenderingContext2D,region:Region,progress:Progress,cleared:readonly string[],scale:number,atSea:boolean){
  for(const site of region.places){
    const reef=site.reef;
    if(!reef||cleared.includes(site.id))continue;
    if(site.id===harborReef.id?harborReefOpen(progress):!progress.lights[reef.lamp])continue;
    const shape=polygon(reef.polygon);
    ctx.save();
    ctx.fillStyle=atSea?'#bbae617a':'#b09456a8';
    ctx.fill(shape);
    ctx.strokeStyle=atSea?'#f0dc98':'#6b5636';ctx.lineWidth=1.3/scale;
    ctx.setLineDash([5/scale,3/scale]);ctx.stroke(shape);
    ctx.clip(shape);
    const [x,y]=site.point,spacing=Math.max(10,5/scale);
    ctx.strokeStyle=atSea?'#f1dfaaba':'#685934';
    ctx.lineWidth=1.6/scale;ctx.lineCap='round';
    ctx.setLineDash([1/scale,spacing]);ctx.beginPath();
    for(let row=-Math.ceil(90/spacing);row<=Math.ceil(90/spacing);row++){
      const py=y+row*spacing;
      ctx.moveTo(x-100+(row%2)*spacing*.5,py);ctx.lineTo(x+100,py);
    }
    ctx.stroke();
    ctx.restore();
  }
}

export function paintWater(ctx: CanvasRenderingContext2D, chart: Chart, origin: Point, scale: number, progress: Progress, detailed: boolean, cleared:readonly string[]=[]) {
  ctx.save();
  ctx.translate(...origin);
  ctx.scale(scale, scale);
  ctx.fillStyle = water;
  ctx.fill(chart.cells);
  ctx.clip(chart.cells);
  ctx.fillStyle = '#a5ad8b';
  for (const land of chart.region.land) ctx.fill(polygon(land.polygon));
  if (detailed && !missingChartQuest(progress,chart.region.id)) {
    ctx.beginPath();
    for (const route of chart.region.routes) {
      ctx.moveTo(...route[0]);
      for (const point of route.slice(1)) ctx.lineTo(...point);
    }
    ctx.lineWidth = 1.3 / scale;
    ctx.strokeStyle = '#537f75';
    ctx.stroke();
  }
  if(detailed){
    const region=chart.region,known=progress.charts[region.id]?.places??[];
    paintReefWaters(ctx,region,progress,cleared,scale,false);
    const markedLane=(lane:Point[],color:string)=>{
      ctx.beginPath();ctx.moveTo(...lane[0]);
      for(const pt of lane.slice(1))ctx.lineTo(...pt);
      ctx.strokeStyle=color;ctx.lineWidth=1.6/scale;ctx.stroke();
    };
    const gate=region.tideGate;
    if(gate&&known.includes(gate.mark.id))markedLane(gate.lane,gate.posts==='white'?'#365b83':'#a14f38');
    if(region.moonStream&&known.includes('月弧流'))markedLane(region.moonStream.lane,'#28796f');
    if(region.starFix){
      const target=region.starFix.boat.point;
      ctx.save();ctx.setLineDash([4/scale,3/scale]);
      for(const [i,buoy] of region.starFix.buoys.entries()){
        if(!known.includes(buoy.id))continue;
        const [x,y]=buoy.point;
        markedLane([buoy.point,[x+(target[0]-x)*1.2,y+(target[1]-y)*1.2]],i?'#337984':'#916e36');
      }
      ctx.restore();
    }
    for (const fog of chart.region.fog) {
      if (progress.lights[fog.id]) continue;
      const shape = polygon(fog.polygon);
      ctx.fillStyle = '#d4b694';
      ctx.fill(shape);
      ctx.save();
      ctx.clip(shape);
      const [left, top, right, bottom] = chart.bounds;
      const spacing = 7 / scale;
      ctx.beginPath();
      for (let x = left - (bottom - top); x <= right; x += spacing) {
        ctx.moveTo(x, bottom);
        ctx.lineTo(x + bottom - top, top);
      }
      ctx.lineWidth = 1 / scale;
      ctx.strokeStyle = '#90684e';
      ctx.stroke();
      ctx.restore();
    }
  }
  ctx.restore();
}

export function drawShip(ctx: CanvasRenderingContext2D, point: Point, heading: number) {
  ctx.save();
  ctx.translate(...point);
  ctx.rotate(heading);
  ctx.beginPath();
  ctx.moveTo(12, 0);
  ctx.lineTo(-7, -6);
  ctx.lineTo(-4, 0);
  ctx.lineTo(-7, 6);
  ctx.closePath();
  ctx.strokeStyle = '#fff9e8';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.fillStyle = ink;
  ctx.fill();
  ctx.restore();
}

export function chartPlaceName(place: Place, region: Region, world: World) {
  const label = placeName(place, region, world.progress);
  if (place.kind !== 'pirate') return label;
  const status = !hostileShore(world, place) ? '中立岸' : place.darkOnly ? '临时敌岛' : '常驻敌岛';
  return label + '（' + status + '）';
}

export function placeGlyph(place: Place, world: World) {
  const { progress } = world;
  switch (place.kind) {
    case 'beacon': return progress.lights[place.id] ? '◆' : '◇';
    case 'port': return progress.ports.includes(place.id) ? '■' : '□';
    case 'island': return place.services?.includes('repair') ? '🔧' : '●';
    case 'exit': return '◎';
    case 'seamark': return place.id==='红桩潮门'||place.id==='白桩水道'?'Ⅱ':place.id==='月弧流'?'☾':place.id==='守望水船'?'⚓':'✧';
    case 'reef': return '∷';
    case 'raft': return '○';
    case 'pirate': return !hostileShore(world, place) ? '∙' : place.darkOnly ? '▽' : '△';
    case 'fort': return '△';
    default: return '∙';
  }
}
