import { channel, strands } from './channels.ts';
import { survey, waters } from './waters.ts';

export const segmentCount = 720;
export const blankChart = () => Array<number>(segmentCount).fill(0);
export const tracks:Array<ReturnType<typeof survey>>=new Array(waters.length);
waters.forEach((water,i)=>Object.defineProperty(tracks,i,{configurable:true,get(){
  const track=survey(water.waypoints,i+1);
  Object.defineProperty(tracks,i,{value:track});
  return track;
}}));
const segment = (f: number) => Math.max(0, Math.min(segmentCount-1, Math.floor(f*segmentCount)));
export function charted(chart: number[], f: number, lane: number, level=1) {
  const bin=segment(f);
  const {centers}=geometry(level).sections[bin];
  let rank=0;
  for (const i of strands) if (Math.abs(centers[i]-lane)<Math.abs(centers[rank]-lane)) rank=i;
  return Boolean(chart[bin] & (1<<rank));
}
export const sightRadius=155;
type SurveyPoint={x:number;y:number;bin:number;bit:number};
const cell=(n:number)=>Math.floor(n/sightRadius);
const cellKey=(x:number,y:number)=>x+','+y;

function buildGeometry(level:number) {
  const track=tracks[level-1], cells=new Map<string,SurveyPoint[]>();
  const sections=Array.from({length:segmentCount},(_,bin)=>channel(level,(bin+.5)/segmentCount));
  for(let bin=0;bin<segmentCount;bin++) for(const rank of strands) {
    const [x,y]=track.lanePosition((bin+.5)/segmentCount,sections[bin].centers[rank]);
    const key=cellKey(cell(x),cell(y)), points=cells.get(key) ?? [];
    points.push({x,y,bin,bit:1<<rank}); cells.set(key,points);
  }
  const edges=Array.from({length:segmentCount+1},(_,i)=>{
    const f=i/segmentCount;
    return channel(level,f).centers.map(lane=>track.lanePosition(f,lane));
  });
  return {cells,sections,edges};
}
const cache=new Map<number,ReturnType<typeof buildGeometry>>();
function geometry(level:number) {
  if (!cache.has(level)) {
    if (cache.size>=6) cache.delete(cache.keys().next().value!);
    cache.set(level,buildGeometry(level));
  }
  return cache.get(level)!;
}

export function observeCourse(level: number, chart: number[], from: number, to: number, laneAt: (fraction:number)=>number, radius = sightRadius, startLane = laneAt(from)) {
  let result = chart;
  const track = tracks[level-1], cells = geometry(level).cells;
  const shipAt = (f:number) => track.lanePosition(f,laneAt(f));
  let [ax,ay] = track.lanePosition(from,startLane);
  // 在长帧内沿实际曲线分段扫过视野，避免只记录跳帧后的终点。
  const steps = Math.max(1,Math.ceil(Math.abs(to-from)*segmentCount*2));
  for (let i=1; i<=steps; i++) {
    const f = from+(to-from)*i/steps;
    const [bx,by] = shipAt(f);
    const dx = bx-ax, dy = by-ay, length2 = dx*dx+dy*dy;
    for (let x=cell(Math.min(ax,bx)-radius); x<=cell(Math.max(ax,bx)+radius); x++) {
      for (let y=cell(Math.min(ay,by)-radius); y<=cell(Math.max(ay,by)+radius); y++) {
        for (const p of cells.get(cellKey(x,y)) ?? []) {
          if (result[p.bin] & p.bit) continue;
          const t = length2 ? Math.max(0,Math.min(1,((p.x-ax)*dx+(p.y-ay)*dy)/length2)) : 0;
          if ((p.x-ax-t*dx)**2 + (p.y-ay-t*dy)**2 > radius**2) continue;
          if (result === chart) result = chart.slice();
          result[p.bin] |= p.bit;
        }
      }
    }
    ax=bx; ay=by;
  }
  return result;
}

// 同一路段合流后的轨迹只绘制一次。实线和虚线采用同一组曲线端点。
export function channelPaths(level:number, chart?:number[]) {
  const {edges,sections:layout}=geometry(level);
  const lines=[];
  for (const rank of strands) {
    let points=[];
    for (let i=0;i<segmentCount;i++) {
      const centers=layout[i].centers;
      const distinct=rank===0 || centers[rank]-centers[rank-1]>1e-7;
      if (distinct && (!chart || (chart[i] & (1<<rank)))) {
        if (!points.length) points.push(edges[i][rank]);
        points.push(edges[i+1][rank]);
      } else if (points.length) { lines.push({rank,points}); points=[]; }
    }
    if (points.length) lines.push({rank,points});
  }
  return lines;
}
export function channelLines(level:number, chart?:number[]) {
  return channelPaths(level,chart).map(path=>path.points);
}
export const visitedLines=channelLines;
