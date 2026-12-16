import { regions } from './atlas.ts';
import { hostileShore, patrolDispersed, pirateFire, pirateReturnRange } from './pirates.ts';
import type { World } from './types.ts';

const inner='main-inner',escort='main-black-sail';
const waters:Partial<Record<string,string[]>>={
  [inner]:['潮门湾','北汊水道','浮标群岛'],
  [escort]:['海燕水道','黑帆海峡'],
};

// Reports are observations, never additional requirements for handing in a chapter.
function report(w:World,sea:string){
  const outpost=regions[sea].places.find(p=>p.darkOnly)!;
  const status=patrolDispersed(w.progress,outpost)?'永久中立':hostileShore(w,outpost)?'警戒':'本航次中立';
  return {sea,status};
}

export function outpostLesson(w:World,chapter:string){
  const seas=waters[chapter];
  if(!seas)return;
  const reports=seas.map(sea=>report(w,sea));
  if(chapter===inner)return {
    reports,
    briefing:'外海每区有两座敌岛。灯光照到海峡两岸，临时前哨就会永久转为中立，只留下常驻敌岛。',
    advice:'点灯后按 J，对照任务卡上两岸的前哨。海图上，▽ 前哨会变成 ∙ 中立岸，△ 常驻敌岛仍在。',
  };
  const ironHook=reports.find(r=>r.sea==='黑帆海峡')!;
  return {
    reports,
    briefing:(ironHook.status==='永久中立'?'铁钩前哨已随灯光转为中立。':'点亮黑旗灯可让铁钩前哨永久中立。')+
      '锁链礁是常驻泊地。点灯也赶不走已经出海的追船。',
    advice:'见红圈就转舵，'+pirateFire.flightMs/1000+' 秒后落弹。相撞时你会受损，敌船也掉一格血。没沉的敌船会继续追。离泊地超过 '+pirateReturnRange+' 单位，追船才返航。',
  };
}

// Preview the same set of shores that the signal will change, from either bank.
export function chapterLampCue(w:World,lamp:string,affected:string[]){
  const {quests}=w.progress;
  if(!(quests[inner]==='active'&&(lamp==='北风灯'||lamp==='双帆灯')||
       quests[escort]==='active'&&lamp==='黑旗灯'))return '';
  if(!affected.length)return '两岸前哨已中立，仍需点亮'+lamp+'完成主线。';
  return '点亮'+lamp+'，'+affected.join('、')+'的前哨将永久中立。'+
    (lamp==='黑旗灯'?'锁链礁仍有常驻敌岛。':'常驻敌岛仍在。');
}
