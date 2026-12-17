const pageSize=10;

interface SpeciesText {name:string; detail:string}
export interface GuideRecord<K extends string> {
  kind:K; title:string; detail:string; habitats:string[]; firstSeen:string;
}

// Build the index from sightings only, so even pagination discloses no unseen animals.
export function guideRecords<K extends string>(catalog:Record<K,SpeciesText>,bySea:Record<string,readonly K[]>,sightings:readonly {kind:K;region:string}[]):GuideRecord<K>[] {
  const known=new Map<K,string>();
  for(const {kind,region} of sightings)if(!known.has(kind))known.set(kind,region);
  const areas=Object.entries(bySea);
  return [...known].reverse().map(([kind,firstSeen])=>{
    const {name,detail}=catalog[kind];
    const habitats=areas.filter(([,pool])=>pool.includes(kind)).map(([sea])=>sea);
    return {kind,firstSeen,habitats,title:name,detail};
  });
}

export function fieldGuidePage<K extends string>(records:readonly GuideRecord<K>[],area:string,requestedPage:number) {
  const local=area?records.filter(entry=>entry.habitats.includes(area)):records;
  const total=local.length,pages=Math.ceil(total/pageSize);
  const page=pages?Math.max(1,Math.min(requestedPage,pages)):1;
  const start=(page-1)*pageSize;
  return {entries:local.slice(start,start+pageSize),total,pages,page};
}
