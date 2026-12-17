// World coordinates grow east and south. Timers use milliseconds of game time.
import type { Aid, Gear, Skill, WorldInventory, WorldItem } from '../game/campaign.ts';
import type { Difficulty } from '../game/game.ts';
import type { Contact } from '../game/enemies.ts';
import type { Shot } from '../game/fishing.ts';
import type { PassageState, Sighting } from './passage-events.ts';
import type { FirstPost } from './post.ts';
import type { WaveReceipt, WaveTrial } from './wave-trial.ts';
import type { VoyageCosts } from './loss-review.ts';
import type { OutfitPresets } from './outfit-presets.ts';
import type { MonsterNote, SeaMonsterState } from './sea-monster.ts';
import type { Blueprint } from './ship-upgrades.ts';
import type { ShippingState } from './shipping.ts';
import type { SeaRequests } from './sea-requests.ts';

export type Point = [number, number];
export type Kind = 'port'|'island'|'beacon'|'exit'|'seamark'|'raft'|'reef'|'pirate'|'fort'|'shore';
export type Service = 'trade'|'outfit'|'signal'|'repair';
export interface Place {
  id:string; name:string; kind:Kind; point:Point;
  reef?:{lamp:string; polygon:Point[]};
  landmark?:string;
  services?:Service[]; tier?:number; darkOnly?:boolean; address?:'market'|'yard'|'tower'; signal?:string;
}
export interface Exit { id:string; to:string; point:Point; normal:Point; halfWidth:number }
export interface TideGate {
  mark:Place; mouth:Exit; lane:Point[]; posts:'red'|'white';
}
export interface Region {
  id:string; group:string; width:number; height:number; overview:Point;
  places:Place[]; exits:Exit[]; routes:Point[][];
  tideGate?:TideGate;
  starFix?:{buoys:[Place,Place]; boat:Place};
  moonStream?:{lane:Point[]; bend:Place};
  fog:{id:string; polygon:Point[]}[];
  land:{id:string; polygon:Point[]}[];
}
export interface Survey {cells:Record<string,1>; places:string[]}
export interface Marker {id:string; region:string; point:Point; label:string}
export type Rating = 'lit'|'perfect';
export type QuestStatus = 'active'|'ready'|'claimed';
export interface QuestDefinition {
  id:string; title:string; goal:string;
  reward:{coins:number;item?:Skill;aid?:Aid|Aid[]};
}
export interface ShopBook {
  chartBought:number; chartSpent:number;
  grappleBought?:true;
  pages:{id:Blueprint;sea:string}[];
}
export interface Playtime {
  totalMs:number;
  chapters:number[];
  victoryMs?:number;
  partial?:true;
}
export type Trial='anchor'|'sounding'|'storm';
export interface Progress {
  waveRecords?:Partial<Record<string,number>>;
  sunMs?:number;
  lampOff?:true;
  inletRescues?:string[];
  monsterNotes?:MonsterNote[];
  outfitPresets?:OutfitPresets;
  playtime?:Playtime;
  trials?:Trial[];
  trade?:ShippingState;
  requestDelay?:number;
  tutorial:boolean; visited:string[]; ports:string[]; crossings:string[]; rescued:string[];
  // true is the original welcome dialogue. Save the next panel only after its predecessor closes.
  pilotIntroPending?:true|'station'|'atlas'|'outfit';
  pilotLessons?:Partial<Record<string,true>>;
  pilotNewSkill?:Aid;
  firstSailLesson?:'helm'|'rescue';
  chartReminderSeen?:true;
  postReminderSeen?:true;
  sightings:Sighting[];
  lights:Record<string,Rating>; won:boolean; charts:Record<string,Survey>;
  // Crossing a mouth reveals the sea before the ship clears its first wave band.
  unfinishedSeas?:string[];
  harborReefCleared?:true;
  originalWorldVictory?:'earned'|'claimed';
  markers:Marker[]; destination:string|null;
  seals:Record<string,Skill[]>; best:Record<string,number>;
  quests:Partial<Record<string,QuestStatus>>;
  firstPost?:FirstPost;
  dispatch?:string;
  blueprints:Blueprint[];
  shop:ShopBook;
  aids:Gear[]; practice:{calm:number;swift:number};
}
export interface Settlement { waveReceipt?:WaveReceipt; port:string; health:number; hullLimit?:number; supplies:number; score:number; delivered:number; lights:number; mailPort?:string; fresh:Skill[]; freshAids?:Gear[]; pendingItems?:Skill[] }
export interface PirateContact extends Contact {
  phase:'chase'|'return'; homeId:string; patrolIndex:number; snaredUntil:number;
  nextFireAt?:number; lastRamAt?:number;
}
export interface Voyage {
  log?:{distance:number;coins:number;known:number;rescued:number;from:string;trials:Trial[];
    partial?:{ms:number;lights:number};costs?:VoyageCosts};
  detour?:string;
  requests?:SeaRequests;
  ms:number; score:number; delivered:number; lights:number; groundings:number;
  trim?:{side:-1|0|1;heldMs:number};
  // Ground velocity persists through helm changes, weather fronts and pauses.
  velocity?:Point;
  towedSurvivor?:string;
  patchedHull?:boolean;
  turnabout?:{at:number; heading:number; speed:number; returning?:boolean};
  returnTurn?:{until:number;ready:boolean};
  ballastGuard?:{region:string; mouth:string; until:number};
  calmUntil?:number;
  seaBrakeUntil?:number;
  reefImpact?:{at:number; damage:number; lit:boolean};
  grappleMarker?:{region:string; origin:Point; target:Point; until:number};
  sounding?:{region:string; origin:Point; heading:number; reefIds:string[]; until:number};
  pendingMouth?:string;
  headSea?:string;
  stormPassages?:number;
  keeper?:{stage:'aboard'|'atLamp'; since:number};
  mailPort?:string;
  resupplySlots?:Partial<Record<number,{id:WorldItem;quantity:number}>>;
  passage?:PassageState; seaMonster?:SeaMonsterState; starWaterTaken?:boolean;
  doubleDelivery:boolean; paidRepair:boolean; approached:string[]; crossedLit:string[]; deliveredAt:string[];
  cleared:string[]; struck:string|null;
  islandWork:Record<string,{mail:boolean;signals:number}>;
  pirateShells?:{origin:Point;target:Point;at:number}[];
  enemies:Record<string,{confronted:boolean;hits:number[];maxHp?:number;volley?:{round:number}}>; escaped:boolean; evadedShell:boolean;
}
export type Phase='setup'|'port'|'sailing'|'moored'|'ashore'|'paused'|'away'|'lost';
export interface Ship {
  waveTrial?:WaveTrial;
  inlet?:{id:string;trail?:number;aboard?:true};
  patchLimit?:number;
  region:string; point:Point; heading:number; yaw:number; speed:number; helm:number|null;
  phase:Phase; resume:'sailing'|'moored'; lastPort:string; berth:string|null; latch:string|null;
  hp:number; tier:0|1|2; supplies:number; used:number; coins:number; aboard:number;
  inventory:WorldInventory; fragments:Partial<Record<Blueprint,string[]>>; loadout:(Gear|null)[]; credited:string[]; voyage:Voyage;
  // Unopened copies packed behind the current item in each equipment slot.
  slotReserves:number[];
  difficulty:Difficulty; seed:number; berthMs:number;
  fog:string|null; contact:Contact|null; pirates:PirateContact[]; enemyId:string|null; shots:Shot[]; net:{point:Point;at:number}|null;
  rounds:number[]; readyAt:Partial<Record<Gear,number>>;
  boostUntil:number; anchorUntil:number; bearingUntil:number; bearingId:string|null; bearingReading?:string|null;
  shield:boolean; escort:boolean; charge:boolean;
  cruise:{region:string;point:Point}[]|null; settlement:Settlement|null; message:string;
}
export interface World {version:1; id:string; progress:Progress; ship:Ship}
