export const reachCount=12;
export const portCount=10;
export function templateIndex(map:number) {
  const reach=Math.floor((map-1)/portCount), port=(map-1)%portCount;
  return reach===0 ? port : 1+(port+reach*5+Math.floor(reach/3))%9;
}
export function mapId(s:{level:number;reach:number}) {
  return s.level+s.reach*portCount;
}

// The authored coordinates are in the old chart's units. Expand the actual water
// and distances while keeping the hull, visibility and combat in world units.
export const mapExpansion=10;
export const voyageTimeScale=6;
