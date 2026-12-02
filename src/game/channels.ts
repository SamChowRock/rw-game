import { templateIndex } from './atlas.ts';
// 每组断面描述沿岸形状变化时的可航宽度。相邻断面之间预留分流、汇流段。
type Section = readonly [start:number, count:number];
const sections: Section[][] = [
  [[0,10],[.12,5],[.36,3],[.396,1],[.431,3],[.53,7],[.80,10],[.955,3]],
  [[0,5],[.12,3],[.29,1],[.33,3],[.45,5],[.70,7],[.90,3]],
  [[0,7],[.14,3],[.32,5],[.47,1],[.53,3],[.68,7],[.85,5]],
  [[0,5],[.16,7],[.34,3],[.50,1],[.55,3],[.69,7],[.85,5]],
  [[0,7],[.17,5],[.30,3],[.47,1],[.52,3],[.69,7],[.86,5]],
  [[0,5],[.13,3],[.30,7],[.46,3],[.67,1],[.73,5],[.88,3]],
  [[0,7],[.16,5],[.32,3],[.48,1],[.54,3],[.70,5],[.86,7]],
  [[0,10],[.17,7],[.33,5],[.46,3],[.65,1],[.71,5],[.85,7]],
  [[0,3],[.15,5],[.30,3],[.45,1],[.515,3],[.68,5],[.84,7]],
  [[0,10],[.17,7],[.31,5],[.47,3],[.68,1],[.73,5],[.84,10]]
];
export const strands = Array.from({length:10},(_,i)=>i);
const mergeDistance = .024;
const divisions: Record<number,number[]>={3:[3,7],5:[1,3,7,9],7:[1,3,4,6,7,9]};
function coordinate(strand:number, count:number) {
  if (count===1) return 0;
  if (count===10) return .90*(strand/9*2-1);
  const rank=divisions[count].filter(boundary=>strand>=boundary).length;
  return .90*(rank/(count-1)*2-1);
}
function breadth(count:number) {
  return count===1 ? 0 : 1;
}

export function channel(level:number, f:number) {
  const plan = sections[templateIndex(level)];
  const index = plan.findLastIndex(([start])=>start<=Math.max(0,f));
  const [start,count] = plan[index];
  const previous = plan[Math.max(0,index-1)][1];
  const t = Math.min(1,Math.max(0,(f-start)/mergeDistance));
  const blend = t*t*(3-2*t);
  const oldWidth = breadth(previous)*(1-blend), newWidth = breadth(count)*blend;
  const width = oldWidth+newWidth;
  const centers = strands.map(i=>width ? (coordinate(i,previous)*oldWidth+coordinate(i,count)*newWidth)/width : 0);
  const lanes = centers.filter((x,i)=>i===0 || Math.abs(x-centers[i-1])>1e-7);
  return {width, centers, lanes};
}
export function nearestLane(level:number, at:number, desired:number) {
  const {lanes} = channel(level,at);
  return lanes.reduce((best,x)=>Math.abs(x-desired)<Math.abs(best-desired)?x:best);
}
export function channelName(level:number, at:number, lane:number) {
  const layout = channel(level,at);
  if (layout.lanes.length===1) return '单航道';
  const center = nearestLane(level,at,lane);
  return '自上第 '+(layout.lanes.indexOf(center)+1)+' 道';
}
export function throatExit(level:number, from:number, to:number) {
  const plan=sections[templateIndex(level)];
  return plan.find(([start],i)=>i>0 && plan[i-1][1]===1 && start>=from && start<=to)?.[0] ?? Infinity;
}
export function aligned(level:number, at:number, actual:number, target:number) {
  const {lanes,width} = channel(level,at);
  if (lanes.length===1) return true;
  const lane=nearestLane(level,at,target);
  // 船宽在汇流处允许接触两条正在汇合的水道，开阔处仍需对准目标。
  return Math.abs(actual-lane)*width <= Math.min(.155,.46*2*width/(lanes.length-1)) + .012;
}
