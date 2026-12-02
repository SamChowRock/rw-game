import test from 'node:test';
import assert from 'node:assert/strict';
import {advance,bow,gates,initial,shipTime,voyageRules,wind,type State} from '../src/game/game.ts';
import {stages} from '../src/game/campaign.ts';
import {newLogbook,readLogbook,recordVoyage} from '../src/game/save.ts';

function openWater():State {
  const s=initial('rescue'), f=.18;
  const marks=gates.filter(g=>g<f).map(()=>'perfect' as const);
  return {...s,phase:'sailing',elapsed:f*voyageRules(s).duration,marks,nextFog:marks.length,
    nextEncounter:stages[0].route.filter(e=>e.at<f).length};
}
const degrees=(s:State)=>Math.atan2(s.courseDirection[1],s.courseDirection[0])*180/Math.PI;
const frame=(s:State,now:number)=>advance(s,{type:'frame',now});

test('轻点舵产生小角度转弯，松手后角速度衰减并保持新航向',()=>{
  for(const sign of [-1,1]){
    const start=openWater(), held=advance(start,{type:'helm',lane:sign,held:true,now:0});
    assert.deepEqual(held.courseDirection,start.courseDirection);
    const first=frame(held,16), released=advance(first,{type:'helmRelease',now:120});
    const settled=frame(released,1800);
    assert.ok(degrees(first)*sign>0 && degrees(first)*sign<1);
    assert.ok(degrees(released)*sign>1 && degrees(released)*sign<8);
    assert.ok(degrees(settled)*sign>degrees(released)*sign && degrees(settled)*sign<16);
    assert.ok(Math.abs(degrees(frame(settled,3000))-degrees(settled))<.02);
  }
});

test('长按四个单键或四组斜向组合，到位后保持航向，实际船位沿对应方向变化',()=>{
  for(const x of [-1,0,1] as const) for(const y of [-1,0,1]){
    if(!x && !y) continue;
    let s=openWater();
    if(x)s=advance(s,{type:'trim',direction:x,now:0});
    if(y)s=advance(s,{type:'helm',lane:y,held:true,now:0});
    const target=Math.atan2(y,x)*180/Math.PI;
    let priorError=Math.abs(target);
    for(let now=50;now<=4000;now+=50){
      s=frame(s,now);
      const error=Math.abs(((degrees(s)-target+540)%360)-180);
      assert.ok(error<=priorError+1e-6,'转向不越过目标 '+target);
      priorError=error;
    }
    assert.ok(priorError<.01);
    const end=frame(s,8000),[ax,ay]=bow(s).point,[bx,by]=bow(end).point;
    assert.ok(Math.abs(degrees(end)-degrees(s))<1e-6);
    const angle=Math.atan2(by-ay,bx-ax)*180/Math.PI;
    assert.ok(Math.abs(((angle-target+540)%360)-180)<1.5,'实际航迹 '+[x,y,angle]);
    assert.ok(Math.hypot(bx-ax,by-ay)>60);
  }
});

test('按住东北时反向的风改变速度和漂移，船头持续保持 045°',()=>{
  function offset(heading:number) {
    let s={...openWater(),weatherSeed:11,windSeed:1};
    while(wind(s).heading!==heading)s.windSeed++;
    s=advance(s,{type:'helm',lane:-1,held:true,now:0});
    s=advance(s,{type:'trim',direction:1,now:0});
    const a=frame(s,2200), b=frame(a,2700);
    assert.ok(Math.abs(degrees(b)+45)<.01);
    const [x,y]=bow(a).point,[xx,yy]=bow(b).point;
    return {along:(xx-x)-(yy-y),across:(xx-x)+(yy-y)};
  }
  assert.ok(offset(45).along>offset(225).along*1.25);
  assert.ok(offset(135).across>1 && offset(315).across< -1);
});

test('可指定任意海图航向，船渐渐转到该角度，倒向航行后能存读并转回正东',()=>{
  const start=openWater(), angle=147.3*Math.PI/180;
  const aim=advance(start,{type:'aim',bearing:angle,now:0});
  const early=frame(aim,120), settled=frame(early,4000);
  assert.ok(degrees(early)>0 && degrees(early)<8);
  assert.ok(Math.abs(degrees(settled)-147.3)<.05);
  const west=frame(settled,10000);
  assert.ok(shipTime(settled)-shipTime(west)>4000);
  const [x,y]=bow(settled).point,[ex,ey]=bow(west).point;
  assert.ok(Math.abs(Math.atan2(ey-y,ex-x)*180/Math.PI-147.3)<1);
  const saved=readLogbook(JSON.stringify(recordVoyage(newLogbook(),west))).voyage;
  assert.deepEqual(bow(saved),bow(west));
  const resumed=advance(saved,{type:'resume',now:0});
  const east=advance(resumed,{type:'trim',direction:1,now:0});
  assert.ok(Math.abs(degrees(east)-147.3)<.05);
  const aligned=frame(east,4500), straight=frame(aligned,5000);
  assert.ok(bow(straight).point[0]>bow(aligned).point[0]);
  assert.ok(Math.abs(degrees(straight))<.01 && Math.abs(bow(aligned).point[1]-bow(straight).point[1])<.01);
});
