import { westBayLamp } from './atlas.ts';
import { button, el } from './dom.ts';
import { passengerCount } from './harbor.ts';
import type { createPilotCoach } from './pilot-coach.ts';
import { beaconOffset, beaconWindow, nearbyBeacon } from './sailing.ts';
import type { World } from './types.ts';

type Coach=ReturnType<typeof createPilotCoach>;

export function atFirstHandIn(w:World){
  return w.ship.phase==='port'&&w.ship.berth==='引航港'&&w.progress.tutorial&&w.progress.quests['main-first']!=='claimed';
}

export function createArrivalLessons(coach:Coach,remember:(id:string)=>void,refresh:()=>void){
  const meter=document.createElement('div'),zone=document.createElement('i'),needle=document.createElement('i');
  meter.className='track pilot-lamp-meter';
  meter.setAttribute('aria-label','湾口灯练习仪表');
  zone.className='zone';needle.className='needle';meter.append(zone,needle);
  let elapsed=0,offset=0,previous:number|undefined;
  function tick(now:number){
    if(coach.id!=='bay-lamp')return;
    if(previous!==undefined)elapsed+=Math.max(0,now-previous);
    previous=now;offset=beaconOffset(elapsed);
    needle.style.left=(50+offset/40)+'%';
  }
  function practice(w:World){
    const rules=beaconWindow(w.ship);
    const speech='开着巡航时先轻按方向键接管，进浮标圈后松舵。等黑色指针进入绿区，按空格或点「练习点灯」。这次只练时机。';
    function attempt(){
      if(coach.id!=='bay-lamp')return;
      if(Math.abs(offset)>rules.window){show('指针还在绿区外。等它走进绿色刻度，再试一次。');return;}
      const lit=w.progress.lights[westBayLamp.id];
      w.ship.message=lit?'练习成功。湾口灯已亮，可向东驶入引航港。':
        '练习成功！等海面仪表进绿区再发信，湾口灯就会亮起。也可以继续向东抵港。';
      remember('bay-lamp');coach.close();refresh();
    }
    function show(text:string){
      coach.show({id:'bay-lamp',title:'在湾口灯练一次发信',speech:text,targets:[],meter,
        action:{label:'练习点灯',run:attempt},key:(code,shift)=>{
          if(code!=='Space'||shift)return false;
          attempt();return true;
        }});
    }
    zone.style.width=rules.window/20+'%';
    previous=undefined;elapsed=0;
    const afloat=w.ship.voyage.keeper?.stage==='aboard'?'送守灯人上灯台':
      passengerCount(w.ship)?'交接船上乘客':'压制哨岛炮火';
    const effect=w.progress.lights[westBayLamp.id]?'这座灯已经亮了。':
      '回到海面再正式发信，就能点亮航标、'+afloat+'。';
    show(speech+effect+'首章只需驶入引航港。');
    tick(performance.now());
  }
  function handIn(w:World){
    const seen=w.progress.pilotLessons!;
    if(seen['first-hand-in'])return false;
    if(w.ship.phase!=='port'||w.ship.berth!=='引航港'||!w.progress.tutorial)return false;
    const status=w.progress.quests['main-first'];
    if(status==='claimed'){
      if(!seen['hand-in-started'])return false;
      if(coach.id!=='hand-in-receipt')coach.show({id:'hand-in-receipt',title:'引航水道开放了',speech:
        '「湾口试航」已交付，潮门湾小地图已收进海图。在港务所领「两路通邮」，解缆后向东穿过引航水道。',targets:[],
        action:{label:'记住下一站',run:()=>{remember('first-hand-in');coach.close();refresh();}}});
      return true;
    }
    if(!seen['hand-in-started'])remember('hand-in-started');
    const open=!el('station-panel').hidden;
    const task=open&&!el('pane-overview').hidden;
    const id=task?(status?'hand-in-claim':'hand-in-accept'):'hand-in-open';
    if(coach.id===id)return true;
    const target=button(task?'quest-action':open?'station-overview':'quest-track');
    coach.show({id,title:status?'回港交付「湾口试航」':'在引航港补领首章',
      speech:task?(status?'抵港记录已经齐了。亲手点任务卡的「交付并领奖」，就能取得外海许可。':
        '你已经完成了抵港目标。先领取「湾口试航」，读完任务卡就能在这里交付。'):
        '点亮着的任务入口回到「航线与任务」，也可以按 J 打开。',
      targets:[target],allowed:open?[button('station-close')]:[],arrow:!open,
      key:(code,shift)=>{
        if(shift||code!=='KeyJ'&&!(open&&code==='Escape'))return false;
        (task?button('station-close'):target).click();return true;
      }});
    return true;
  }
  return {
    tick,
    suspend(){previous=undefined;},
    present(w:World){
      const seen=w.progress.pilotLessons;
      if(!seen||coach.id&&!coach.id.startsWith('hand-in-')&&coach.id!=='bay-lamp')return false;
      if(handIn(w))return true;
      if(coach.id==='bay-lamp')return true;
      if(w.ship.phase!=='sailing'||seen['bay-lamp']||nearbyBeacon(w)!==westBayLamp||!el('station-panel').hidden)return false;
      practice(w);return true;
    },
  };
}
