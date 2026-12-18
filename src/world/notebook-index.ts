import { regions } from './atlas.ts';

const pageSize=10;

interface SpeciesText {name:string; detail:string}
export interface GuideRecord<K extends string> {
  kind:K; title:string; detail:string; seenIn:string[]; firstSeen:string;
}

// Build the index from sightings only, so even pagination discloses no unseen animals.
export function guideRecords<K extends string>(catalog:Record<K,SpeciesText>,bySea:Record<string,readonly K[]>,sightings:readonly {kind:K;region:string;otherSeas?:string[]}[]):GuideRecord<K>[] {
  const known=new Map<K,{firstSeen:string;seas:Set<string>}>();
  for(const {kind,region,otherSeas} of sightings){
    const record=known.get(kind)??{firstSeen:region,seas:new Set<string>()};
    record.seas.add(regions[region].group);
    for(const sea of otherSeas??[])record.seas.add(sea);
    known.set(kind,record);
  }
  // Use the tab order for display, never the species' possible range.
  const areas=Object.keys(bySea);
  return [...known].reverse().map(([kind,{firstSeen,seas}])=>{
    const {name,detail}=catalog[kind];
    return {kind,firstSeen,seenIn:areas.filter(sea=>seas.has(sea)),title:name,detail};
  });
}

export function recordsInSea<K extends string>(records:readonly GuideRecord<K>[],area:string) {
  return area?records.filter(entry=>entry.seenIn.includes(area)):records;
}

export function fieldGuidePage<K extends string>(records:readonly GuideRecord<K>[],area:string,requestedPage:number) {
  const local=recordsInSea(records,area);
  const total=local.length,pages=Math.ceil(total/pageSize);
  const page=pages?Math.max(1,Math.min(requestedPage,pages)):1;
  const start=(page-1)*pageSize;
  return {entries:local.slice(start,start+pageSize),total,pages,page};
}
