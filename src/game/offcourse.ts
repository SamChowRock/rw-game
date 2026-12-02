import { channelPaths } from './exploration.ts';

export const courseRadius = 180;
export const courseSampleMs = 250;
export const courseGraceMs = 12000;
export const courseRepeatMs = 6000;

export function timeUntilCourseDamage(offCourseMs:number) {
  return offCourseMs < courseGraceMs ? courseGraceMs-offCourseMs :
    courseRepeatMs-(offCourseMs-courseGraceMs)%courseRepeatMs;
}

type Point = readonly number[];
type Segment = { rank:number; x:number; y:number; dx:number; dy:number; length2:number };
const cell = (v:number) => Math.floor(v/courseRadius);
const key = (x:number,y:number) => x+','+y;

function indexCourse(level:number) {
  const grid = new Map<string,Segment[]>();
  for (const {rank,points:line} of channelPaths(level)) {
    for (let i=1;i<line.length;i++) {
      const [x,y]=line[i-1], [bx,by]=line[i];
      const dx=bx-x, dy=by-y, segment={rank,x,y,dx,dy,length2:dx*dx+dy*dy};
      for(let col=cell(Math.min(x,bx));col<=cell(Math.max(x,bx));col++) {
        for(let row=cell(Math.min(y,by));row<=cell(Math.max(y,by));row++) {
          const id=key(col,row), existing=grid.get(id);
          if (existing) existing.push(segment);
          else grid.set(id,[segment]);
        }
      }
    }
  }
  return grid;
}

const cache = new Map<number,ReturnType<typeof indexCourse>>();
export function courseRank(level:number,[x,y]:Point) {
  let grid=cache.get(level);
  if (!grid) {
    if (cache.size>=6) cache.delete(cache.keys().next().value!);
    grid=indexCourse(level);
    cache.set(level,grid);
  }
  let rank:number|null=null, best=courseRadius**2;
  for(let col=cell(x)-1;col<=cell(x)+1;col++) {
    for(let row=cell(y)-1;row<=cell(y)+1;row++) {
      for (const s of grid.get(key(col,row)) ?? []) {
        const ax=x-s.x, ay=y-s.y;
        const t=s.length2 ? Math.max(0,Math.min(1,(ax*s.dx+ay*s.dy)/s.length2)) : 0;
        const gap=(ax-t*s.dx)**2+(ay-t*s.dy)**2;
        if (gap<best || rank===null && gap===best) {best=gap;rank=s.rank;}
      }
    }
  }
  return rank;
}
export function onCourse(level:number,point:Point) {
  return courseRank(level,point)!==null;
}
