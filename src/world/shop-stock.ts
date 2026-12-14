import type { WorldItem } from '../game/campaign.ts';
import { prices } from '../game/islands.ts';
import { regions } from './atlas.ts';
import { blueprintIds, blueprints, type Blueprint } from './ship-upgrades.ts';
import type { Place, World } from './types.ts';

export const gearPrices: Record<WorldItem, number> = {
  ...prices, dolphin:5, ray:5, windlass:5, net:5, flyingfish:6, waterBag:4,
};

const counters = {
  postal: {name:'邮船用品铺', goods:['sailfish','dolphin'], note:'为出航的邮船备快帆和救援哨。'},
  pilot: {name:'引航图铺', goods:['sailfish','ray'], note:'出售海图、快帆和灯手用的蓄能灯。'},
  rigging: {name:'帆索行', goods:['sailfish','windlass','waterBag'], note:'经营快帆、逆风锚和集雨水囊。'},
  rescue: {name:'救援船具铺', goods:['turtle','dolphin'], note:'专供救援哨和船底护板。'},
  yard: {name:'船匠铺', goods:['turtle','breaker'], note:'船匠备有触礁用的护板和破礁锤。'},
  patrol: {name:'护航船具行', goods:['net','flyingfish'], note:'供应应对黑帆的缠网浮标和飞鱼舱。'},
  market: {name:'帆具集市', goods:['sailfish','turtle','breaker'], note:'摊主也按每件 1 金币收购本店经营的闲置船具。'},
} as const satisfies Record<string, {name:string; goods:readonly WorldItem[]; note:string}>;
type Counter = keyof typeof counters;

// The order follows the named quays of each sea in the atlas.
const portCounters: Record<string, readonly Counter[]> = {
  西湾:['postal','pilot'], 内湾诸港:['pilot','rigging','rescue'], 北岸峡湾:['yard','rigging','pilot'],
  东部外海:['patrol','pilot','rigging'], 南部群岛:['rescue','rigging','yard'],
};
const outerCounters: Record<string, Counter> = {
  雪松埠:'yard',霜桥港:'rigging',冰缝港:'rescue',瓷湾港:'postal',燕尾渡:'pilot',
  避雷港:'rescue',锁链港:'patrol',珊瑚港:'pilot',浪齿埠:'yard',风眼港:'rigging',
};

function islandCounter(place: Place): Counter {
  if (place.services?.includes('trade')) return 'market';
  if (place.services?.includes('signal')) return 'pilot';
  if (place.id === '缆绳岛' || place.id === '弦沙岛') return 'rigging';
  return 'yard';
}

interface ShopStock {
  place: Place;
  region: string;
  name: string;
  specialty: string;
  goods: readonly WorldItem[];
  pages: Blueprint[];
  buysGear: boolean;
}

const stockByBerth = new Map<string, ShopStock>();
for (const region of Object.values(regions)) {
  const ports = region.places.filter(p => p.kind === 'port');
  const islands = region.places.filter(p => p.kind === 'island');
  const localPages = blueprintIds.filter(id => blueprints[id].pages.some(p => p.sea === region.id));
  const islandPages = localPages.filter(id => ['gear','speed'].includes(blueprints[id].track));
  for (const place of [...ports, ...islands]) {
    const isIsland = place.kind === 'island';
    const counter = isIsland ? islandCounter(place) : outerCounters[place.id] ?? portCounters[region.group][ports.indexOf(place)];
    const { name, goods, note } = counters[counter];
    const referToIsland = !isIsland && islands.length > 0 && islandPages.length > 0;
    const referral = referToIsland ? islandPages.map(id => blueprints[id].name).join('、') +
      '的本地图页在' + islands.map(p => p.name).join('、') + '出售。' : '';
    stockByBerth.set(place.id, {
      place, region:region.id, name:place.name + ' · ' + name, specialty:note + referral, goods,
      pages:referToIsland ? localPages.filter(id => !islandPages.includes(id)) : localPages,
      buysGear:counter === 'market',
    });
  }
}

export function stockAtBerth({ship}: World) {
  const stock = ship.berth && stockByBerth.get(ship.berth);
  if (!stock || stock.region !== ship.region) return null;
  const requiredPhase = stock.place.kind === 'port' ? 'port' : 'ashore';
  return ship.phase === requiredPhase ? stock : null;
}

export function pageShops(sea: string, id: Blueprint): string[] {
  return [...stockByBerth.values()]
    .filter(stock => stock.region === sea && stock.pages.includes(id))
    .map(stock => stock.place.name);
}
