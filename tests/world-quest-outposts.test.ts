import assert from 'node:assert/strict';
import test from 'node:test';
import { regions } from '../src/world/atlas.ts';
import { newWorld } from '../src/world/harbor.ts';
import { outerChapters } from '../src/world/outer-chapters.ts';
import { pilotAnswer } from '../src/world/pilot-advice.ts';
import { outpostsClearedBy, pirateMaxHp } from '../src/world/pirates.ts';
import { chapterLampCue } from '../src/world/quest-outposts.ts';
import { acceptQuest, claimQuest, questJournal } from '../src/world/quests.ts';
import { cast, flash } from '../src/world/sailing.ts';
import type { World } from '../src/world/types.ts';

function innerVoyage(){
  const w=newWorld('normal');
  w.progress.tutorial=true;
  w.progress.quests['main-first']='claimed';
  assert.ok(acceptQuest(w,'main-inner'));
  Object.assign(w.ship,{region:'潮门湾',phase:'sailing',berth:null});
  w.progress.visited.push('潮门湾');
  w.ship.voyage.ms=2000;
  return w;
}
const chapter=(w:World)=>questJournal(w).find(q=>q.kind==='main'&&q.state!=='claimed')!;
const reports=(w:World)=>chapter(w).outposts!.reports.map(r=>r.status);
function signal(w:World,id:string){
  w.ship.point=[...regions[w.ship.region].places.find(p=>p.id===id)!.point];
  return flash(w);
}
function cue(w:World,id:string){
  return chapterLampCue(w,id,outpostsClearedBy(w.progress,id));
}

test('双帆灯的任务提醒跟随装备状态，先点双帆灯后也立刻收起',()=>{
  const w=innerVoyage(),s=w.ship;
  assert.match(pilotAnswer(w,1),/靠港.*友岛.*装配龟甲护板/);
  s.inventory.turtle=0;
  assert.match(pilotAnswer(w,1),/南帆港.*浮标站.*补领/);
  s.inventory.turtle=1;s.loadout[0]='turtle';
  assert.match(pilotAnswer(w,1),/Shift\+1.*展开/);
  assert.ok(cast(w,0));
  assert.match(pilotAnswer(w,1),/护板已展开.*绿区.*空格/);
  assert.ok(signal(w,'双帆灯'));
  assert.equal(chapter(w).state,'active');
  assert.doesNotMatch(pilotAnswer(w,1),/护板|补领/);
});

test('第二章逆序点灯也只显示本次受益的海区，校灯失败不更新前哨',()=>{
  const w=innerVoyage();
  assert.deepEqual(reports(w),['警戒','警戒','警戒']);
  assert.match(cue(w,'双帆灯'),/潮门湾、浮标群岛/);
  assert.equal(signal(w,'双帆灯'),false);
  assert.deepEqual(reports(w),['警戒','警戒','警戒']);
  w.ship.shield=true;
  assert.ok(signal(w,'双帆灯'));
  assert.deepEqual(reports(w),['永久中立','警戒','永久中立']);
  assert.match(cue(w,'北风灯'),/北汊水道/);
  assert.doesNotMatch(cue(w,'北风灯'),/潮门湾/);
  assert.ok(signal(w,'北风灯'));
  assert.match(w.ship.message,/北汊水道有一座黑帆前哨转为中立。常驻敌岛仍在/);
  assert.deepEqual(reports(w),['永久中立','永久中立','永久中立']);
  assert.equal(chapter(w).state,'active','还需亲自驶入两岸海区');
  assert.match(pilotAnswer(w,1),/永久转为中立.*常驻敌岛/);
});

test('旧存档与提前探索按当前灯况显示，击沉守船只在本航次生效',()=>{
  const w=innerVoyage();
  const site=regions['北汊水道'].places.find(p=>p.darkOnly)!;
  w.ship.voyage.enemies[site.id]={confronted:true,hits:[pirateMaxHp(site)]};
  assert.equal(reports(w)[1],'本航次中立');
  Object.assign(w.progress.lights,{'松针灯':'lit','双帆灯':'lit'});
  assert.match(cue(w,'北风灯'),/两岸前哨已中立/);
  assert.ok(signal(w,'北风灯'));
  assert.doesNotMatch(w.ship.message,/转为中立/);
  w.progress.visited.push('浮标群岛','北汊水道');
  assert.equal(chapter(w).state,'ready');
  Object.assign(w.ship,{phase:'port',berth:'潮门港'});
  assert.ok(claimQuest(w,'main-inner'));
  assert.equal(chapter(w).outposts,undefined);
  assert.equal(cue(w,'双帆灯'),'');
});

test('黑帆护邮说明铁钩与锁链礁的区别，先点过压浪灯时也不重复承诺撤岛',()=>{
  const w=innerVoyage(),p=w.progress;
  Object.assign(p.quests,{'main-inner':'claimed','main-four':'claimed','main-far':'claimed'});
  for(const q of outerChapters){
    if(q.id==='main-black-sail')break;
    p.quests[q.id]='claimed';
  }
  p.quests['main-black-sail']='active';
  p.lights['燕尾灯']='lit';
  assert.match(cue(w,'黑旗灯'),/黑帆海峡.*前哨.*锁链礁/);
  assert.deepEqual(reports(w),['永久中立','警戒']);
  p.lights['压浪灯']='perfect';
  assert.match(chapter(w).outposts!.briefing,/铁钩前哨已.*中立.*锁链礁.*常驻/);
  assert.match(pilotAnswer(w,1),/红圈.*2.6 秒.*725/);
  p.lights['黑旗灯']='lit';
  assert.match(chapter(w).hint,/黑旗灯已亮.*穿峡/);
  p.crossings.push('黑旗灯');
  assert.equal(chapter(w).nextStop,'锁链港');
  assert.equal(chapter(w).state,'ready');
});
