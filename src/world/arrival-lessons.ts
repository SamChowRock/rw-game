import { westBayLamp } from './atlas.ts';
import { button, el } from './dom.ts';
import { passengerCount } from './harbor.ts';
import type { createPilotCoach } from './pilot-coach.ts';
import { beaconOffset, beaconWindow, flash, nearbyBeacon } from './sailing.ts';
import type { World } from './types.ts';

type Coach=ReturnType<typeof createPilotCoach>;

export function atFirstHandIn(w:World){
  return w.ship.phase==='port'&&w.ship.berth==='引航港'&&w.progress.tutorial&&w.progress.quests['main-first']!=='claimed';
}

export function createArrivalLessons(coach:Coach,remember:(id:string)=>void,refresh:()=>void){
  const meter=document.createElement('div'),zone=document.createElement('i'),needle=document.createElement('i');
  meter.className='track pilot-lamp-meter';
  meter.setAttribute('aria-label','湾口灯发信仪表');
  const center=document.createElement('i');
  zone.className='zone';center.className='center';needle.className='needle';meter.append(zone,center,needle);
  let elapsed=0,offset=0,previous:number|undefined;
  function tick(now:number){
    if(coach.id!=='bay-lamp')return;
    if(previous!==undefined)elapsed+=Math.max(0,now-previous);
    previous=now;offset=beaconOffset(elapsed);
    needle.style.left=(50+offset/40)+'%';
  }
  function practice(w:World){
    const rules=beaconWindow(w.ship);
    const speech='船已停稳。等指针进入绿区，按空格或点「点亮湾口灯」。金区能拿更高分，错过可以再试。';
    function attempt(){
      if(coach.id!=='bay-lamp')return;
      if(Math.abs(offset)>rules.window){show('指针还在绿区外。等它走进绿色刻度，再试一次。');return;}
      if(!flash(w,offset))return;
      remember('bay-lamp');coach.close();refresh();
    }
    function show(text:string){
      coach.show({id:'bay-lamp',title:'给湾口灯发信',speech:text,targets:[],meter,
        action:{label:'点亮湾口灯',run:attempt},key:(code,shift)=>{
          if(code!=='Space'||shift)return false;
          attempt();return true;
        }});
    }
    zone.style.width=rules.window/20+'%';
    center.style.width=rules.perfect/20+'%';
    previous=undefined;elapsed=0;
    const afloat=w.ship.voyage.keeper?.stage==='aboard'?'送守灯人上灯台':
      passengerCount(w.ship)?'交接船上乘客':'压制哨岛炮火';
    show(speech+'命中就能点亮航标、'+afloat+'。');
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
        '「湾口试航」已交付，潮门湾小地图已收进海图。领完「两路通邮」，别忘了点「分区绘图」，三份委托可任选一份。解缆后向东穿过引航水道。',targets:[],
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
      if(w.ship.phase!=='sailing'||seen['bay-lamp']||w.progress.lights[westBayLamp.id]||nearbyBeacon(w)!==westBayLamp||!el('station-panel').hidden)return false;
      practice(w);return true;
    },
  };
}
