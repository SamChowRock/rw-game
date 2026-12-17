import type { World } from './types.ts';

const tips={
  炮击:'等红圈锁定后横切避开落点。龟甲护板能挡一次炮击。',
  撞船:'远离黑帆泊地，趁海盗还没追上用快帆拉开距离。',
  触岸:'中立岸靠泊会损失 2 点船体。船体见底时改往友岛或正式港。',
  暗礁:'点亮附近的灯塔，沿露出的水道绕开礁带。',
  浓雾:'先点亮这片水面的灯塔，再穿过浓雾区。',
  巨浪:'等暴雨过去再过峡。常年暴雨的海区可在过峡前使用压舱过浪。',
  无证入境:'等主线开放相应的通行许可再过峡，免去 12 点入境伤害。',
  挂网:'看清橙色虚线，从两端的大浮标外绕行。自动巡航时也要手动避网。',
  漂木:'绕开橙圈。遇到两簇横漂的断木，减速等它们漂过。',
  海怪:'发现追来的水迹，立即转向主航道，或顺风加速甩开海怪。',
};
export type DamageCause=keyof typeof tips;
export interface VoyageCosts {
  time:number;off:number;waves:number;net:number;patch:number;
  damage:Partial<Record<DamageCause,number>>;
  fatal?:DamageCause|'敌岛';
  partial?:true;
}
export const newCosts=():VoyageCosts=>({time:0,off:0,waves:0,net:0,patch:0,damage:{}});
const costs={time:'航时',off:'偏航',waves:'逆浪',net:'挂网',patch:'补漏'} as const;
const fields=Object.keys(costs) as (keyof typeof costs)[];
export function restoreCosts(raw?:VoyageCosts):VoyageCosts{
  const result=newCosts();
  if(!raw||!raw.damage||typeof raw.damage!=='object'||Array.isArray(raw.damage)||
    fields.some(k=>!Number.isFinite(raw[k])||raw[k]<0||raw[k]>Number.MAX_SAFE_INTEGER)){
    result.partial=true;
    return result;
  }
  for(const k of fields)result[k]=raw[k];
  for(const key of Object.keys(tips) as DamageCause[]){
    const n=raw.damage[key];
    if(n&&Number.isSafeInteger(n)&&n>0)result.damage[key]=n;
  }
  if(raw.partial===true)result.partial=true;
  return result;
}

function suggestion(w:World,c:VoyageCosts){
  if(c.fatal==='敌岛')return '绕开敌占岛，等黑帆泊地恢复中立后再靠岸。';
  if(!w.ship.supplies){
    if(w.ship.waveTrial&&w.ship.waveTrial.stage!=='outbound')
      return '试航记录要带回出发港才算交付。下次留足回港口粮，提早掉头，横漂和转向也会增加消耗。';
    if(w.ship.voyage.headSea)return '下次进浪前先看直穿预算，余粮不足时提早掉头。浪中无法补给。';
    if(c.net&&w.ship.voyage.passage?.active.some(e=>e.net?.hit))return tips.挂网;
    if(c.off>=.5)return '偏航时耗粮翻倍。尽早回到航道，等左上角显示「沿线」。';
    return '补给剩 6 点就找白带补给桶，靠近按 F 打捞，或驶入正式港免费补满。';
  }
  return c.fatal?tips[c.fatal]:'船体受损后可去正式港免费修船，或在有扳手标记的友岛修理。';
}

export function lossReview(w:World){
  const {ship:s}=w,v=s.voyage,l=v.log,c=l?.costs??newCosts();
  const food=fields.filter(k=>c[k]>1e-8).map(k=>costs[k]+' '+(c[k]<.05?'不足 0.1':Number(c[k].toFixed(1)))+' 点');
  const damage=Object.entries(c.damage).map(([key,n])=>key+' '+n+' 点');
  const since=c.partial?'续玩后 · ':'';
  return {
    route:(l?.partial?'续玩后':l?.from??s.lastPort)+' → '+s.region,
    distance:Math.round(l?.distance??0),rescued:l?.rescued??0,
    duration:v.ms-(l?.partial?.ms??0),lights:v.lights-(l?.partial?.lights??0),
    food:since+(food.join(' · ')||'无消耗'),
    damage:since+(damage.join(' · ')||'无损伤'),
    tip:suggestion(w,c),
  };
}
