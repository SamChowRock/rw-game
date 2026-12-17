import { templateIndex, portCount } from './atlas.ts';
import { nearestLane } from './channels.ts';
import { waters } from './waters.ts';

export type Lane = number;
export type Encounter = { at: number; lane: Lane; kind: 'raft' | 'reef' };
export const skillIds = ['breaker', 'sailfish', 'turtle', 'dolphin', 'ray', 'windlass','flyingfish','net'] as const;
export type Skill = typeof skillIds[number];
// Port seals and legacy stages retain the original eight rewards.
export const worldItemIds=[...skillIds,'waterBag'] as const;
export type WorldItem=typeof worldItemIds[number];
export type WorldInventory=Record<WorldItem,number>;
export const basicItems: readonly WorldItem[] = ['sailfish', 'turtle', 'breaker'];
export function itemGrade(item:WorldItem) { return basicItems.includes(item)?'低级':'进阶'; }
export type Inventory = Record<Skill, number>;
export function emptyInventory(): Inventory {
  return {breaker:0, sailfish:0, turtle:0, dolphin:0, ray:0, windlass:0,flyingfish:0,net:0};
}
export const fish = {
  flyingfish:{name:'直航飞鱼舱',achievement:'脱离黑帆',hint:'让追船空手回到泊地。',condition:'成功拉开距离，让海盗无功返航',effect:'三轮鱼群，每轮三尾沿航向直射，每次命中削减一点耐久，装填八秒',cooldown:8000},
  net:{name:'缠网浮标',achievement:'浪间避炮',hint:'观察敌岛炮台留下的红圈。',condition:'逃出炮台锁定的落点',effect:'在船位投下一枚七秒浮标，追船触网后按等级受困',cooldown:0},
  breaker: { name: '锤鲨破礁锤', achievement: '同舟共济', hint: '港务员记得那些结伴上岸的人。', condition: '单次点灯交接两人', effect: '清除前方一处暗礁', cooldown: 10000 },
  sailfish: { name: '旗鱼快帆', achievement: '五星连珠', hint: '守灯人听得出五次钟声的细微偏差。', condition: '五座航标全部正中标心', effect: '双倍航速推进一段航程', cooldown: 8000 },
  turtle: { name: '龟甲护板', achievement: '补过的船板', hint: '船匠最佩服带伤归来、一路灯火未熄的船。', condition: '曾触礁，五座航标全亮且至少三座正中标心', effect: '抵挡下一次触礁', cooldown: 12000 },
  dolphin: { name: '海豚救援哨', achievement: '空海归航', hint: '看看救援名单上是否还有人在等。', condition: '交接全部遇险者且全程未触礁', effect: '接应经过的下一只救生圈，覆盖全部航道', cooldown: 14000 },
  windlass: { name:'逆风锚', achievement:'四金一青', hint:'灯塔簿里，四点金光簇拥着一盏青灯。', condition:'全程未触礁，四座航标正中、一座普通点亮', effect:'抵消风力推进 1.5 秒，期间仍可转舵和抢位', cooldown:0 },
  ray: { name: '电鳐蓄能灯', achievement: '雾中余辉', hint: '一盏暗下去，余下的灯还能分毫不差吗？', condition: '恰好漏掉一座航标，其余四座全部正中标心', effect: '下次成功点灯额外获得 150 分', cooldown: 10000 }
} as const;

export const surveyRadius = 620;
export const worldGearTuning={
  signalWindowBonus:400,
  windlassDuration:6000,
  waterBag:{clear:3,overcast:5,storm:8},
  grappleRange:155,
  patchLimit:4,
  towPenalty:10,
} as const;
const water=worldGearTuning.waterBag;
export const worldItems={
  ...fish,
  waterBag:{name:'集雨水囊',cooldown:20000,
    effect:'囊里预存了淡水，遇雨还能多接一些。晴天补给 +'+water.clear+'，阴天 +'+water.overcast+'，暴雨 +'+water.storm+'。补给满时不消耗。'},
} as const;
export const legacyAids = {
  cruise: { name:'自动巡航', effect:'靠近航线时开启寻迹，转舵退出', cooldown:8000, seal:null,
    unlock:'开局即已学会。' },
  survey: { name:'登高瞭望', effect:'从桅顶瞭望，将船周围半径 '+surveyRadius+' 单位内的水域和地标绘入海图', cooldown:15000, seal:'dolphin',
    unlock:'交付第二章「两路通邮」，或在同一航次交接至少 2 人、零触礁抵港，取得「空海归航」印记。' },
  bearing: { name:'航标测距', effect:'在五秒内提示已发现的下一座航标的方位和到达时间', cooldown:10000, seal:'sailfish',
    unlock:'交付第三章「第一条外海邮路」，或在同一航次驶近 5 座不同的已亮海峡航标并抵港，取得「五星连珠」印记。' },
} as const;
export const legacyGear = {...fish,...legacyAids};
export type LegacyGear = keyof typeof legacyGear;

// Insertion order is the permanent shelf order in the backpack.
export const aids = {
  ...legacyAids,
  aboutFace: { name:'收帆掉头', cooldown:18000, duration:1000, returnWindow:8000, seal:null,
    unlock:'在任一正式港交付第一章「湾口试航」。',
    effect:'按 R，1 秒调头 180°，推进速度减半并退出巡航。装配后，掉头完成起 8 秒内接人、打捞或回旗，可在剩余时间再按 R 或槽键折返一次，原冷却不变。' },
  seaBrake: { name:'定点抛锚', cooldown:25000, duration:5000, seal:null,
    unlock:'在任一正式港交付第一章「湾口试航」。',
    effect:'立即停船，打断巡航和掉头。最多停留 5 秒，风和海流推不动船，不能掌舵，补给照常消耗。再按一次可提前收锚，从静止起步。' },
  grapple: { name:'抛钩打捞', cooldown:20000, seal:null,
    unlock:'在潮门湾的青帆集，到帆具集市花 12 金币学习。',
    effect:'钩起视野内沿水面可直达的最近一件邮袋、补给桶或货匣，最远 '+worldGearTuning.grappleRange+' 单位。夜航可用船灯照向目标。' },
  patchHull: { name:'海上补漏', cooldown:0, seal:null,
    unlock:'在北汊水道的杉木坞交付友岛任务「船匠留的干衣」。',
    effect:'按 B 选择最多修 1 至 '+worldGearTuning.patchLimit+' 点。每修 1 点船体消耗 1 点补给，至少留 1 点。每航次限用一次，回正式港整备后恢复。' },
  rescueBoat: { name:'放艇救人', cooldown:0, seal:null,
    unlock:'在暮色浅滩的双桅埠交付友岛任务「两碗热鱼汤」。',
    effect:'救援舱满时，用小艇接起 45 单位内最近的 1 名遇险者。岛后搜救需留空舱。拖艇乘客也耗补给，拖带时推进上限降低 '+worldGearTuning.towPenalty+'%。交接后收艇，可再次使用。' },
  soundReefs: { name:'投锤探礁', cooldown:24000, duration:8000, seal:null,
    unlock:'在任一正式港交付第十章「青瓷测深」。',
    effect:'随船连续探测 8 秒，覆盖船头前方 120 单位、张角 90° 的扇区。橙色实线标出当前探到的礁缘，虚线保留先前探到的位置。可接着用破礁锤清掉一片。' },
  ballast: { name:'压舱过浪', cooldown:40000, duration:6000, seal:null,
    unlock:'在燕尾渡交付第十九章「雷区报汛」。',
    effect:'峡口出现暴雨警报时发动。6 秒内穿过警示航口，若遇巨浪，本次浪击伤害减半，6 点减至 3 点，12 点减至 6 点。' },
  calmSeas: { name:'风平浪静', cooldown:60000, duration:15000, seal:null,
    unlock:'在避雷港交付第二十章「长雷换防」。',
    effect:'15 秒内，本船按所在风区的晴天风速（2–10）计算顺风助推、逆风阻力、横风偏移和松舵漂移。手动掌舵与自动巡航均生效。' },
} as const;
export type Aid = keyof typeof aids;
export const aidIds:readonly Aid[] = Object.keys(aids) as Aid[];
export type Gear = WorldItem | Aid;
export type Slot = 0 | 1;
export type Loadout = [LegacyGear | null, LegacyGear | null];
export const slots = [0,1] as const;
export const gear = {...worldItems,...aids};
export function isAid(id: Gear): id is Aid { return Object.hasOwn(aids,id); }
export function isConsumable(id:string):id is WorldItem { return Object.hasOwn(worldItems,id); }

// 航程百分比。救生圈与侧礁的负号表示左舷，正号表示右舷。
function stage(name: string, goal: number, lights: readonly [Lane, Lane, Lane, Lane, Lane], rafts: number[], sideReefs: number[], centerReefs: number[]) {
  const route: Encounter[] = [];
  for (const [kind, positions] of [['raft',rafts],['reef',sideReefs]] as const) {
    for (const [index, n] of positions.entries()) {
      const inner = index % 4 === 1 || index % 4 === 2;
      const lane = n < 0 ? (inner ? -.5 : -1) : (inner ? .5 : 1);
      route.push({at:Math.abs(n)/100, lane, kind});
    }
  }
  for (const n of centerReefs) route.push({at:n/100,lane:0,kind:'reef'});
  return {name, goal, lights, route:route.sort((a,b)=>a.at-b.at)};
}

const stagePlans = [
  stage('西湾首航',3,[0,.5,-.5,1,-1],[-7.5,25.5,-39,56,-61,76],[-44.5,80.5],[21.5,64,94.5]),
  stage('顺风海峡',3,[.5,-1,0,-.5,1],[8,-25,41,-59,77],[35,-54,92],[20,68]),
  stage('双礁湾',3,[-.5,.5,-1,1,0],[-8,24,-40,60,-79],[-12,28,-45,95],[20,64]),
  stage('北汊水道',4,[1,-.5,.5,0,-1],[8,-23,40,-57,62,-78],[19,-28,45,-65],[35,92]),
  stage('白浪岬',4,[-.5,1,0,-1,.5],[-7,23,37,-56,62,78],[-27,42,-53,84],[19,66]),
  stage('浮标群岛',4,[.5,-.5,1,0,-1],[7,-22,39,55,-61,-77],[11,-26,58,-82],[19,44,94]),
  stage('逆流弯',4,[-1,.5,0,1,-.5],[-8,-24,39,-56,62,78],[19,-29,44,-59,92],[35,65]),
  stage('暮色浅滩',5,[1,0,-.5,.5,-1],[8,23,-38,56,-62,78],[12,28,-43,65,83],[19,54,95]),
  stage('长礁走廊',5,[-.5,.5,-1,0,1],[-7,23,-39,55,-61,-77],[-12,27,-44,58,-83],[18,36,65]),
  stage('东港接力',6,[.5,-1,-.5,1,0],[7,-23,39,-55,61,-77],[11,-28,44,-58,-82],[19,35,65,94]),
];

export const reaches=waters.map((water,i)=>{
  const plan=stagePlans[templateIndex(i+1)];
  const mirror=i>=portCount && (i+Math.floor(i/portCount))%2 ? -1 : 1;
  return {...plan,lights:plan.lights.map((lane,j)=>nearestLane(i+1,water.gates[j],mirror*lane)),
    route:plan.route.map((event,j)=>({...event,lane:nearestLane(i+1,event.at,mirror*(
      event.lane===0 ? 0 : event.lane+(templateIndex(i+1)>=7 ? .18*Math.sin(j*2+i) : 0)))}))};
});
export const stages=reaches.slice(0,portCount);
