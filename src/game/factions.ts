import { enemySite } from './enemies.ts';
import { forks } from './forks.ts';
import { tracks } from './exploration.ts';
import { shipTier } from './fishing.ts';
import type { Point } from './waters.ts';

export type Allegiance='ally'|'enemy'|'neutral';
export type Outpost={shore:string;side:'ally'|'enemy';at:number;lane:number;point:Point};
const cache=new Map<number,Outpost[]>();
export function outposts(map:number):Outpost[] {
  if(cache.has(map))return cache.get(map)!;
  const track=tracks[map-1],enemy=enemySite(map),list:Outpost[]=[];
  if(enemy?.shoreId)list.push({shore:enemy.shoreId,side:'enemy',at:enemy.at,lane:enemy.lane,point:enemy.home});
  for(const [i,fork] of forks(map).entries()) {
    if(i%3!==map%3 || 'bar-'+fork.seed===enemy?.shoreId)continue;
    const at=(fork.start+fork.end)/2, lane=fork.cut+.0001;
    const a=track.lanePosition(at,fork.cut,0,-1),b=track.lanePosition(at,fork.cut,0,1);
    if(b[1]-a[1]<20 || track.shoreAt(at,lane,45)!=='bar-'+fork.seed)continue;
    list.push({shore:'bar-'+fork.seed,side:'ally',at,lane,point:b});
  }
  cache.set(map,list);return list;
}
export function allegiance(map:number,shore:string,level:number,hits:number):Allegiance {
  const side=outposts(map).find(post=>post.shore===shore)?.side ?? 'neutral';
  if(side==='enemy' && enemySite(map)?.kind==='pirate' && hits>=shipTier(level))return 'neutral';
  return side;
}

export const islandServices = {trade:'集市交易', outfit:'船上装配', signal:'灯塔传讯'} as const;
export type IslandService = keyof typeof islandServices;
const ports: {name:string; services:readonly IslandService[]}[] = [
  {name:'青帆集', services:['trade','outfit']},
  {name:'杉木坞', services:['outfit']},
  {name:'白鹭灯屿', services:['signal','outfit']},
  {name:'双桅埠', services:['trade','outfit']},
];
const addresses = ['market','yard','tower'] as const;
export type Addressee = typeof addresses[number];
const signals = ['短长短','长短长','短短长','长短短','短长长','长长短'];

export function friendlyIsland(map:number, shore:string|null) {
  if (!shore) return null;
  const index = outposts(map).filter(post => post.side==='ally').findIndex(post => post.shore===shore);
  if (index < 0) return null;
  const variant = map - 1 + index;
  return {...ports[variant % ports.length], shore, address:addresses[variant % addresses.length],
    signal:signals[(map + index * 3) % signals.length]};
}
export type FriendlyIsland = NonNullable<ReturnType<typeof friendlyIsland>>;
