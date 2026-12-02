import { templateIndex, portCount } from './atlas.ts';
import { nearestLane } from './channels.ts';
import { waters } from './waters.ts';

export type Lane = number;
export type Encounter = { at: number; lane: Lane; kind: 'raft' | 'reef' };
export const skillIds = ['breaker', 'sailfish', 'turtle', 'dolphin', 'ray', 'windlass','flyingfish','net'] as const;
export type Skill = typeof skillIds[number];
export const basicItems: readonly Skill[] = ['sailfish', 'turtle', 'breaker'];
export function itemGrade(item:Skill) { return basicItems.includes(item)?'低级':'进阶'; }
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
export const aids = {
  cruise: { name:'自动巡航', effect:'靠近航线时开启寻迹，转舵退出', cooldown:8000, seal:null },
  survey: { name:'登高瞭望', effect:'从桅顶瞭望，将船周围半径 '+surveyRadius+' 单位内的水域和地标绘入海图', cooldown:15000, seal:'dolphin' },
  bearing: { name:'航标测距', effect:'在五秒内提示已发现的下一座航标的方位和到达时间', cooldown:10000, seal:'sailfish' }
} as const;
export type Aid = keyof typeof aids;
export type Gear = Skill | Aid;
export type Slot = 0 | 1;
export type Loadout = [Gear | null, Gear | null];
export const slots = [0,1] as const;
export const gear = {...fish,...aids};
export function isAid(id: Gear): id is Aid { return Object.hasOwn(aids,id); }
export function isConsumable(id:string):id is Skill { return Object.hasOwn(fish,id); }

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
