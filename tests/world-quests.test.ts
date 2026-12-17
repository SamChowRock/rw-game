import test from 'node:test';
import assert from 'node:assert/strict';
import type { Aid } from '../src/game/campaign.ts';
import { arrive, board, depart, fit, goAshore, mail, newWorld } from '../src/world/harbor.ts';
import { bearing, harborReef, portLocation, regions, village } from '../src/world/atlas.ts';
import { counts } from '../src/world/labels.ts';
import { cast, flash, moor, steer, step } from '../src/world/sailing.ts';
import { takePassageSpare } from '../src/world/passage-gear.ts';
import { pilotAnswer } from '../src/world/pilot-advice.ts';
import { choosePostRoute } from '../src/world/post.ts';
import type { World } from '../src/world/types.ts';

const outerItinerary=[
  ['main-north-post','松门港','钟楼港'],['main-cedar','','雪松埠'],['main-frost-bridge','','霜桥港'],
  ['main-ice','','冰缝港'],['main-fog-post','霜桥港','瓷湾港'],['main-porcelain','',''],
  ['main-swallow','','燕尾渡'],['main-black-sail','','锁链港'],['main-south-post','红树渡','采珠港'],
  ['main-coral','','珊瑚港'],['main-shoal-marks','',''],['main-breakers','','浪齿埠'],
  ['main-moon-post','外环埠','长帆渡'],['main-star-meridian','',''],['main-storm-signals','','燕尾渡'],
  ['main-thunder','','避雷港'],['main-island-post','避礁埠','鹰嘴渡'],['main-return-lamps','',''],
  ['main-return-wind','',''],
] as const;

function dock(w:World,port:string) {
  const {region,place}=portLocation(port);
  Object.assign(w.ship,{phase:'sailing',region,point:[...place.point],latch:null});
  assert.ok(arrive(w,port));
}

test('主线补领前区分本港可直接交付、缺少记录和需前往指定港口',async()=>{
  const {acceptQuest,mainChapters,questJournal}=await import('../src/world/quests.ts');
  const w=newWorld('normal'),p=w.progress;
  const chapter=()=>questJournal(w).find(q=>q.kind==='main'&&q.state!=='claimed')!;
  p.tutorial=true;
  p.quests['main-first']='claimed';
  dock(w,'引航港');
  assert.equal(chapter().id,'main-inner');
  assert.ok(!chapter().canClaimOnAccept);
  p.visited.push('北汊水道','浮标群岛');
  p.lights['北风灯']=p.lights['双帆灯']='lit';
  assert.ok(chapter().canClaimOnAccept);
  assert.ok(!chapter().canClaim);
  p.quests['main-inner']='claimed';
  assert.equal(chapter().id,'main-four');
  assert.ok(!chapter().canClaimOnAccept);
  for(const q of mainChapters.slice(0,15))p.quests[q.id]='claimed';
  p.harborReefCleared=true;
  p.crossings.push('回声灯');
  assert.equal(chapter().id,'main-breakers');
  assert.ok(!chapter().canClaimOnAccept);
  dock(w,'浪齿埠');
  assert.ok(chapter().canClaimOnAccept);
  assert.ok(acceptQuest(w,'main-breakers'));
  assert.ok(chapter().canClaim);
  assert.ok(!chapter().canClaimOnAccept);
  assert.doesNotMatch(w.ship.message,/出港前装好|暂不能入境|请到正式港/);
});

test('舱容建议与任务航线同时显示，升级后撤下危险提醒，余粮不影响指路',async()=>{
  const {acceptQuest,claimQuest,mainChapters,questJournal}=await import('../src/world/quests.ts');
  for(const [chapter,sea,port,records,capacity,stop] of [
    [8,'裂冰峡','霜桥港',['霜桥灯','极光灯'],60,'裂冰灯'],
    [12,'黑帆海峡','燕尾渡',['燕尾灯'],60,'黑旗灯'],
    [16,'碎浪群礁','鹰嘴渡',['浪齿灯','回声灯'],60,'回声灯'],
    [20,'长雷洋','燕尾渡',['雷鸣灯','压浪灯'],90,'雷鸣灯'],
    [23,'回风海','弦月渡',['风眼灯','帆羽灯'],120,'风眼港'],
  ] as const){
    const w=newWorld('normal'),p=w.progress,s=w.ship;
    const current=()=>questJournal(w).find(q=>q.kind==='main'&&q.state!=='claimed')!;
    for(const prior of mainChapters.slice(0,chapter-2))p.quests[prior.id]='claimed';
    s.tier=capacity===60?0:capacity===90?1:2;
    dock(w,port);
    const threshold=new RegExp('建议补给舱 '+capacity);
    assert.match(current().goal,threshold,sea);
    assert.ok(acceptQuest(w,current().id));
    for(const id of records)p.lights[id]='lit';
    if(chapter===12)p.crossings.push('燕尾灯');
    assert.ok(current().canClaim);
    assert.match(current().hint,threshold);
    assert.ok(claimQuest(w,current().id));
    assert.match(s.message,new RegExp(sea+'.*通行许可.*补给舱.*'+capacity));
    assert.match(current().goal,threshold);
    assert.doesNotMatch(s.message,/暂不能入境|无法通行/);
    assert.ok(acceptQuest(w,current().id));
    assert.match(s.message,threshold);
    const advice=capacity===120?/远航储粮架.*图页/:/港口整备/;
    assert.match(current().hint,advice);
    assert.match(pilotAnswer(w,0),advice);
    assert.equal(current().nextStop,stop,sea);
    assert.match(pilotAnswer(w,0),new RegExp('下一站是'+stop));
    assert.doesNotMatch(current().hint+s.message,/暂不能入境|无法通行/);
    if(capacity===120)p.blueprints.push('deepHold');
    else s.tier=capacity===60?1:2;
    s.supplies=1;
    assert.equal(current().nextStop,stop,sea);
    assert.doesNotMatch(current().hint,advice);
  }
});

test('旧航程的过峡记录允许交付，舱容偏小时也指向指定港',async()=>{
  const {acceptQuest,claimQuest,mainChapters,questJournal}=await import('../src/world/quests.ts');
  const w=newWorld('normal'),p=w.progress;
  for(const prior of mainChapters.slice(0,7))p.quests[prior.id]='claimed';
  p.crossings.push('寒鸦灯');
  dock(w,'雪松埠');
  assert.ok(acceptQuest(w,'main-ice'));
  const current=()=>questJournal(w).find(q=>q.id==='main-ice')!;
  assert.equal(current().state,'ready');
  assert.equal(current().nextStop,'冰缝港');
  assert.match(current().hint,/冰缝港.*建议补给舱 60/);
  dock(w,'冰缝港');
  assert.ok(current().canClaim);
  assert.doesNotMatch(current().hint,/升级/);
  assert.ok(claimQuest(w,'main-ice'));
});

test('任选一处过峡时，下一站优先给出所在海区的航口',async()=>{
  const {acceptQuest,mainChapters,questJournal}=await import('../src/world/quests.ts');
  for(const [id,port,mouth] of [
    ['main-ice','雪松埠','寒鸦灯'],['main-thunder','锁链港','压浪灯'],
    ['main-breakers','鹰嘴渡','回声灯'],['main-breakers','珊瑚港','浪齿灯'],
  ]){
    const w=newWorld('normal');
    for(const chapter of mainChapters){
      if(chapter.id===id)break;
      w.progress.quests[chapter.id]='claimed';
    }
    dock(w,port);
    w.ship.tier=2;
    if(id==='main-breakers')w.ship.inventory.breaker=1;
    assert.ok(acceptQuest(w,id));
    const row=questJournal(w).find(q=>q.id===id)!;
    assert.equal(row.nextStop,mouth,port);
    assert.match(pilotAnswer(w,0),new RegExp('下一站是'+mouth));
    if(id==='main-breakers')assert.match(row.hint,/装配.*锤鲨破礁锤/);
  }
});

test('浪齿接班穿峡后仍需清礁，未装、缺锤、补领和已装时给出对应指引',async()=>{
  const {acceptQuest,claimQuest,mainChapters,questJournal}=await import('../src/world/quests.ts');
  const w=newWorld('normal'),p=w.progress,s=w.ship,id='main-breakers';
  s.tier=1;
  for(const chapter of mainChapters.slice(0,14))p.quests[chapter.id]='claimed';
  p.tutorial=true;
  p.lights['回声灯']=p.lights['浪齿灯']='lit';
  dock(w,'鹰嘴渡');
  assert.ok(acceptQuest(w,'main-shoal-marks'));
  assert.ok(claimQuest(w,'main-shoal-marks'));
  assert.equal(s.inventory.breaker,1);
  assert.ok(acceptQuest(w,id));
  const current=()=>questJournal(w).find(q=>q.id===id)!;
  assert.equal(current().progress,'过峡 0/1 · 清礁 0/1');
  function cross(){
    s.seed=1;
    assert.ok(depart(w));
    const exit=regions[s.region].exits.find(e=>e.to===harborReef.region)!;
    const [x,y]=exit.point,[dx,dy]=exit.normal,heading=Math.atan2(dy,dx);
    Object.assign(s,{point:[x-dx,y-dy],anchorUntil:30000,helm:heading,heading,speed:30});
    step(w,100);
    assert.equal(s.region,harborReef.region);
    assert.match(pilotAnswer(w,0),/逆浪.*回声灯/);
    const sea=regions[s.region],mouth=sea.exits.find(e=>e.id===exit.id)!;
    const lane=sea.routes.find(points=>points.at(-1)===mouth.point)!;
    steer(w,bearing(s.point,lane.at(-2)!));
    step(w,25000);
    assert.equal(s.phase,'sailing');
    assert.equal(s.voyage.headSea,undefined);
  }
  cross();
  assert.equal(current().progress,'过峡 1/1 · 清礁 0/1');
  assert.equal(current().state,'active');
  assert.equal(current().nextStop,'鹰嘴渡');
  assert.match(current().hint,/回声灯.*装配/);
  assert.doesNotMatch(current().hint,/补领/);
  s.inventory.breaker=0;
  for(const i of [0,1,2]){
    const answer=pilotAnswer(w,i);
    assert.match(answer,/鹰嘴渡.*补领/);
    assert.doesNotMatch(answer,/前往浪齿埠交付/);
  }
  dock(w,'鹰嘴渡');
  assert.match(current().hint,/按 B.*补领/);
  assert.ok(takePassageSpare(w));
  assert.ok(fit(w,1,'breaker'));
  assert.equal(current().nextStop,'回声灯');
  cross();
  assert.equal(current().nextStop,'封港礁');
  for(const i of [0,1,2])assert.match(pilotAnswer(w,i),/封港礁.*90 单位.*Shift\+2/);
  s.point=[harborReef.point[0]-70,harborReef.point[1]];s.heading=0;
  assert.ok(cast(w,1));
  assert.equal(current().progress,'过峡 1/1 · 清礁 1/1');
  assert.equal(current().state,'ready');
  assert.equal(current().nextStop,harborReef.port);
  assert.equal(claimQuest(w,id),false);
  dock(w,harborReef.port);
  assert.ok(claimQuest(w,id));
});

test('the tutorial hand-in opens the ocean and unexplored outer seas admit a ship without a chart',async()=>{
  const {acceptQuest,claimQuest,missingChartQuest}=await import('../src/world/quests.ts');
  const w=newWorld('normal');
  function sailFrom(from:string,to:string){
    // A port call refreshes the weather. Pin each departure to the same
    // moderate forecast so this test only exercises the quest gate.
    w.ship.seed=2;
    const e=regions[from].exits.find(exit=>exit.to===to)!;
    const [nx,ny]=e.normal,heading=Math.atan2(ny,nx);
    Object.assign(w.ship,{phase:'sailing',region:from,point:[e.point[0]-nx,e.point[1]-ny],heading,helm:heading,speed:18,latch:null});
    step(w,220);
    return w.ship.region;
  }
  assert.ok(acceptQuest(w,'main-first'));dock(w,'引航港');
  assert.equal(sailFrom(village,'潮门湾'),village);
  assert.match(w.ship.message,/交付.*湾口试航/);
  assert.equal(w.progress.visited.includes('潮门湾'),false);
  assert.equal(w.progress.crossings.includes('引航水道'),false);
  assert.equal(w.progress.charts['潮门湾'],undefined);
  dock(w,'引航港');assert.ok(claimQuest(w,'main-first'));
  assert.ok(acceptQuest(w,'route-south'));
  assert.equal(sailFrom(village,'潮门湾'),'潮门湾');
  assert.equal(missingChartQuest(w.progress,'潮门湾'),undefined);
  assert.equal(sailFrom('潮门湾','北汊水道'),'北汊水道');
  assert.equal(sailFrom('北汊水道','松门峡'),'松门峡');
  assert.equal(missingChartQuest(w.progress,'松门峡')?.id,'route-north');
});

test('any one regional commission can be chosen and the other two stay locked after payout',async()=>{
  const {acceptQuest,claimQuest,questJournal,missingChartQuest,normalizeQuestLog}=await import('../src/world/quests.ts');
  for(const [id,lamp,sea] of [['route-south','红树灯','红树水巷'],['route-east','礁门灯','长礁海'],['route-north','松针灯','松门峡']]){
    const w=newWorld('normal'),p=w.progress;
    for(const r of Object.keys(regions))assert.equal(!!missingChartQuest(p,r),r!==village);
    assert.equal(acceptQuest(w,id),false);
    dock(w,'引航港');assert.ok(acceptQuest(w,'main-first'));assert.ok(claimQuest(w,'main-first'));
    const offers=questJournal(w).filter(q=>q.kind==='route');
    assert.equal(offers.length,3);assert.ok(offers.every(q=>q.canAccept));
    assert.ok(acceptQuest(w,id));assert.equal(claimQuest(w,id),false);
    const others=offers.filter(q=>q.id!==id);
    for(const other of others)assert.equal(acceptQuest(w,other.id),false);
    p.lights[lamp]='lit';assert.equal(missingChartQuest(p,sea)?.id,id);
    for(const other of others)assert.equal(acceptQuest(w,other.id),false);
    assert.ok(claimQuest(w,id));assert.equal(missingChartQuest(p,sea),undefined);
    assert.equal(w.ship.coins,2);
    for(const other of others){
      assert.equal(questJournal(w).find(q=>q.id===other.id)?.state,'locked');
      assert.equal(acceptQuest(w,other.id),false);
      assert.equal(claimQuest(w,other.id),false);
      assert.equal(missingChartQuest(p,other.charts[0])?.id,other.id);
    }
    assert.deepEqual(normalizeQuestLog(p.quests),p.quests);
  }
});

test('each of the ten new charts follows its regional commission, with Far Star still on the postal chapter',async()=>{
  const {missingChartQuest}=await import('../src/world/quests.ts');
  const w=newWorld('normal'),p=w.progress;
  const groups={
    'route-north':['雪松海湾','霜桥水道','裂冰峡'],
    'route-east':['蓝瓷海','海燕水道','长雷洋','黑帆海峡'],
    'route-south':['珊瑚泻湖','碎浪群礁','回风海'],
  };
  for(const [commission,seas] of Object.entries(groups)){
    for(const sea of seas)assert.equal(missingChartQuest(p,sea)?.id,commission,sea);
    p.quests[commission]='claimed';
    for(const sea of seas)assert.equal(missingChartQuest(p,sea),undefined,sea);
    assert.equal(missingChartQuest(p,'远星洋')?.id,'main-four');
  }
  assert.equal(missingChartQuest(p,village),undefined);
});

test('a new captain must accept a chapter in port and return to claim its reward',async()=>{
  const w=newWorld('normal');
  const starterPlates=w.ship.inventory.turtle;
  assert.deepEqual(w.progress.quests,{});
  const {questJournal,acceptQuest,claimQuest}=await import('../src/world/quests.ts');
  const first=()=>questJournal(w).find(q=>q.id==='main-first');
  assert.equal(first()?.state,'available');
  assert.equal(acceptQuest(w,'main-inner'),false);
  assert.equal(claimQuest(w,'main-first'),false);
  assert.equal(acceptQuest(w,'main-first'),true);
  assert.equal(acceptQuest(w,'main-first'),false);
  assert.ok(depart(w));
  assert.equal(first()?.state,'active');assert.equal(first()?.canClaim,false);
  assert.equal(acceptQuest(w,'side-qingfan'),false);
  dock(w,'引航港');
  assert.equal(first()?.state,'ready');assert.equal(w.ship.coins,0);
  assert.equal(fit(w,0,'aboutFace'),false);
  assert.equal(fit(w,1,'seaBrake'),false);
  assert.ok(depart(w));assert.equal(claimQuest(w,'main-first'),false);
  dock(w,'西湾邮埠');
  const {recordSkillAward}=await import('../src/world/equipment-lessons.ts');
  const known=w.progress.aids.length;
  assert.equal(claimQuest(w,'main-first'),true);
  recordSkillAward(w,known);assert.equal(w.progress.pilotNewSkill,'seaBrake');
  assert.match(w.ship.message,/定点抛锚/);
  assert.equal(w.ship.coins,2);assert.equal(w.ship.inventory.turtle,starterPlates+1);
  assert.ok(fit(w,0,'aboutFace'));
  assert.ok(fit(w,1,'seaBrake'));
  assert.match(first()!.reward,/收帆掉头/);
  assert.match(first()!.reward,/定点抛锚/);
  assert.equal(claimQuest(w,'main-first'),false);assert.equal(w.ship.coins,2);
  assert.equal(first()?.state,'claimed');
  assert.equal(questJournal(w).find(q=>q.id==='main-inner')?.state,'available');
});

test('the accepted chapter keeps its next stop when a port can also issue or pay a side quest',async()=>{
  const {acceptQuest,claimQuest,questJournal}=await import('../src/world/quests.ts');
  const {featuredQuest}=await import('../src/world/quest-journal.ts');
  const w=newWorld('normal');
  assert.ok(acceptQuest(w,'main-first'));dock(w,'引航港');assert.ok(claimQuest(w,'main-first'));
  assert.ok(acceptQuest(w,'main-inner'));
  w.progress.visited.push('潮门湾');
  w.progress.sightings.push({kind:'terns',region:village});
  dock(w,'潮门港');
  const current=()=>featuredQuest(questJournal(w),w.ship);
  assert.equal(current()?.title,'两路通邮');
  assert.equal(current()?.nextStop,'风口渡');
  assert.ok(acceptQuest(w,'side-wildlife'));
  const {wildlifeCatalog}=await import('../src/world/passage-events.ts');
  w.progress.sightings=Object.keys(wildlifeCatalog).map(kind=>({kind:kind as keyof typeof wildlifeCatalog,region:village}));
  assert.ok(questJournal(w).find(q=>q.id==='side-wildlife')?.canClaim);
  assert.equal(current()?.id,'main-inner');
  depart(w);assert.equal(current()?.nextStop,'风口渡');
  w.progress.visited.push('北汊水道','浮标群岛');
  Object.assign(w.progress.lights,{'北风灯':'lit','双帆灯':'lit'});
  dock(w,'浮标站');
  assert.ok(current()?.canClaim);assert.equal(current()?.id,'main-inner');
  assert.ok(claimQuest(w,'side-wildlife'));assert.ok(claimQuest(w,'main-inner'));
  assert.equal(current()?.id,'main-four');
});

test('each first postal route requires its own letter, entrance light and receiving port',async()=>{
  const {acceptQuest,claimQuest,creditQuestRewards,questJournal}=await import('../src/world/quests.ts');
  for(const [direction,home,lamp,port] of [
    ['north','北汊口','松针灯','松门港'],['east','浮标站','礁门灯','礁南站'],['south','浮标站','红树灯','红树渡'],
  ] as const){
    const w=newWorld('normal');
    Object.assign(w.progress.quests,{'main-first':'claimed','main-inner':'claimed','route-east':'active'});
    creditQuestRewards(w);
    const chapter=()=>questJournal(w).find(q=>q.id==='main-four')!;
    dock(w,port);
    assert.ok(acceptQuest(w,'main-four'));
    assert.match(chapter().goal,/首封信/);
    assert.ok(depart(w));
    assert.equal(choosePostRoute(w,direction),false);
    dock(w,port);
    assert.ok(choosePostRoute(w,direction));
    assert.equal(choosePostRoute(w,'north'),false);
    assert.equal(chapter().nextStop,home);
    assert.equal(claimQuest(w,'main-four'),false);
    dock(w,home);
    assert.equal(chapter().nextStop,lamp);
    w.progress.lights[direction==='north'?'红树灯':'松针灯']='perfect';
    dock(w,port);
    assert.equal(claimQuest(w,'main-four'),false);
    assert.ok(depart(w));
    const light=regions[w.ship.region].places.find(p=>p.id===lamp)!;
    w.ship.point=[...light.point];w.ship.voyage.ms=2000;
    assert.ok(flash(w));
    assert.equal(chapter().nextStop,port);
    dock(w,home);
    assert.equal(claimQuest(w,'main-four'),false);
    dock(w,port);
    const before=w.ship.coins;
    assert.ok(claimQuest(w,'main-four'));
    assert.equal(w.ship.coins,before+4);
    assert.ok(w.progress.aids.includes('bearing'));
    assert.equal(claimQuest(w,'main-four'),false);
    assert.equal(w.progress.quests['route-east'],'active');
    assert.ok(questJournal(w).find(q=>q.id==='main-far')?.canAccept);
  }
});

test('a captain may leave without the reply, pick it up later, and deliver it once at the home port',async()=>{
  const {acceptQuest,claimQuest,questJournal}=await import('../src/world/quests.ts');
  const {featuredQuest}=await import('../src/world/quest-journal.ts');
  const w=newWorld('normal');
  Object.assign(w.progress.quests,{'main-first':'claimed','main-inner':'claimed'});
  w.progress.lights['红树灯']='perfect';
  dock(w,'浮标站');assert.ok(acceptQuest(w,'main-four'));
  assert.match(questJournal(w).find(q=>q.id==='main-four')!.goal,/首封信/);
  assert.ok(choosePostRoute(w,'south'));
  assert.equal(acceptQuest(w,'side-post-reply'),false);
  dock(w,'红树渡');assert.ok(claimQuest(w,'main-four'));
  const coins=w.ship.coins;
  dock(w,'浮标站');
  assert.equal(acceptQuest(w,'side-post-reply'),false);
  assert.ok(questJournal(w).find(q=>q.id==='main-far')?.canAccept);
  dock(w,'红树渡');assert.ok(acceptQuest(w,'side-post-reply'));
  assert.ok(depart(w));
  assert.equal(featuredQuest(questJournal(w),w.ship)?.nextStop,'浮标站');
  dock(w,'群岛渡');assert.equal(claimQuest(w,'side-post-reply'),false);
  assert.ok(acceptQuest(w,'main-far'));
  dock(w,'浮标站');assert.ok(claimQuest(w,'side-post-reply'));
  assert.equal(w.ship.coins,coins+1);
  assert.equal(claimQuest(w,'side-post-reply'),false);
});

test('终章和海图都按已通航海区计数，刚探到的险海须驶出逆浪段',async()=>{
  const {questJournal,mainChapters}=await import('../src/world/quests.ts');
  const w=newWorld('normal'),p=w.progress;
  for(const prior of mainChapters.slice(0,-1))p.quests[prior.id]='claimed';
  p.visited=Object.keys(regions);
  p.unfinishedSeas=['回风海'];
  const finale=()=>questJournal(w).find(q=>q.id==='main-world')!;
  assert.match(finale().goal,/逆浪.*通航/);
  assert.match(finale().progress,/通航海区 25\/26/);
  assert.match(counts(p),/通航海区 25\/26/);
  p.unfinishedSeas=[];
  assert.match(finale().progress,/通航海区 26\/26/);
  assert.match(counts(p),/通航海区 26\/26/);
});

test('the main story uses permanent discoveries, and guides an established captain to the last real strait light',async()=>{
  const {questJournal,acceptQuest,claimQuest}=await import('../src/world/quests.ts');
  const w=newWorld('normal');depart(w);dock(w,'引航港');
  assert.ok(acceptQuest(w,'main-first'));assert.ok(claimQuest(w,'main-first'));
  const ocean=Object.values(regions).filter(r=>r.id!==village);
  w.progress.visited=[village,...ocean.map(r=>r.id)];
  for(const r of ocean)for(const e of r.exits)if(e.to!==village&&e.id!=='北风灯')w.progress.lights[e.id]='lit';
  assert.ok(acceptQuest(w,'main-inner'));assert.equal(claimQuest(w,'main-inner'),false);
  w.progress.lights['北风灯']='lit';delete w.progress.lights['鲸背灯'];
  assert.ok(claimQuest(w,'main-inner'));assert.ok(w.progress.aids.includes('survey'));
  assert.ok(fit(w,0,'survey'));
  dock(w,'北汊口');assert.ok(acceptQuest(w,'main-four'));assert.ok(choosePostRoute(w,'north'));
  dock(w,'松门港');assert.ok(claimQuest(w,'main-four'));
  assert.ok(w.progress.aids.includes('bearing'));assert.ok(fit(w,1,'bearing'));
  assert.ok(acceptQuest(w,'main-far'));assert.ok(claimQuest(w,'main-far'));
  for(const [id] of outerItinerary)w.progress.quests[id]='claimed';
  assert.ok(acceptQuest(w,'main-world'));w.progress.lights['湾口灯']='perfect';
  const finale=questJournal(w).find(q=>q.id==='main-world')!;
  assert.equal(finale.state,'active');assert.match(finale.progress,/39\s*\/\s*40/);
  assert.match(finale.goal,/26.*40/);
  assert.match(finale.hint,/鲸背灯/);assert.equal(claimQuest(w,'main-world'),false);
  depart(w);const r=regions['白夜海'],lamp=r.places.find(p=>p.id==='鲸背灯')!;
  Object.assign(w.ship,{region:r.id,point:[...lamp.point],latch:null});w.ship.voyage.ms=2000;
  assert.ok(flash(w));assert.equal(w.progress.won,true);
  assert.equal(questJournal(w).find(q=>q.id==='main-world')?.state,'ready');
  dock(w,'极光港');assert.ok(claimQuest(w,'main-world'));
  assert.equal(w.ship.inventory.sailfish,3);assert.equal(claimQuest(w,'main-world'),false);
  assert.equal(questJournal(w).filter(q=>q.kind==='main'&&q.state==='claimed').length,24);
});

test('nineteen consecutive outer chapters require the named deliveries and open one main offer at a time',async()=>{
  const {questJournal,acceptQuest,claimQuest}=await import('../src/world/quests.ts');
  const w=newWorld('normal'),p=w.progress;
  Object.assign(p.quests,{'main-first':'claimed','main-inner':'claimed','main-four':'claimed','main-far':'claimed'});
  const seas=Object.values(regions);
  p.visited=seas.map(r=>r.id);
  p.ports=seas.flatMap(r=>r.places.filter(place=>place.kind==='port').map(place=>place.id));
  p.crossings=[...new Set(seas.flatMap(r=>r.exits.map(e=>e.id)))];
  for(const lamp of p.crossings)p.lights[lamp]='lit';
  const newlyOpen=new Map([[7,'裂冰峡'],[11,'黑帆海峡'],[15,'碎浪群礁'],[19,'长雷洋'],[22,'回风海']]);
  const skillByChapter:Partial<Record<number,Aid>>={10:'soundReefs',19:'ballast',20:'calmSeas'};
  for(const [index,[id,origin,destination]] of outerItinerary.entries()){
    const active=()=>questJournal(w).filter(q=>q.kind==='main').at(-1)!;
    const number=index+5;
    assert.equal(active().id,id);
    assert.equal(active().chapterLabel,'主线 · 第 '+number+' / 24 章');
    assert.ok(acceptQuest(w,id),id);
    if(newlyOpen.has(number-1))assert.match(w.ship.message,new RegExp(newlyOpen.get(number-1)+'.*入境免扣'));
    if(origin){
      dock(w,destination);
      assert.equal(claimQuest(w,id),false,'the current letter must be collected');
      assert.equal(active().nextStop,origin);
      dock(w,origin);
    }
    if(destination){
      dock(w,'引航港');
      assert.equal(claimQuest(w,id),false,'only the receiving counter can sign');
      dock(w,destination);
    }
    const before=w.ship.coins;
    const aid=skillByChapter[number];
    if(aid)assert.equal(fit(w,1,aid),false);
    assert.ok(claimQuest(w,id),id);
    if(newlyOpen.has(number))assert.match(w.ship.message,new RegExp(newlyOpen.get(number)+'.*入境免扣'));
    assert.ok(w.ship.coins>before);
    if(aid)assert.ok(fit(w,1,aid),id);
    assert.equal(claimQuest(w,id),false);
  }
  const rows=questJournal(w).filter(q=>q.kind==='main');
  assert.equal(rows.length,24);
  assert.equal(rows.at(-1)?.id,'main-world');
  assert.ok(acceptQuest(w,'main-world'));
  assert.ok(claimQuest(w,'main-world'));
});

test('island and main quests can be active together and rewards are claimed only at their own counters',async()=>{
  const {questJournal,acceptQuest,claimQuest}=await import('../src/world/quests.ts');
  const w=newWorld('normal');assert.ok(acceptQuest(w,'main-first'));
  assert.equal(questJournal(w).some(q=>q.kind==='side'),false);
  depart(w);const r=regions['潮门湾'],island=r.places.find(p=>p.id==='青帆集')!;
  Object.assign(w.ship,{region:r.id,point:[...island.point],latch:null});
  assert.ok(moor(w));assert.equal(acceptQuest(w,'side-qingfan'),false);assert.ok(goAshore(w));
  assert.ok(acceptQuest(w,'side-qingfan'));assert.equal(acceptQuest(w,'side-shanmu'),false);
  assert.equal(claimQuest(w,'side-qingfan'),false);assert.ok(mail(w,'market'));
  assert.equal(w.ship.coins,3);assert.ok(board(w));assert.equal(claimQuest(w,'side-qingfan'),false);
  assert.ok(goAshore(w));assert.ok(claimQuest(w,'side-qingfan'));
  assert.equal(w.ship.coins,5);assert.equal(w.ship.inventory.sailfish,3);
  assert.equal(claimQuest(w,'side-qingfan'),false);assert.equal(w.progress.quests['main-first'],'active');
});

test('an aid already learned from a seal is kept once and its chapter still pays the full coin reward',async()=>{
  const {acceptQuest,claimQuest}=await import('../src/world/quests.ts');
  const w=newWorld('normal');assert.ok(acceptQuest(w,'main-first'));depart(w);
  w.ship.aboard=2;
  const lamp=regions[village].places.find(p=>p.id==='湾口灯')!;
  w.ship.point=[...lamp.point];w.ship.voyage.ms=2000;assert.ok(flash(w));
  dock(w,'引航港');assert.ok(w.progress.aids.includes('survey'));
  assert.ok(claimQuest(w,'main-first'));assert.ok(acceptQuest(w,'main-inner'));
  w.progress.visited.push('北汊水道','浮标群岛');w.progress.lights['北风灯']=w.progress.lights['双帆灯']='lit';
  const before=w.ship.coins;assert.ok(claimQuest(w,'main-inner'));
  assert.equal(w.ship.coins,before+3);assert.equal(w.progress.aids.filter(id=>id==='survey').length,1);
  assert.ok(fit(w,0,'survey'));
});

test('the Far Star chapter leads from a known sea to an approach and uses the local entrance once there',async()=>{
  const {questJournal,acceptQuest}=await import('../src/world/quests.ts');
  const w=newWorld('normal'),p=w.progress;
  Object.assign(p.quests,{'main-first':'claimed','main-inner':'claimed','main-four':'claimed'});
  p.visited.push('潮门湾','北汊水道','浮标群岛','松门峡','长礁海','红树水巷');
  depart(w);dock(w,'红树渡');w.ship.tier=1;
  assert.ok(acceptQuest(w,'main-far'));
  const hint=()=>questJournal(w).find(q=>q.id==='main-far')!.hint;
  assert.match(hint(),/长礁海.*鲸骨灯.*鲸脊海沟/);
  p.visited.push('断桅群礁');depart(w);dock(w,'避礁埠');
  assert.match(hint(),/避礁埠.*归帆灯/);
});
