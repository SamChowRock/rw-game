const pageSize=10;

export type GuideFilter='all'|'unseen'|'seen';
interface SpeciesText {name:string; detail:string; clueTitle:string; clue:string}
interface FirstSighting {region:string; order:number}
export interface GuideRecord<K extends string> {
  kind:K; title:string; detail:string; habitats:string[]; firstSeen:FirstSighting|undefined;
}

// The catalog sets each slot's position. A sighting reveals that same slot.
export function guideRecords<K extends string>(catalog:Record<K,SpeciesText>,bySea:Record<string,readonly K[]>,sightings:readonly {kind:K;region:string}[]):GuideRecord<K>[] {
  const known=new Map<K,FirstSighting>();
  sightings.forEach(({kind,region},order)=>{if(!known.has(kind))known.set(kind,{region,order});});
  const areas=Object.entries(bySea);
  return (Object.keys(catalog) as K[]).map(kind=>{
    const species=catalog[kind],firstSeen=known.get(kind);
    return {kind,firstSeen,habitats:areas.filter(([,pool])=>pool.includes(kind)).map(([sea])=>sea),
      title:firstSeen?species.name:species.clueTitle,detail:firstSeen?species.detail:species.clue};
  });
}

export function fieldGuidePage<K extends string>(records:readonly GuideRecord<K>[],area:string,filter:GuideFilter,requestedPage:number) {
  const local=area?records.filter(entry=>entry.habitats.includes(area)):records;
  const seen=local.filter(entry=>entry.firstSeen);
  let matches=local;
  if(filter==='unseen')matches=local.filter(entry=>!entry.firstSeen);
  if(filter==='seen')matches=seen.sort((a,b)=>b.firstSeen!.order-a.firstSeen!.order);
  const total=matches.length,pages=Math.ceil(total/pageSize);
  const page=pages?Math.max(1,Math.min(requestedPage,pages)):1;
  const start=(page-1)*pageSize;
  return {entries:matches.slice(start,start+pageSize),total,pages,page,known:seen.length,available:local.length};
}
