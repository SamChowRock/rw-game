import { gear, type Gear } from './game/campaign.ts';
import { difficulties, type Difficulty } from './game/game.ts';
import { conditions } from './game/weather.ts';
import { relativeWindLabel } from './game/wind.ts';
import { enableFullscreen } from './platform/fullscreen.ts';
import { createFrameClock } from './platform/frame-clock.ts';
import { bindGameKeyboard } from './platform/game-keyboard.ts';
import { createMiniChart } from './render/mini-chart.ts';
import { createHullDamage } from './render/hull-damage.ts';
import { createSupplyWarning } from './render/supply-warning.ts';
import { createWhaleSong } from './render/whale-song.ts';
import { createWorldScene } from './render/world-scene.ts';
import { createTitleMenu, openSaveManager, type MenuPage, type Screen } from './title-menu.ts';
import { actionRadius, distance, harborReef, isShipwright, regions, startPort, village, waterLamp } from './world/atlas.ts';
import { createAchievementFeed, victoryRecord } from './world/achievement-feed.ts';
import { atFirstHandIn, createArrivalLessons } from './world/arrival-lessons.ts';
import { backpackControls } from './world/backpack.ts';
import { createEquipmentLessons, recordSkillAward } from './world/equipment-lessons.ts';
import { presentHarborTour } from './world/harbor-tour.ts';
import { seaAlerts } from './world/sea-alerts.ts';
import { createInstrumentMode } from './world/instrument-mode.ts';
import { createNightWatch } from './world/night-watch.ts';
import { createWaveTrialUI } from './world/wave-trial-ui.ts';
import { cancelWaveTrial } from './world/wave-trial.ts';
import { createInletUI } from './world/inlet-rescue-ui.ts';
import { lossReview } from './world/loss-review.ts';
import { clockText } from './world/logbook.ts';
import { chapterLampCue } from './world/quest-outposts.ts';
import { hostileShore, outpostsClearedBy } from './world/pirates.ts';
import { createChartDialog } from './world/chart-dialog.ts';
import { createContextTips } from './world/context-tips.ts';
import { dockControls } from './world/dock-ui.ts';
import { createPilotCoach } from './world/pilot-coach.ts';
import { pilotAnswer, pilotQuestions } from './world/pilot-advice.ts';
import { createSailGuide, firstHelmAdvice, sailLessonDue, type SailLesson } from './world/first-sail-guide.ts';
import { button, choices, el, select, write } from './world/dom.ts';
import { board, castOff, deliveryRewardText, depart, goAshore, newWorld, passengerCount, recover, savePointName, startGame } from './world/harbor.ts';
import { headSea, headSeaRate } from './world/head-seas.ts';
import { headSeaGuidance } from './world/wave-budget.ts';
import { cruisingSpeed, fastSail, shipLimit, shipSlots, slotForKey, type ShipSlot } from './world/ship-upgrades.ts';
import { bearingDegrees, compassDegrees, compassName, counts, destinationBearing, mailCourse, routeProjection, sailingTime } from './world/labels.ts';
import { lampWaterCue, starWaterOffer } from './world/lighthouse.ts';
import { practiceStation } from './world/practice.ts';
import { findPage, findRadius, grappleTarget, lowSupplies, passageCatalog, passageCue, passageDetail, trappedNet, usePassageFind } from './world/passage-events.ts';
import { firstOutfitDue, harborReefOpen, passageSpare, reefBeacon } from './world/passage-gear.ts';
import { notebookControls } from './world/notebook.ts';
import { createQuestJournal } from './world/quest-journal.ts';
import { canChoosePostRoute, firstLetterOffer, firstPostChapter, replyPost } from './world/post.ts';
import { addPlaytime, canRecalibrate } from './world/logbook.ts';
import { destinationRoute } from './world/survey.ts';
import { showPilotIntro, showQuestDialog } from './world/quest-dialog.ts';
import { acceptQuest, mainChapters, missingChartHint, missingChartQuest, questJournal, westBayHint } from './world/quests.ts';
import { createStationPanel } from './world/station-panel.ts';
import { createVoyageUI } from './world/voyage-ui.ts';
import { handleRequest, passengerPreview } from './world/sea-requests.ts';
import { accelerationSeconds, beaconOffset, beaconWindow, bearingReadout, cancelPassage, cast, confirmPassage, discoveredBeacons, flash, gearCooldownSeconds, gearMotionBlock, keeperRaft, moor, nearbyBeacon, nearbyRaft, nearbyShore, needsBeaconCharge, offRoute, pendingPassage, reefImpactTitle, reefInstructions, rescue, shipwrightRepair, steer, step, supplyRate, toggleTack, turnAround, visibleRaft, waterBagGain } from './world/sailing.ts';
import { hasCheckpoint, importWorld, isCurrentWorld, loadCheckpoint, loadWorld, recoveryInfo, recoverWorld, resetWorld, saveClock, saveWorld, stageClockOnExit, stageWorldOnExit, syncSavedClock, withSaveLock } from './world/storage.ts';
import type { Phase, Place, Point, World } from './world/types.ts';
import { showGear } from './world/gear-hud.ts';
import { seaBrakeActive, tackAngle, tackProgress, windFor, windMotion } from './world/wind.ts';
import { hazardousPassageWarning, hazardousSeas } from './world/hazardous-seas.ts';

function showTack(w:World,wind:ReturnType<typeof windFor>,velocity:Point){
  const s=w.ship,v=s.voyage,toggle=button('tack-toggle'),readout=el('tack-readout');
  const available=s.phase==='sailing'&&s.region!==village;
  toggle.hidden=!available;
  toggle.disabled=!!trappedNet(s)||seaBrakeActive(s);
  toggle.setAttribute('aria-pressed',String(!!v.trim));
  const upwind=wind.bearing+Math.PI;
  toggle.classList.toggle('suggest',!v.trim&&wind.speed>=18&&Math.cos(s.heading-upwind)>.55);
  readout.hidden=!available||!v.trim;
  if(readout.hidden)return;
  const progress=tackProgress(s,wind);
  const direction=(heading:number)=>{
    const degrees=compassDegrees(heading);
    return compassName(degrees)+' '+degrees+'°';
  };
  write('tack-headings',direction(upwind-tackAngle)+' / '+direction(upwind+tackAngle));
  const wait=seaBrakeActive(s)?'定点抛锚中':toggle.disabled?'割网中':s.anchorUntil>v.ms?'逆风锚生效中':s.boostUntil>v.ms?'快帆生效中':v.turnabout?'掉头中':'';
  write('tack-state',wait||(progress===1?'已吃满风 · 注意换舷':progress?'稳住船头 '+Math.floor(progress*100)+'%':'对准一侧青弧 1 秒'));
  readout.style.setProperty('--trim',String(progress));
  const speed=velocity[0]*Math.cos(upwind)+velocity[1]*Math.sin(upwind);
  write('tack-speed',Math.abs(speed)<.05?'0.0':(speed>0?'+':'')+speed.toFixed(1));
  el('tack-speed').classList.toggle('reverse',speed<=-.05);
}
let storage:Storage|undefined;
try { storage=window.localStorage; } catch { /* A browser can deny access to the storage object itself. */ }
function readSession(store:Storage) {
  const world=loadWorld(store,()=>{storage=undefined;});
  return {world,checkpoint:hasCheckpoint(store,world)};
}
function startSession(savePoint:World,checkpoint=false){
  let world=structuredClone(savePoint);
  let pageActive=!document.hidden,lastHud=0,lastSave=performance.now();
  const clock=createFrameClock(lastSave);
  const ocean=el<HTMLCanvasElement>('ocean'),canvas=el<HTMLCanvasElement>('chart');
  const scene=el('scene');
  const hullDamage=createHullDamage(el<HTMLCanvasElement>('hull-damage'));
  const supplyWarning=createSupplyWarning(scene,storage);
  const whaleSong=createWhaleSong(storage);
  const instruments=createInstrumentMode(storage);
  const nightWatch=createNightWatch(act);
  const inletUI=createInletUI(act);
  const waveTrialUI=createWaveTrialUI(act,()=>{
    if(!world.ship.waveTrial?.depth)act(cancelWaveTrial);
    else confirmAction('撤下试航？','本趟尚未交付的测浪记录会丢失，已交付的成绩保留。',()=>act(cancelWaveTrial),'撤下试航');
  });
  const setFullscreenPlaying=enableFullscreen(document.documentElement,button('fullscreen'),el('display-message'));
  let screen:Screen='title';
  const renderTitle=createTitleMenu(openMenu,continueGame,beginGame);
  let renderer:ReturnType<typeof createWorldScene>|undefined,frameId:number|undefined;
  function draw(w:World){
    renderer??=createWorldScene(ocean,canvas);
    renderer(w);
  }
  const keys=new Set<string>();
  let pointerAngle:number|null=null;
  let cancelDrag:(()=>void)|undefined;
  let pendingSave:World|null=null;
  const phases:Record<Phase,string>={setup:'准备开始',port:'停港整备',sailing:'航行中',moored:'靠岸休息',ashore:'已上岛',paused:'已暂停',away:'已保存离开',lost:'邮船迷航'};
  const panel=dockControls(act);
  const voyageUI=createVoyageUI(act);
  const backpack=el<HTMLDialogElement>('backpack-dialog');
  const updateBackpack=backpackControls(act);
  const journal=createQuestJournal(act,confirmAction,receiveQuest);
  const chartList=el<HTMLDetailsElement>('quest-routes');
  const notebook=notebookControls(act,receiveQuest);
  const station=createStationPanel(showHud);
  const helmKeys=el<HTMLTextAreaElement>('helm-keys');
  const stationKeys=el<HTMLTextAreaElement>('station-keys');
  function focusGameKeys(){
    (station.isOpen()?stationKeys:helmKeys).focus({preventScroll:true});
  }
  const confirmation=el<HTMLDialogElement>('confirm-dialog');
  const passage=el<HTMLDialogElement>('passage-dialog');
  const departure=el<HTMLDialogElement>('departure-dialog');
  const questDialog=el<HTMLDialogElement>('quest-dialog');
  const coach=createPilotCoach(releaseHelm);
  const equipmentLessons=createEquipmentLessons(coach,rememberPilotLesson,departNow=>{
    if(departNow){act(startOrResume);return;}
    if(!world.progress.quests['main-first']){
      openStation(button('station-toggle'));
      button('quest-action').scrollIntoView({block:'nearest'});
    }
  },resetClock);
  const arrivalLessons=createArrivalLessons(coach,rememberPilotLesson,refresh);
  const updateContextTips=createContextTips(rememberPilotLesson);
  const consult=el<HTMLDialogElement>('pilot-dialog');
  const sailGuide=createSailGuide(performSailLesson);
  let briefingPending=false;
  let shownSettlement=world.ship.settlement;
  const achievements=createAchievementFeed(world,notice=>{
    write('award-title',notice?.title??'');
    write('award-detail',notice?.detail??'');
    el('achievement').hidden=!notice;
  });
  const atlas=createChartDialog(()=>world,()=>{persist();refresh();},resetClock);
  const mini=el<HTMLDetailsElement>('mini-map');
  const paintMini=createMiniChart(el<HTMLCanvasElement>('mini-chart'),button('mini-open'));
  mini.ontoggle=()=>{if(mini.open&&!mini.hidden)paintMini(world,true);};
  const training=practiceStation((mode,score)=>{
    world.progress.practice[mode]=Math.max(world.progress.practice[mode],score);
    persist();refresh();
  },resetClock);

  function resetClock(){clock.advance(performance.now());refresh();}
  function dismissDialogs(){
    for(const dialog of document.querySelectorAll<HTMLDialogElement>('dialog[open]'))dialog.close('cancel');
  }
  function saveStatus(text:string){
    for(const id of ['start-status','save-status']){
      el(id).hidden=!text;
      write(id,text);
    }
  }
  const saveFailure='未能写入本地存档，关闭前仍可从最近的港口或友岛继续。';
  function useSavePoint(point:World,hasManual:boolean){
    coach.close();
    hullDamage.clear();
    chartList.open=false;
    savePoint=point;world=structuredClone(point);
    checkpoint=hasManual;pendingSave=null;
  }
  function saveAction(action?:(store:Storage)=>void){
    const store=storage,expected=savePoint;
    if(!store){saveStatus(saveFailure);return;}
    void withSaveLock(()=>{
      // Discard callbacks queued by a view already replaced by a restore or reset.
      if(expected!==savePoint)return;
      if(!isCurrentWorld(store,savePoint)){
        const latest=readSession(store);
        useSavePoint(latest.world,latest.checkpoint);
        releaseHelm();
        dismissDialogs();
        if(screen!=='game'||world.ship.phase==='setup')screen='title';
        resetClock();
        saveStatus(storage?'另一标签页已更新航海日志。已载入最新进度，本次操作已取消。':saveFailure);
        return;
      }
      if(syncSavedClock(store,savePoint,world)&&screen==='game')voyageUI.times(world);
      action?.(store);
    }).catch(()=>saveStatus(saveFailure));
  }
  function persist(){
    if(!savePointName(world))return;
    // Keep the storage baseline on this object. A queued write must never follow the live ship to sea.
    Object.assign(savePoint,structuredClone(world));
    lastSave=performance.now();
    writeSavePoint();
  }
  function writeSavePoint(){
    pendingSave=savePoint;
    saveAction(store=>{
      const ok=saveWorld(store,savePoint);if(ok)pendingSave=null;
      saveStatus(ok?'':saveFailure);
    });
  }
  function persistClock(){
    const time=world.progress.playtime;
    const ashore=world.ship.phase==='ashore';
    if(!time||time.totalMs===savePoint.progress.playtime?.totalMs&&(!ashore||world.ship.berthMs===savePoint.ship.berthMs))return;
    lastSave=performance.now();
    savePoint.progress.playtime=structuredClone(time);
    if(!savePoint.progress.won)delete savePoint.progress.playtime.victoryMs;
    if(ashore)savePoint.ship.berthMs=world.ship.berthMs;
    if(!storage)return;
    if(pendingSave){writeSavePoint();return;}
    saveAction(store=>{if(!saveClock(store,savePoint))saveStatus(saveFailure);});
  }
  function releaseHelm(){
    cancelDrag?.();
    keys.clear();pointerAngle=null;
    steer(world,null);
  }
  function rememberPilotLesson(id:string){
    const seen=world.progress.pilotLessons;
    if(!seen||seen[id])return;
    seen[id]=true;
    (savePoint.progress.pilotLessons??={})[id]=true;
    if(id==='outfit'&&world.progress.pilotIntroPending==='outfit'){
      delete world.progress.pilotIntroPending;
      delete savePoint.progress.pilotIntroPending;
    }
    writeSavePoint();
  }
  function presentSailLesson(){
    const lesson=sailLessonDue(world);
    if(!lesson||coach.id||!pageActive||document.hidden||station.isOpen()||document.querySelector('dialog[open]'))return false;
    releaseHelm();
    sailGuide.open(lesson);
    return true;
  }
  function syncPilotLessons(){
    if(screen!=='game'||!pageActive||document.hidden||briefingPending||!world.progress.pilotLessons)return;
    if(document.querySelector('dialog[open]:not(#backpack-dialog,#atlas-dialog)'))return;
    const before=coach.id;
    if(!presentHarborTour(world,coach,persist)&&!atlas.isOpen()&&!presentArrivalLesson())equipmentLessons.sync(world);
    if(before!==coach.id){
      clock.advance(performance.now());
      showHud();
    }
  }
  function rememberSailLesson(next?:SailLesson){
    // Only the lesson follows the player back to the last save point. Ship and cargo stay at that checkpoint.
    if(next)world.progress.firstSailLesson=savePoint.progress.firstSailLesson=next;
    else{
      delete world.progress.firstSailLesson;
      delete savePoint.progress.firstSailLesson;
    }
    writeSavePoint();
  }
  function performSailLesson(lesson:SailLesson,code?:string){
    if(!pageActive||document.hidden||world.progress.firstSailLesson!==lesson||world.ship.phase!=='sailing')return;
    if(lesson==='rescue'&&!rescue(world))return;
    clock.advance(performance.now());
    sailGuide.close();
    focusGameKeys();
    if(lesson==='helm'){
      if(code==='ArrowRight')keys.add(code);
      steer(world,0);
      rememberSailLesson('rescue');
    }else rememberSailLesson();
    refresh();
  }
  function tick(now:number){
    const dt=clock.advance(now);
    if(screen!=='game'||!pageActive||document.hidden)return;
    if(!training.isOpen()){
      const t=world.progress.playtime,previous=t?.totalMs??0;
      const chapter=mainChapters.findIndex(q=>world.progress.quests[q.id]!=='claimed');
      addPlaytime(world,dt,chapter);
      if(Math.floor((world.progress.playtime?.totalMs??0)/1000)!==Math.floor(previous/1000)&&station.isOpen()&&!el('pane-guide').hidden)
        voyageUI.times(world);
    }
    simulate(dt);
    if(now-lastSave>=2500)persistClock();
  }
  function simulate(dt:number){
    if(atlas.isOpen()||backpack.open||confirmation.open||passage.open||departure.open||questDialog.open||coach.id||consult.open||sailGuide.isOpen())return;
    if(training.isOpen()){training.tick(dt);return;}
    achievements.tick(dt);
    const {phase,region}=world.ship;
    if(phase==='sailing'&&station.isOpen())return;
    const won=world.progress.won,knownPlaces=world.progress.charts[region]?.places.length;
    const waves=world.ship.voyage.headSea;
    const sightingsBefore=world.progress.sightings.length;
    const aidsBefore=world.progress.aids.length;
    const anchored=seaBrakeActive(world.ship);
    step(world,dt);
    if(anchored&&!seaBrakeActive(world.ship)&&world.ship.phase==='sailing')applyHelm();
    recordSkillAward(world,aidsBefore);
    if(phase!==world.ship.phase||region!==world.ship.region||waves!==world.ship.voyage.headSea||won!==world.progress.won||sightingsBefore!==world.progress.sightings.length){
      if(phase!==world.ship.phase)releaseHelm();
      persist();refresh();
    }else{
      // A newly charted mouth changes the island signal task before the ship crosses it.
      if(phase==='sailing'&&knownPlaces!==world.progress.charts[region]?.places.length)journal(world);
    }
  }
  // Advancing to an input event can itself dock the ship or open a lesson.
  // Apply the command only while the controls the player acted on still own it.
  function advanceToInput(){
    if(passage.open)return false;
    const phase=world.ship.phase,lesson=coach.id,firstSail=sailGuide.isOpen();
    tick(performance.now());
    syncPilotLessons();
    return world.ship.phase===phase&&coach.id===lesson&&sailGuide.isOpen()===firstSail;
  }
  function act(command:(w:World)=>unknown){
    if(screen!=='game'||!advanceToInput())return;
    const phase=world.ship.phase;
    const aidsBefore=world.progress.aids.length;
    command(world);
    recordSkillAward(world,aidsBefore);
    if(phase!==world.ship.phase)releaseHelm();
    persist();refresh();
    if(coach.id?.startsWith('equip-')||world.progress.pilotNewSkill)syncPilotLessons();
  }
  function useGear(slot:ShipSlot){
    act(w=>{
      const anchored=seaBrakeActive(w.ship);
      if(!cast(w,slot))return;
      if(anchored&&!seaBrakeActive(w.ship))applyHelm();
      // Return Space to the helm after the player chose a beacon in the station panel.
      if(w.ship.loadout[slot]==='bearing')helmKeys.focus({preventScroll:true});
    });
  }
  function currentIsland():Place|undefined{
    const s=world.ship;
    return regions[s.region].places.find(p=>p.id===s.berth&&p.kind==='island');
  }
  function startOrResume(w:World){
    const s=w.ship;
    switch(s.phase){
      case 'port': persist();depart(w);break;
      case 'sailing': flash(w);break;
      case 'moored': castOff(w);break;
      case 'ashore': persist();board(w);break;
      case 'paused':case 'away': s.phase=s.resume;s.message=s.phase==='moored'?'继续停泊等风。':'已从原船位继续航行。';break;
      case 'lost': recover(w);break;
    }
  }
  function pause(w:World){
    const s=w.ship;
    if(s.phase==='paused'){startOrResume(w);return;}
    if(s.phase==='sailing'||s.phase==='moored'){
      s.resume=s.phase;s.phase='paused';s.helm=null;
    }
  }
  function showMenu(page:MenuPage){
    coach.close();
    if(screen==='game'){persistClock();world=structuredClone(savePoint);}
    screen=page;
    resetClock();
  }
  function openMenu(page:MenuPage){
    if(screen!=='game'){showMenu(page);return;}
    if(!advanceToInput())return;
    releaseHelm();
    if(savePointName(world)){showMenu(page);return;}
    const destination=savePointName(savePoint);
    confirmAction('放弃本段航程？','上次存档点是「'+destination+'」。离开那里后获得的物品、救援记录、海图和任务进度都会回退。取消可留在原处继续游戏。',
      ()=>showMenu(page),page==='title'?'放弃并返回主界面':'放弃并选择新游戏');
  }
  function enterGame(){
    screen='game';
    resetClock();
  }
  button('save-manager').onclick=()=>{
    function open(){
      if(screen==='title'&&!document.querySelector('dialog[open]'))openSaveManager(savePoint,!!storage,confirmImport);
    }
    if(storage)saveAction(open);
    else open();
  };
  function confirmImport(raw:string,summary:string){
    const warning=recoveryInfo(savePoint)?'将保留损坏的原始记录，并替换本地备份和旧友岛档。':
      savePointName(savePoint)?'将替换本地存档、备份和旧友岛档。若要保留原进度，请先取消并导出存档。':'导入后可在主界面继续游戏。';
    confirmAction('导入存档？',summary+'。'+warning,()=>{
      saveAction(store=>{
        if(screen!=='title')return;
        const imported=importWorld(store,savePoint,raw);
        if(!imported){saveStatus('导入失败，原存档未被替换。请检查本地存储空间。');return;}
        useSavePoint(imported,false);
        saveStatus('已导入「'+savePointName(imported)+'」的存档。');
        refresh();
        button('continue-game').focus({preventScroll:true});
      });
    },'确认导入');
  }
  function continueGame(){
    const recovery=recoveryInfo(savePoint);
    if(recovery){
      if(!recovery.source||confirmation.open)return;
      const label=recovery.source==='backup'?'恢复备份':'恢复旧友岛档';
      confirmAction(label,'先保留无法读取的原始存档，再从「'+recovery.place+'」恢复船况、背包和任务进度。',()=>{
        saveAction(store=>{
          if(screen!=='title')return;
          const restored=recoverWorld(store,savePoint);
          if(!restored){saveStatus('恢复失败，原始存档仍已保留。请检查本地存储空间。');return;}
          useSavePoint(restored,hasCheckpoint(store,restored));
          saveStatus('');enterGame();
        });
      },label);
      return;
    }
    function resume(){
      if(screen!=='title'||world.ship.phase==='setup')return;
      enterGame();
    }
    if(storage)saveAction(resume);
    else resume();
  }
  function beginGame(difficulty:Difficulty){
    if(screen!=='difficulty'||confirmation.open)return;
    const recovery=recoveryInfo(savePoint);
    if(!recovery&&startGame(world,difficulty)){
      persist();
      enterGame();
      return;
    }
    const warning=recovery?'会保留无法读取的原始存档，并替换当前备份和旧友岛档。':'当前游戏的存档、装备和任务进度将被替换。';
    confirmAction('开始新游戏','以「'+difficulties[difficulty].name+'」难度从西湾邮埠重新启航？'+warning,()=>{
      if(!storage){
        useSavePoint(newWorld(difficulty),false);
        enterGame();
        return;
      }
      saveAction(store=>{
        if(screen!=='difficulty')return;
        const fresh=resetWorld(store,savePoint,difficulty);
        if(!fresh){saveStatus(recovery?'未能开始新游戏，原始存档仍已保留。请检查本地存储空间。':'未能保存新游戏，当前进度仍可继续。');return;}
        useSavePoint(fresh,false);
        saveStatus('');enterGame();
      });
    });
  }
  function showAtlas(){
    if(backpack.open||training.isOpen()||confirmation.open||departure.open)return;
    if(atlas.isOpen()){atlas.close();return;}
    if(!advanceToInput())return;
    releaseHelm();atlas.open();syncPilotLessons();showHud();
  }
  function toggleBackpack(){
    if(backpack.open){backpack.close();return;}
    if(screen!=='game'||atlas.isOpen()||training.isOpen()||confirmation.open||departure.open)return;
    if(!advanceToInput())return;
    releaseHelm();updateBackpack(world);
    backpack.showModal();el('backpack-body').scrollTop=0;syncPilotLessons();showHud();
  }
  function openStation(from:HTMLElement,quest=false){
    if(!advanceToInput())return;
    voyageUI.log(world);
    notebook(world);
    journal(world);
    releaseHelm();station.open(from,quest);syncPilotLessons();showHud();
  }
  function closeStation(fromShortcut=false){
    const returnToHelm=fromShortcut||document.activeElement===stationKeys;
    if(!advanceToInput())return;
    station.close(returnToHelm?helmKeys:undefined);syncPilotLessons();showHud();
  }
  function toggleStation(fromShortcut=false){
    if(station.isOpen())closeStation(fromShortcut);
    else openStation(button('station-toggle'));
  }
  function suspend(){
    if(!pageActive)return;
    tick(performance.now());pageActive=false;arrivalLessons.suspend();
    if(screen!=='game')return;
    releaseHelm();
    if(world.ship.phase==='sailing'&&!sailGuide.isOpen()&&!coach.id&&!consult.open)pause(world);
    persistClock();
    refresh();
  }
  function foreground(){
    if(document.hidden)return;
    if(!pageActive&&screen==='game'&&storage)saveAction();
    pageActive=true;resetClock();
  }

  // Nominal chart distances from port to port, including the call at the beacon.
  const longPassages:Record<string,{direction:string;distance:number;clue:string}>={
    深水渡:{direction:'向东',distance:9180,clue:'守灯人说，望星灯外的两只星标能指引船只找到淡水。'},
    避礁埠:{direction:'向东',distance:9720,clue:'老舵手进归帆灯湾会看礁尖的红桩，那里有条近路。'},
    外环埠:{direction:'向北',distance:10260,clue:'环礁船工说，月轮灯下的弯浪能载船走一段。'},
  };
  function instructions(){
    const s=world.ship;
    switch(s.phase){
      case 'setup': return '';
      case 'port': {
        const crossing=longPassages[s.lastPort];
        if(crossing){
          const capacity=shipLimit(world,'supplies'),speed=cruisingSpeed(world.progress);
          const prep=capacity===36?'可在「港口整备」查看防潮粮柜的图页来源。':'';
          const spareSail=s.inventory.sailfish>0&&!s.loadout.includes('sailfish')?'出港前可按 B 装快帆，留给长直航或逆风段。':'';
          return '航程牌　'+crossing.direction+'进湾点灯，再到对岸港口。按本船常速 '+speed+' 单位/秒，全程约 '+sailingTime(crossing.distance/speed)+'。风向、海流和旗鱼快帆会改变航时。满仓空载沿线可航 '+capacity/6+' 分钟，载客或偏航会加快消耗。'+prep+spareSail+crossing.clue;
        }
        if(s.lastPort===startPort){
          const outfit=world.progress.lights['湾口灯']?'':s.loadout.includes('turtle')?
            '已装龟甲护板。看到哨岛预警时可展开，挡下一轮炮火。':
            s.inventory.turtle?'首航可按 B 装龟甲护板挡炮，另一槽装快帆或自动巡航。':
            '接近哨岛前可用旗鱼快帆保持航速。';
          return outfit+'沿航线向东，救生圈旁按 E 接人。'+westBayHint(world);
        }
        if(s.lastPort==='引航港')return world.progress.quests['main-first']==='claimed'?'向东穿过引航水道，进入潮门湾。也可以向西折返湾口灯。':'在港务所交付「湾口试航」，即可驶入外海，并取得潮门湾小地图。';
        if(s.lastPort==='潮门港')return '北去风口渡，东南去南帆港。向南到青帆集可交接乘客、投递邮件和购买补给。';
        if(s.lastPort==='北汊口'&&world.progress.lights['北风灯'])return '去潮门湾东航道可走白桩水道。先向南驶离石堤，再向西找北风灯。循白桩到浪口，通潮时穿过。';
        return '可在本港整备，或沿航线驶往其他港池和海峡。';
      }
      case 'sailing':
        if(s.region===village&&!world.progress.tutorial)return '沿主航线向东，救生圈旁按 E 接人。'+westBayHint(world);
        return '沿航线寻找港池和航口。靠近浮标可发信，靠近友岛可以停泊。';
      case 'ashore': return '登岛会自动存档。在这里可以交接乘客、投递邮务或补给。';
      case 'moored': return currentIsland()?'按 E 登上友岛即可存档，也可以留在船上等风。':'船已系稳，可以在这里等风。';
      case 'paused':case 'away': return '继续游戏可回到原船位。返回主界面将回到上次存档点。';
      case 'lost': return '救援船会送你返回上次停靠的正式港，免费修复船体并补满本级补给。';
    }
  }
  function refresh(){
    const s=world.ship,p=s.phase,port=p==='port',ashore=p==='ashore',sailing=p==='sailing',moored=p==='moored';
    const wasAtStart=scene.hidden;
    const phaseChanged=scene.dataset.phase!==p;
    scene.hidden=screen!=='game';
    setFullscreenPlaying(!scene.hidden);
    renderTitle(screen,savePoint);
    if(scene.hidden){
      hullDamage.clear();
      supplyWarning.clear();
      whaleSong();
      if(frameId!==undefined)cancelAnimationFrame(frameId);
      frameId=undefined;
      return;
    }
    if(frameId===undefined)frameId=requestAnimationFrame(frame);
    const postcard=port||ashore;
    scene.dataset.phase=p;
    el('deck-tools').hidden=!(sailing||moored);
    const missing=missingChartQuest(world.progress,s.region);
    mini.hidden=el('deck-tools').hidden||!!missing;
    el('chart-needed').hidden=el('deck-tools').hidden||!missing;
    if(missing)write('chart-needed','目视航行 · '+missingChartHint(world.progress,missing));
    el('postcard').hidden=el('port-caption').hidden=!postcard;
    ocean.hidden=canvas.hidden=postcard;
    const warning=p==='paused'&&pendingPassage(world);
    if(warning&&!passage.open){
      write('passage-title',warning.title);
      write('passage-warning',warning.detail);
      passage.showModal();
    }
    el('overlay').hidden=!!warning||!['paused','away','lost'].includes(p);
    write('overlay-title',p==='lost'?'邮船迷航':'航行暂停');
    const nearBarrier=p==='paused'&&destinationRoute(world.progress,s)?.status==='clearing';
    write('overlay-text',p==='lost'?s.message:nearBarrier?'已在封港礁前暂停。按 P 继续。'+reefInstructions(world):
      '航行、补给和风浪已暂停。继续可返回原船位。');
    el('loss-review').hidden=p!=='lost';
    if(p==='lost'){
      const review=lossReview(world);
      write('loss-route',review.route);
      write('loss-track','航时 '+clockText(review.duration)+'　·　航程 '+review.distance+' 单位　·　救起 '+review.rescued+' 人　·　点亮 '+review.lights+' 座');
      write('loss-food',review.food);
      write('loss-damage',review.damage);
      write('loss-tip',review.tip);
    }
    if(postcard){
      const region=regions[s.region];
      const berth=region.places.find(place=>place.id===s.berth)!;
      el('postcard').dataset.berth=berth.id;
      write('port-context',region.group===s.region?s.region:region.group+' ／ '+s.region);
      write('port-name',berth.name);
      write('port-landmark',berth.landmark??'');
    }
    const hazard=hazardousSeas[s.region];
    write('map-title',s.region+(hazard?' · '+hazard.label:''));
    const heading=port?'港务所':ashore?'岛上服务':moored?'停泊休息':p==='away'?'续航记录':p==='lost'?'迷航救援':'引航台';
    const briefing=[instructions()];
    if(hazard&&(sailing||moored||postcard))briefing.push(hazard.advice);
    const spare=passageSpare(world);
    if(spare)briefing.push('按 B 打开背包，可在这里补领'+gear[spare].name+'。');
    if(port){
      const known=world.progress.charts[s.region]?.places??[];
      for(const exit of regions[s.region].exits){
        if(!known.includes('航口/'+exit.id))continue;
        const warning=hazardousPassageWarning(world,exit.to);
        if(warning)briefing.push(exit.id+'航口通往'+warning);
      }
    }
    write('panel-heading',heading);write('brief',briefing.join('　'));
    el('helm-box').hidden=!sailing;
    el('helm-hint').hidden=!sailing;
    el('sailing-readings').hidden=ashore||port&&!s.settlement;
    button('land').hidden=!moored||!currentIsland();
    button('island-deliver').hidden=!ashore;
    button('pause').hidden=!(moored||sailing);
    const here=savePointName(world);
    write('save-location',here?'存档点 · '+here:'上次存档点 · '+savePointName(savePoint));
    button('leave').title=here?'保存并返回主界面':'放弃本段航程，回到最近的存档点';
    el('restore').hidden=!checkpoint||!here;
    button('action').hidden=!!warning;button('action').disabled=false;
    if(port&&s.settlement&&s.settlement!==shownSettlement)el<HTMLDetailsElement>('port-record').open=true;
    shownSettlement=s.settlement;
    achievements.sync(world);
    write('action',port?'解缆出航':ashore?'返回船上':moored?'离岸续航':p==='lost'?'返回'+s.lastPort:p==='sailing'?'点灯（空格）':s.resume==='moored'?'继续停泊':'继续航行');
    panel(world);
    if(backpack.open)updateBackpack(world);
    journal(world);
    voyageUI.panel(world);
    notebook(world);
    station.sync(world,heading);
    if(!mini.hidden&&mini.open)paintMini(world,true);
    if(wasAtStart||(phaseChanged&&(sailing||postcard)&&pageActive&&!document.querySelector('dialog[open]')))focusGameKeys();
    if(p==='lost'&&savePoint.progress.firstSailLesson)rememberSailLesson();
    if(sailing)presentSailLesson();
    showHud();
    if(!postcard)draw(world);
    if(port&&s.berth===startPort&&world.progress.pilotIntroPending===true&&!world.progress.tutorial&&!questDialog.open){
      const expected=world;
      showPilotIntro(skip=>{
        if(world!==expected||screen!=='game')return;
        const progress=world.progress;
        if(skip){
          delete progress.pilotIntroPending;
          delete progress.pilotLessons;
          delete progress.firstSailLesson;
          delete progress.pilotNewSkill;
        }else progress.pilotIntroPending='station';
        persist();
        refresh();
        if(skip)openStation(button('station-toggle'),true);
      });
    }
    syncPilotLessons();
  }
  let speedSample:{at:number;speed:number}|undefined;
  function showNeedle(){
    el('needle').style.left=50+beaconOffset(world.ship.voyage.ms)/40+'%';
  }
  function showHud(){
    const s=world.ship,r=regions[s.region],p=s.phase,sailing=p==='sailing',v=s.voyage;
    hullDamage.sync(s);
    if(!mini.hidden&&mini.open)paintMini(world);
    const wind=windFor(world),weather=conditions[wind.type],anchored=s.anchorUntil>v.ms;
    const moored=p==='moored'||p==='ashore';
    const reading=sailing&&(station.isOpen()||backpack.open);
    const stormPort=p==='port'&&hazardousSeas[s.region]?.kind==='storm';
    write('phase',sailGuide.isOpen()||coach.id?'教学暂停':reading||consult.open?'查阅中':phases[p]);
    scene.dataset.weather=p==='port'&&!stormPort?'clear':wind.type;
    const localLamp=waterLamp(r,s.point);
    scene.dataset.waterLight=localLamp&&world.progress.lights[localLamp.id]?'lit':'dark';
    const impact=v.reefImpact;
    const showImpact=!!impact&&sailing&&v.ms-impact.at<3500;
    el('reef-impact').hidden=!showImpact;
    write('reef-impact-title',showImpact?reefImpactTitle(impact.lit):'');
    write('reef-impact-damage',showImpact?'船体损失 '+impact.damage+' 点':'');
    scene.style.setProperty('--wind-bearing',wind.heading+'deg');
    const interrupted=!pageActive||document.hidden||atlas.isOpen()||backpack.open||confirmation.open||questDialog.open||departure.open||coach.id!==undefined||consult.open||sailGuide.isOpen()||reading;
    scene.classList.toggle('weather-paused',interrupted||!(sailing||moored||stormPort));
    const warnSupplies=sailing&&!interrupted&&s.supplies>0&&s.supplies<=lowSupplies;
    if(!warnSupplies)supplyWarning.clear();
    whaleSong(sailing&&!interrupted?s:undefined);
    const compass=el('wind-compass');
    compass.hidden=p==='port'||p==='ashore'||p==='away';
    if(!compass.hidden){
      write('weather-label',weather.name+' · 风速 '+wind.speed);
      const degrees=Math.round(wind.heading)%360;
      write('wind-heading','风吹向'+compassName(degrees)+' '+degrees+'°');
      const windEffect=sailing?(seaBrakeActive(s)?'定点抛锚 · 已停稳':anchored?'逆风锚稳船 · 剩 '+Math.ceil((s.anchorUntil-v.ms)/1000)+' 秒':relativeWindLabel(wind.bearing-s.heading)):
        moored?'船已系泊':p==='lost'?'迷航时风况':'风况已暂停';
      const band=wind.band;
      const bandLabel=band?(band.turning?' · 风带交界转向':' · 风带 '+band.number+'/'+band.total):'';
      write('wind-effect',windEffect+bandLabel);
    }
    const seats=shipLimit(world,'berths'),passengers=passengerCount(s);
    write('hp',s.hp+'/'+shipLimit(world,'hull'));
    write('aboard',v.towedSurvivor?'舱内 '+s.aboard+' 人 · 拖艇 1 人':s.aboard+'/'+seats);
    write('supplies',s.supplies+'/'+shipLimit(world,'supplies'));write('coins',String(s.coins));
    write('location',p==='moored'?'停泊 · '+(s.berth?.includes('/岸/')?'中立岛岸':s.berth??s.region):
      difficulties[s.difficulty].name+' · '+v.score+' 分 · 已交接 '+v.delivered+' 人');
    write('counts',counts(world.progress));
    const victory=victoryRecord(world.progress);
    el('victory').hidden=!victory;
    if(victory){write('victory-title',victory.title);write('victory-detail',victory.detail);}
    write('feedback',p==='lost'?'返回'+s.lastPort+'后免费修船、补满补给。已亮航标和已测海图保留。':s.message);
    const mail=mailCourse(world);
    el('mail-course').hidden=!mail||!['sailing','moored','paused'].includes(p);
    write('mail-course',mail);
    const track=destinationBearing(world.progress,s);
    const route=track?destinationRoute(world.progress,s):undefined;
    const budget=route?.legs?routeProjection(world,route.legs):undefined;
    const projection=budget?.hud??(route?.direction?'航路尚未测通':'');
    const guide=track||firstHelmAdvice(world)||(sailing&&s.region===village&&!world.progress.tutorial&&v.keeper?.stage!=='aboard'?'引航港在东面 →':'');
    el('destination-compass').hidden=!guide||!['sailing','moored','paused'].includes(p);
    el('destination-compass').toggleAttribute('data-shortage',!!budget?.shortage);
    write('destination-compass',guide+(projection?'\n'+projection:''));
    const tipsBlocked=!pageActive||document.hidden||!!coach.id||!!document.querySelector('dialog[open]')||!el('achievement').hidden;
    voyageUI.sailing(world);
    nightWatch(world);
    waveTrialUI(world);
    const inletContact=inletUI(world);
    if(!sailing){
      instruments();
      el('turn-around').hidden=el('tack-toggle').hidden=el('tack-readout').hidden=true;
      speedSample=undefined;
      updateContextTips(world,tipsBlocked,{stationOpen:station.isOpen(),overview:!el('pane-overview').hidden,island:currentIsland()});
      el('alert').hidden=el('instruments').hidden=el('rescue-offer').hidden=button('moor').hidden=true;
      el('danger-cue').hidden=el('alert-details').hidden=true;
      el('passage-cue').hidden=el('lamp-water').hidden=true;
      el('fitted-gear').hidden=el('bearing-field').hidden=true;
      write('bearing-output','');
      return;
    }
    function readyShortcut(id:Gear) {
      const slot=s.loadout.indexOf(id);
      return slot>=0&&!gearMotionBlock(s,id)&&gearCooldownSeconds(s,id)===0?gear[id].name+' Shift+'+(slot+1):'';
    }
    const offCourse=offRoute(r,s.point,world.progress.lights);
    const waves=headSea(s),extra=headSeaRate(s),reserve=Math.max(0,s.supplies-s.used);
    const guidance=waves&&headSeaGuidance(world,waves,offCourse),short=guidance?.short;
    const endurance=(people:number)=>{
      const rate=supplyRate(people,offCourse)/10;
      const seconds=reserve/(rate+extra);
      if(!waves||!v.velocity||!extra)return seconds;
      // A straight run may clear the waves before the hold empties.
      const [nx,ny]=waves.mouth.normal;
      const inward=-nx*v.velocity[0]-ny*v.velocity[1];
      if(inward<=0||inward*seconds<=waves.remaining)return seconds;
      return (reserve-extra*waves.remaining/inward)/rate;
    };
    write('ration-rate',(offCourse?'偏航':'沿线')+(waves?' · 基础耗粮 ':' · 补给 ')+supplyRate(passengers,offCourse)+' 点 / 10 秒');
    el('head-sea').hidden=!waves;
    if(guidance){
      el('head-sea').toggleAttribute('data-shortage',guidance.short);
      write('head-sea',guidance.text);
    }
    const full=s.aboard>=seats,whistle=full?'':readyShortcut('dolphin');
    const closeRaft=nearbyRaft(world),visible=closeRaft??visibleRaft(world);
    const shipwright=visible&&isShipwright(visible);
    const specialty=visible&&passengerPreview(world,visible);
    const raft=inletContact?undefined:closeRaft??(shipwright||whistle||specialty?visible:undefined);
    el('rescue-offer').hidden=!raft;
    if(raft){
      write('rescue-title',shipwright||specialty?(specialty?.name??raft.name)+' · '+compassName(bearingDegrees(s.point,raft.point))+' '+Math.round(distance(s.point,raft.point))+' 单位':
        raft===keeperRaft(world)?'有人举灯求救':'遇险者求救');
      button('rescue').disabled=full||!closeRaft;
      const rescueSlot=s.loadout.indexOf('rescueBoat');
      const canTow=rescueSlot>=0&&!v.towedSurvivor;
      const fullHint=canTow?'救援舱已满。靠近至 '+actionRadius+' 单位，按 Shift+'+(rescueSlot+1)+' 放艇救人。':'救援舱已满。交接后可回来接人。';
      if(shipwright||specialty){
        const repair=shipwrightRepair(world);
        const range=(n:number)=>sailingTime(endurance(n));
        const approach=full?fullHint:closeRaft?'按 E 接人。':actionRadius+' 单位内按 E'+(whistle?'，或用'+whistle+' 后按 E。':'。');
        const estimate=full&&!canTow?'':'预计续航 '+range(passengers)+' → '+range(passengers+1)+'。';
        write('rescue-terms',(specialty?specialty.detail+'。':repair?'可修复 '+repair+' 点船体。':'船体完好。')+estimate+'\n'+approach);
      }else write('rescue-terms',full?fullHint:!closeRaft?'可用'+whistle+'，再按 E 从视野内接人。':
        '也可稍后回来。接人后每 10 秒耗 '+supplyRate(passengers+1,offCourse)+' 点补给。送到灯塔、友岛或正式港可得 '+deliveryRewardText(1)+'。');
    }
    const cue=passageCue(world),snag=trappedNet(s);
    const hook=readyShortcut('grapple'),catchable=hook?grappleTarget(world):undefined;
    const card=el('passage-cue');
    card.hidden=!cue&&!catchable;
    const event=cue?.event??catchable?.event;
    if(event){
      const kind=event.kind,info=passageCatalog[kind];
      card.dataset.family=info.family;
      card.classList.toggle('has-page',!!findPage(world,event));
      const direction=(kind==='cargo'||kind==='fisher')&&!cue?.ready?' · '+compassName(bearingDegrees(s.point,event.point)):'';
      write('passage-name',event.net?.hit?'船底挂网':info.name+direction);
      let detail=passageDetail(world,event);
      const refill=cue?.refill??catchable?.refill??0;
      const holdFull=kind==='supplyBarrel'&&refill===0;
      if(kind==='supplyBarrel'){
        detail+=holdFull?' 补给已满，桶漂走前仍可回来。':' 现在可补 '+refill+' 点。';
      }
      if(catchable&&(!cue?.ready||catchable.event!==event))detail+='\n'+hook+' · '+passageCatalog[catchable.event.kind].name+' '+Math.round(catchable.gap)+' 单位';
      else if(info.family==='find'&&!cue?.ready&&!holdFull)detail+=' '+findRadius+' 单位内按 F。';
      write('passage-detail',detail);
      button('passage-use').hidden=!cue?.ready;
      if(info.family==='find')write('passage-action',info.action);
    }
    const lamp=nearbyBeacon(world),already=lamp&&world.progress.lights[lamp.id],rules=beaconWindow(s);
    const practice=!!already&&!passengers&&canRecalibrate(world);
    const recalibrate=practice&&seaBrakeActive(s);
    const chargeRequired=!!lamp&&needsBeaconCharge(world,lamp.id),ray=readyShortcut('ray');
    const reefLanding=lamp?.id===reefBeacon&&!already;
    const affected=lamp&&!already?outpostsClearedBy(world.progress,lamp.id):[];
    const lesson=lamp&&!already?chapterLampCue(world,lamp.id,affected):'';
    const waterCue=lesson||(practice?(recalibrate?'绿区按空格复校，仅计入稳船点灯挑战。':'发动定点抛锚，可复校此灯完成稳船点灯挑战。'):'')||
      lampWaterCue(world)||(affected.length?'点亮此灯，'+affected.join('、')+'的黑帆前哨转为中立。':'');
    el('lamp-water').ariaLive=s.region===village?'polite':'off';
    el('lamp-water').hidden=!waterCue;write('lamp-water',waterCue);
    const motion=windMotion(s,wind);
    showTack(world,wind,motion.velocity);
    const ground=Number(motion.speed.toFixed(2)),moving=ground>0;
    const bow=compassDegrees(s.heading);
    const course=compassDegrees(Math.atan2(motion.velocity[1],motion.velocity[0]));
    const offset=moving?(course-bow+540)%360-180:0;
    const angle=Math.abs(offset),reverse=angle>90;
    const slip=angle&&angle<180?(offset>0?'右偏 ':'左偏 ')+angle+'°':'';
    write('heading','船头 '+String(bow).padStart(3,'0')+'°');
    write('ground-course','航迹 '+(moving?String(course).padStart(3,'0')+'°':'—'));
    write('drift-angle',[reverse?'倒退':'',slip].filter(Boolean).join(' · '));
    el('drift-angle').classList.toggle('reverse',reverse);
    // Refreshes without sailing time (menus and key events) are not speed samples.
    if(!speedSample||v.ms!==speedSample.at||ground!==speedSample.speed){
      const delta=speedSample?ground-speedSample.speed:0;
      write('speed-trend',!moving?'静止':!speedSample?'':delta>0?'加速':delta<0?'减速':'稳速');
      el('speed-trend').classList.toggle('slowing',delta<0);
      speedSample={at:v.ms,speed:ground};
    }
    const boosted=s.boostUntil>v.ms;
    const stopped=seaBrakeActive(s);
    write('helm-hint',stopped?'再次发动定点抛锚可提前收锚':snag?'船员正在割网 · 补给照常消耗':'按住方向键或拖舵 · 从零到满帆 '+(boosted?accelerationSeconds.sailfish:accelerationSeconds.cruise)+' 秒');
    let mode='随风漂航';
    if(snag)mode='挂网 · '+Math.ceil((snag.expiresAt-v.ms)/1000)+' 秒后脱困';
    else if(stopped)mode='定点抛锚 · '+Math.ceil((v.seaBrakeUntil!-v.ms)/1000)+' 秒后收锚';
    else if(v.turnabout)mode='收帆掉头';
    else if(s.cruise)mode='自动巡航';
    else if(s.helm!==null)mode='手动掌舵';
    else if(motion.coasting)mode='松舵 · 惯性滑行';
    else if(wind.current)mode='随流漂航';
    else if(anchored)mode='逆风锚稳船';
    if(motion.blocked&&!snag)mode+=' · 贴岸受阻';
    if(boosted&&!snag&&!stopped){
      const sail=s.cruise||s.helm!==null?'快帆上限 ×'+fastSail.multiplier:'快帆待掌舵';
      mode+=' · '+sail+'（'+Math.ceil((s.boostUntil-v.ms)/1000)+' 秒）';
    }
    if(wind.linked)mode+=' · 联灯航道';
    write('steering-mode',mode);
    write('ground-speed',ground.toFixed(2));write('full-speed',motion.topSpeed.toFixed(2));
    el('helm-bow').style.transform='rotate('+s.heading+'rad)';
    const water=starWaterOffer(world);
    write('action',water?water.label+(water.amount?'（空格）':''):recalibrate?'复校航标（空格）':already?(passengers?'交接 '+passengers+' 人（空格）':'航标已亮 · 空舱'):
      reefLanding?(s.shield?'贴礁校灯（空格）':'双帆灯待护板'):chargeRequired?'帆羽灯待蓄能':'点灯（空格）');
    const primary=button('action');primary.hidden=!lamp&&!water;primary.disabled=water?!water.amount:!!already&&!passengers&&!recalibrate;
    el('instruments').hidden=!lamp||!!already&&!recalibrate||coach.id==='bay-lamp';
    if(coach.id==='bay-lamp')primary.hidden=true;
    if(lamp&&(!already||recalibrate)){
      write('target',lamp.name+(recalibrate?' · 复校':s.charge?' · 已蓄能':''));
      let timing='绿区按空格';
      if(reefLanding&&!s.shield){
        const wait=gearCooldownSeconds(s,'turtle');
        timing=!s.loadout.includes('turtle')?'先装配龟甲护板':
          wait?'龟甲护板冷却 '+wait+' 秒':'先用'+readyShortcut('turtle');
      }else if(chargeRequired)timing=ray?'先用'+ray:'先装配电鳐蓄能灯';
      write('signal-timing',timing);
      el('zone').style.width=rules.window/20+'%';el('center').style.width=rules.perfect/20+'%';
      showNeedle();
    }
    const shore=nearbyShore(world);
    button('moor').hidden=!shore;
    if(shore){
      const hostile=hostileShore(world,shore);
      const blocked=shore.id===harborReef.port&&!harborReefOpen(world.progress);
      button('moor').disabled=blocked;
      write('moor',blocked?'浪齿埠 · 需清礁':shore.kind==='island'?'友岛 · 靠泊'+shore.name:shore.kind==='port'?'驶入'+shore.name:hostile?'敌岛 · 登岸将迷航':'中立岸 · 靠岸 −2');
    }
    if(warnSupplies){
      const waterBag=s.inventory.waterBag&&readyShortcut('waterBag');
      const help=waves?'逆浪中无法补给。'+(guidance?.returning?'沿原路返回'+waves.mouth.id+'航口。':short?'可调头返回'+waves.mouth.id+'航口。':'尽量直线驶出浪区。'):
        cue?.ready&&cue.event.kind==='supplyBarrel'?'按 F 打捞白带补给桶，补给 +'+cue.refill:
        waterBag?waterBag+' 可补 '+waterBagGain(world)+' 点':'找白带补给桶，靠近按 F 打捞，或回正式港补满';
      supplyWarning.show(s.supplies,endurance(passengers),help);
    }
    const alerts=seaAlerts(world,{wind,ready:readyShortcut,offCourse,unlit:already?undefined:lamp});
    instruments(v,alerts.warning||alerts.busy||alerts.critical||offCourse||!!waves||s.supplies<=lowSupplies||
      showImpact||wind.type==='storm'||reverse||motion.blocked||!!v.trim||!!v.turnabout||!!snag||
      !!event&&passageCatalog[event.kind].family==='hazard');
    el('danger-cue').hidden=interrupted||!alerts.action;
    write('danger-time',alerts.time);
    write('danger-action',alerts.action);
    el('alert').hidden=!alerts.summary;
    el('alert').toggleAttribute('data-critical',alerts.critical);
    button('alert-open').hidden=!!coach.id;
    write('alert-summary',alerts.summary);
    el('alert-details').hidden=!alerts.report;
    if(station.isOpen())write('alert-report',alerts.report);
    showGear(world,wind.calmSpeed);
    const bearingSlot=s.loadout.indexOf('bearing');
    const range=bearingSlot>=0;
    el('bearing-field').hidden=!range;
    if(range){
      const lamps=new Map(discoveredBeacons(world).map(({place})=>
        [place.id,place.name+(world.progress.lights[place.id]?'（已亮）':'（未点亮）')]));
      choices(select('bearing-select'),[['','最近的已知航标'],...lamps],s.bearingId??'');
      const local=missingChartQuest(world.progress,s.region)?'目视航行可选本海区已发现的航标。':'';
      write('bearing-help',local+'按 J 返回海面，再按 Shift+'+(bearingSlot+1)+' 测距，沿船旁的青色箭头掌舵。');
    }
    write('bearing-output',bearingReadout(world));
    updateContextTips(world,tipsBlocked||alerts.busy||showImpact,{
      stationOpen:station.isOpen(),offCourse,findReady:cue?.ready&&cue.event.kind!=='fisher',island:shore?.kind==='island'?shore:undefined,
    });
  }

  function presentArrivalLesson(){
    if(document.querySelector('dialog[open]'))return false;
    return arrivalLessons.present(world);
  }
  function receiveQuest(id:string,departAfter=false){
    const catchUp=id==='main-first'&&atFirstHandIn(world);
    let accepted=false;
    briefingPending=true;
    try {act(w=>{accepted=acceptQuest(w,id);});}
    finally {briefingPending=false;}
    if(!accepted)return;
    const expected=world;
    const quest=questJournal(world).find(q=>q.id===id)!;
    const handIn=catchUp||departAfter&&quest.kind==='main'&&quest.canClaim;
    const inTour=id==='main-first'&&world.progress.pilotIntroPending==='station';
    if(inTour||catchUp&&coach.id?.startsWith('hand-in-'))coach.close();
    const choosePost=id===firstPostChapter.id;
    const outfitBeforeDeparture=firstOutfitDue(world)&&!world.ship.loadout.includes('turtle');
    const label=choosePost?'去选邮路':departAfter?(outfitBeforeDeparture?'先配装，再出航':'知道了，出航'):'知道了';
    showQuestDialog(quest,handIn?'去交付':label,()=>{
      if(world!==expected||screen!=='game')return;
      if(inTour){syncPilotLessons();return;}
      if(handIn){
        openStation(button('station-toggle'),true);
        if(catchUp)presentArrivalLesson();
        return;
      }
      if(id==='main-first'&&equipmentLessons.afterQuest(world,departAfter)){showHud();return;}
      if(choosePost)openStation(button('station-toggle'),true);
      else if(departAfter)act(startOrResume);
      else if(quest.preparation?.action)openStation(button('station-toggle'),true);
      else focusGameKeys();
      showHud();
    });
    showHud();
  }

  function openChartCommissions(){
    openStation(button('chart-commission'));
    chartList.open=true;
    const label=el('quest-routes-label');
    label.focus({preventScroll:true});
    label.scrollIntoView({block:'start'});
  }
  button('chart-commission').onclick=openChartCommissions;
  chartList.ontoggle=()=>{
    if(!chartList.open||world.ship.phase!=='port'||world.progress.chartReminderSeen||button('chart-commission').hidden)return;
    world.progress.chartReminderSeen=true;
    persist();
  };

  // Only an explicit choice ends the crossing pause. Other closures discard the session.
  passage.oncancel=event=>event.preventDefault();
  function choosePassage(decision:(w:World)=>boolean){
    if(!passage.open||!pageActive||document.hidden)return;
    passage.close();
    act(decision);
  }
  button('passage-next').onclick=()=>choosePassage(confirmPassage);
  button('passage-back').onclick=()=>choosePassage(cancelPassage);
  button('action').onclick=()=>{
    if(world.ship.phase!=='port'){act(startOrResume);return;}
    if(presentArrivalLesson())return;
    const handIn=atFirstHandIn(world);
    const story=questJournal(world).filter(q=>q.kind==='main'||q.kind==='route'||q.id===replyPost.id);
    const chapter=story.find(q=>q.kind==='main'&&q.state!=='claimed');
    const needsRoute=canChoosePostRoute(world);
    const underway=story.some(q=>q.state==='active'||q.state==='ready');
    const firstLetter=firstLetterOffer(world);
    const remindPost=!!firstLetter&&!!chapter?.canAccept&&!world.progress.postReminderSeen;
    const chartsAvailable=chapter?.id==='main-inner'&&story.some(q=>q.kind==='route'&&q.canAccept);
    const remindCharts=chartsAvailable&&chapter.state==='active'&&!world.progress.chartReminderSeen;
    if(!chapter||(!remindCharts&&!remindPost&&!needsRoute&&!handIn&&(!chapter.canAccept||underway))){act(startOrResume);return;}
    const fitBreaker=chapter.id==='main-breakers'&&!harborReefOpen(world.progress)&&
      (world.ship.inventory.breaker>0?!world.ship.loadout.includes('breaker'):passageSpare(world)==='breaker');
    const stayForGear=fitBreaker||!!chapter.preparation?.action;
    const expected=world;
    if(remindCharts){
      write('departure-title','还有绘图委托可领');
      write('departure-quest','分区绘图 · 本局三选一');
      write('departure-detail','北岸、东海、南岛任选一份，可与「两路通邮」一起做。点亮指定航标后回港交付，就能拿到该区小地图。也可以以后在任一正式港补领。');
      write('depart-with-quest','查看绘图委托');
      write('depart-skip','稍后领取，先出航');
    }else if(!handIn&&chapter.canClaimOnAccept){
      write('departure-title','离港前交付主线');
      write('departure-quest',chapter.title);
      write('departure-detail','航海记录已经齐了。现在可以在本港补领并交付「'+chapter.title+'」。');
      write('depart-with-quest','补领并留港交付');
      write('depart-skip','本次不领，直接出航');
    }else{
      write('departure-title',handIn?'离港前交付首章':needsRoute?'还没选邮路':'出航前领取主线');
      write('departure-quest',chapter.title);
      write('departure-detail',handIn?'引航港已登记抵港。现在可以在任务卡交付「湾口试航」，领到潮门湾小地图再出海。':needsRoute?
        '选好邮路才能取首封信。现在出航，主线会停在第三章，探索和点灯照常记录。你可以在任一正式港补选。':
        (firstLetter||chapter.goal)+(chapter.preparation?.text??'')+(chartsAvailable?'「分区绘图」也已开放，可返回任务卡三选一，或下次靠港再领。':''));
      write('depart-with-quest',handIn?(chapter.canClaim?'返回交付并领奖':'补领并留港交付'):needsRoute?'返回选邮路':chapter.id===firstPostChapter.id?'领取并选择邮路':stayForGear?'领取并留港整备':'领取主线并出航');
      write('depart-skip',handIn?'稍后交付，先出航':needsRoute?'先探索，直接出航':'本次不领，直接出航');
    }
    button('depart-back').hidden=needsRoute||remindCharts;
    departure.returnValue='back';
    departure.addEventListener('close',()=>{
      if(screen!=='game'||world!==expected||world.ship.phase!=='port')return;
      if(departure.returnValue==='skip')act(w=>{
        if(remindCharts)w.progress.chartReminderSeen=true;
        if(remindPost)w.progress.postReminderSeen=true;
        startOrResume(w);
      });
      else if(remindCharts)openChartCommissions();
      else if(handIn&&chapter.canClaim)openStation(button('action'),true);
      else if(departure.returnValue==='accept'&&!needsRoute)receiveQuest(chapter.id,!stayForGear);
      else openStation(button('action'),true);
    },{once:true});
    departure.showModal();
  };
  button('rescue').onclick=()=>act(rescue);
  button('turn-around').onclick=()=>act(turnAround);
  button('tack-toggle').onclick=()=>act(toggleTack);
  button('passage-use').onclick=()=>act(usePassageFind);
  button('land').onclick=()=>act(goAshore);
  button('pause').onclick=()=>act(pause);
  button('moor').onclick=()=>act(moor);
  button('leave').onclick=()=>openMenu('title');
  button('map-toggle').onclick=button('mini-open').onclick=showAtlas;
  button('station-toggle').onclick=()=>toggleStation();
  button('station-close').onclick=()=>closeStation();
  button('quest-track').onclick=()=>openStation(button('quest-track'),true);
  button('alert-open').onclick=()=>openStation(button('alert-open'));
  button('open-outfit').onclick=toggleBackpack;
  button('quest-outfit').onclick=toggleBackpack;
  button('forecast-outfit').onclick=toggleBackpack;
  button('shipping-badge').onclick=()=>{
    if(!station.isOpen())openStation(button('shipping-badge'));
    button('station-services').click();
    el('shipping-title').focus({preventScroll:true});
  };
  function answerQuestion(index:number){
    write('pilot-answer',pilotAnswer(world,index));
    for(const [i,node] of [...el('pilot-questions').children].entries())node.setAttribute('aria-pressed',String(i===index));
  }
  pilotQuestions.forEach((label,index)=>{
    const ask=document.createElement('button');
    ask.type='button';ask.textContent=label;ask.onclick=()=>answerQuestion(index);
    el('pilot-questions').append(ask);
  });
  button('pilot-consult').onclick=()=>{
    if(coach.id||screen!=='game'||document.querySelector('dialog[open]'))return;
    if(!advanceToInput())return;
    releaseHelm();
    answerQuestion(0);consult.showModal();showHud();
  };
  button('pilot-close').onclick=()=>consult.close();
  consult.addEventListener('close',resetClock);
  button('backpack-close').onclick=()=>backpack.close();
  backpack.addEventListener('close',resetClock);
  select('bearing-select').onchange=()=>act(w=>{w.ship.bearingId=select('bearing-select').value||null;});
  for(const slot of shipSlots)button('use-'+slot).onclick=()=>useGear(slot);
  for(const mode of ['calm','swift'] as const)button(mode).onclick=()=>{
    if(world.ship.phase==='port'&&world.ship.lastPort===startPort){tick(performance.now());training.open(mode);}
  };
  function confirmAction(title:string,detail:string,proceed:()=>void,confirmLabel=title){
    tick(performance.now());releaseHelm();
    const expected=world;
    write('confirm-title',title);write('confirm-detail',detail);write('confirm-proceed',confirmLabel);
    confirmation.returnValue='cancel';
    confirmation.addEventListener('close',()=>{
      clock.advance(performance.now());
      if(confirmation.returnValue==='confirm'&&expected===world)proceed();
      refresh();
    },{once:true});
    confirmation.showModal();
    if(screen==='game')showHud();
  }
  function restore(){
    saveAction(store=>{
      if(screen!=='game'||!savePointName(world))return;
      const restored=loadCheckpoint(store,savePoint,world);
      if(restored){
        restored.ship.message='已恢复旧友岛存档，当前存档点为「'+savePointName(restored)+'」。';
        if(!saveWorld(store,restored)){saveStatus(saveFailure);return;}
        useSavePoint(restored,true);releaseHelm();saveStatus('');
      }else {checkpoint=false;world.ship.message='这份旧友岛存档已失效。';}
      resetClock();
    });
  }
  button('restore').onclick=()=>{
    if(storage&&checkpoint&&savePointName(world))confirmAction('读取旧友岛存档','回到旧存档中的友岛，恢复当时的船况和背包？已存下的救援记录、海图标记等世界进度会保留。',restore);
  };
  button('new-game').onclick=()=>openMenu('difficulty');
  function applyHelm(){
    const x=Number(keys.has('ArrowRight'))-Number(keys.has('ArrowLeft'));
    const y=Number(keys.has('ArrowDown'))-Number(keys.has('ArrowUp'));
    steer(world,pointerAngle??(x||y?Math.atan2(y,x):null));
  }
  const arrows=['ArrowLeft','ArrowRight','ArrowDown','ArrowUp'];
  // Clicking a command should leave the next keystroke with the game. Tab still focuses its button.
  scene.addEventListener('mousedown',event=>{
    if(event.button===0&&document.activeElement?.matches('textarea.game-keys')&&
      event.target instanceof Element&&event.target.closest('button, summary'))event.preventDefault();
  });
  scene.addEventListener('click',event=>{
    if(!event.detail||screen!=='game'||document.getSelection()?.type==='Range')return;
    const dialog=event.target instanceof Element?event.target.closest('dialog[open]'):null;
    if(document.activeElement!==document.body&&document.activeElement!==dialog)return;
    if(dialog)dialog.querySelector<HTMLTextAreaElement>('textarea.game-keys')?.focus({preventScroll:true});
    else focusGameKeys();
  });
  bindGameKeyboard(()=>screen==='game',(code,target,shiftKey)=>{
    if(coach.id)return coach.press(code,target,shiftKey);
    if(consult.open||confirmation.open||passage.open||departure.open||questDialog.open||el<HTMLDialogElement>('discard-dialog').open)return false;
    const defaultButton=target?.dataset.defaultButton;
    if(defaultButton&&(code==='Enter'||code==='NumpadEnter'||code==='Space')){
      button(defaultButton).click();return true;
    }
    if(sailGuide.isOpen())return !shiftKey&&sailGuide.press(code);
    if(code==='KeyB'&&!atlas.isOpen()&&!training.isOpen()){toggleBackpack();return true;}
    if(backpack.open)return false;
    if(code==='KeyM'&&!training.isOpen()){showAtlas();return true;}
    if(atlas.isOpen())return false;
    if(training.isOpen()){
      if(code!=='Space'||target===button('training-close'))return false;
      tick(performance.now());training.transmit();return true;
    }
    if(code==='KeyJ'){toggleStation(true);return true;}
    if(code==='Escape'){
      if(station.isOpen())closeStation(true);
      else openMenu('title');
      return true;
    }
    if(target instanceof HTMLSelectElement)return false;
    if(code==='KeyP'){act(pause);return true;}
    if(station.isOpen()&&(world.ship.phase==='sailing'||el('station-panel').contains(target)))return false;
    if(code==='KeyE'&&!shiftKey&&world.ship.phase==='moored'){act(goAshore);return true;}
    if(world.ship.phase!=='sailing')return false;
    const slot=slotForKey(code,shiftKey);
    if(slot!==undefined)useGear(slot);
    else if(code==='KeyE'&&!shiftKey)act(rescue);
    else if(code==='KeyF')act(usePassageFind);
    else if(code==='KeyG'&&!shiftKey)act(handleRequest);
    else if(code==='KeyH'&&!shiftKey)button('instruments-mode').click();
    else if(code==='KeyL'&&!shiftKey&&!el('night-pilot').hidden)button('bow-lamp').click();
    else if(code==='KeyR'&&!shiftKey)act(turnAround);
    else if(code==='KeyT'&&!shiftKey&&world.ship.region!==village)act(toggleTack);
    else if(arrows.includes(code)){
      if(target instanceof HTMLButtonElement)helmKeys.focus({preventScroll:true});
      if(advanceToInput()){keys.add(code);applyHelm();}
    }else if(code==='Space'&&(!target?.closest('button, summary, input, a[href]')||target===button('action')))act(flash);
    else return false;
    return true;
  },code=>{
    if(keys.delete(code)){tick(performance.now());applyHelm();}
  });
  function dragControl(node:HTMLElement,centered:boolean){
    let pointer:number|null=null,x=0,y=0,moved=false;
    function cancel(){
      const id=pointer;pointer=null;cancelDrag=undefined;
      if(id!==null&&node.hasPointerCapture(id))node.releasePointerCapture(id);
    }
    function move(e:PointerEvent){
      if(pointer!==e.pointerId||station.isOpen()||world.ship.phase!=='sailing')return;
      const dx=e.clientX-x,dy=e.clientY-y;
      if(!moved&&Math.hypot(dx,dy)<6)return;
      if(!advanceToInput())return;
      moved=true;pointerAngle=Math.atan2(dy,dx);applyHelm();
    }
    node.addEventListener('pointerdown',e=>{
      if(world.ship.phase!=='sailing'||station.isOpen()||!e.isPrimary||e.button!==0)return;
      e.preventDefault();cancelDrag?.();node.setPointerCapture(e.pointerId);cancelDrag=cancel;
      helmKeys.focus({preventScroll:true});
      const box=node.getBoundingClientRect();
      pointer=e.pointerId;moved=false;
      x=centered?box.x+box.width/2:e.clientX;y=centered?box.y+box.height/2:e.clientY;
      if(centered)move(e);
    });
    node.addEventListener('pointermove',move);
    function end(e:PointerEvent){
      if(pointer!==e.pointerId)return;
      cancel();tick(performance.now());pointerAngle=null;applyHelm();
      if(!centered&&!moved&&e.type==='pointerup'&&world.ship.phase==='sailing'&&!station.isOpen())act(w=>flash(w));
    }
    node.addEventListener('pointerup',end);node.addEventListener('pointercancel',end);node.addEventListener('lostpointercapture',end);
  }
  dragControl(el('helm'),true);dragControl(canvas,false);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)suspend();else foreground();});
  window.addEventListener('blur',suspend);window.addEventListener('focus',foreground);
  if(window.harborApp)window.addEventListener('beforeunload',event=>{
    if(screen==='game'&&!savePointName(world))event.preventDefault();
  });
  window.addEventListener('pagehide',()=>{
    suspend();
    if(storage&&pendingSave===savePoint)stageWorldOnExit(storage,savePoint);
    else if(storage&&screen==='game')stageClockOnExit(storage,savePoint);
  });
  window.addEventListener('pageshow',event=>{
    if(event.persisted){
      dismissDialogs();
      showMenu('title');
    }
    foreground();
  });
  function frame(now:number){
    if(screen!=='game'){frameId=undefined;return;}
    frameId=requestAnimationFrame(frame);
    syncPilotLessons();
    if(pageActive&&!document.hidden)arrivalLessons.tick(now);
    tick(now);
    if(pageActive&&!document.hidden&&!coach.id&&!consult.open&&!atlas.isOpen()&&!backpack.open&&!training.isOpen()&&!confirmation.open&&!questDialog.open&&!sailGuide.isOpen()){
      const p=world.ship.phase;
      if(p==='sailing'&&presentSailLesson()){draw(world);showHud();return;}
      const underway=p==='sailing'&&!station.isOpen();
      if((underway||p==='moored')&&clock.paintDue(now))draw(world);
      if(['sailing','moored','ashore'].includes(p)&&now-lastHud>=85){showHud();lastHud=now;}
      else if(underway&&!el('instruments').hidden)showNeedle();
    }
  }
  new ResizeObserver(()=>{if(!scene.hidden&&!canvas.hidden)draw(world);}).observe(scene);
  // Opening the title is a read, including when another tab is playing.
  refresh();if(!storage)saveStatus(saveFailure);
}

if(storage){
  const store=storage;
  void withSaveLock(()=>readSession(store)).then(saved=>startSession(saved.world,saved.checkpoint),()=>{
    storage=undefined;startSession(newWorld());
  });
}else startSession(newWorld());
