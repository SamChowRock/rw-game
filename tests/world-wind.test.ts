import test from 'node:test';
import assert from 'node:assert/strict';
import { depart, fit, newWorld } from '../src/world/harbor.ts';
import { regions, village } from '../src/world/atlas.ts';
import { cast, steer, step, windFor } from '../src/world/sailing.ts';
import { cruiseHeading, openWaterMotion, windMotion } from '../src/world/wind.ts';
import type { Blueprint } from '../src/world/ship-upgrades.ts';

// All three forecasts blow east across this open patch of the tutorial sea.
function boat(seed:number,heading:number,item?:'sailfish') {
  const w=newWorld('normal');
  if(item){w.ship.inventory[item]=1;assert.ok(fit(w,0,item));}
  depart(w);
  Object.assign(w.ship,{point:[800,480],heading,seed});
  assert.equal(windFor(w).heading,90);
  return w;
}
const close=(actual:number,expected:number)=>assert.ok(Math.abs(actual-expected)<.01,`expected ${expected}, got ${actual}`);

test('weather draws every integer wind speed in its band and preserves the local wind on reload',()=>{
  const w=boat(30,0),s=w.ship;
  const seen={clear:new Set<number>(),overcast:new Set<number>(),storm:new Set<number>()};
  for(let seed=0;seed<512;seed++){
    s.seed=seed;
    const wind=windFor(w);
    seen[wind.type].add(wind.speed);
  }
  assert.deepEqual([...seen.clear].sort((a,b)=>a-b),[2,3,4,5,6,7,8,9,10]);
  assert.deepEqual([...seen.overcast].sort((a,b)=>a-b),[11,12,13,14,15,16,17,18,19,20]);
  assert.deepEqual([...seen.storm],[28]);
  s.seed=30;
  const initial=windFor(w);
  s.point=[801,481];s.voyage.ms+=90000;s.berthMs=11999;
  assert.equal(windFor(structuredClone(w)).speed,initial.speed);
  const draws=new Set<number>();
  for(let period=0;period<24;period++){
    s.berthMs=period*12000;
    const wind=windFor(w);
    if(wind.type==='clear')draws.add(wind.speed);
  }
  assert.ok(draws.size>1);
});

for(const [weather,seed] of [['clear',30],['overcast',109],['storm',39]] as const){
  test(weather+' carries a released boat downwind regardless of the bow',()=>{
    const w=boat(seed,Math.PI/2);
    const wind=windFor(w);assert.equal(wind.type,weather);
    step(w,2000);
    close(w.ship.point[0]-800,wind.speed/4*2);
    close(w.ship.point[1],480);
  });
  test(weather+' has distinct sustained following and opposing speeds through the helm',()=>{
    for(const angle of [0,Math.PI]){
      const w=boat(seed,angle);
      w.ship.point=[angle===0?600:800,400];
      const wind=windFor(w);assert.equal(wind.type,weather);
      steer(w,angle);step(w,8000);
      const expected=30+Math.cos(angle)*wind.speed;
      close(w.ship.speed,30);
      close(windMotion(w.ship,windFor(w)).speed,expected);
      const start=w.ship.point[0];
      step(w,1000);
      close(w.ship.point[0]-start,Math.cos(angle)*expected);
      close(w.ship.point[1],400);
    }
  });
}

test('a starter rig can steer every heading in a gale, including with linked lights',()=>{
  const w=boat(39,0),s=w.ship,gale=windFor(w);
  for(const linked of [false,true]){
    const wind={...gale,linked};
    for(let degrees=0;degrees<360;degrees+=2){
      const course=degrees*Math.PI/180;
      s.heading=cruiseHeading(s,wind,course);
      const {velocity:[x,y]}=openWaterMotion(s,wind,30);
      close(y*Math.cos(course)-x*Math.sin(course),0);
      assert.ok(x*Math.cos(course)+y*Math.sin(course)>0);
    }
  }
});

test('a released ship keeps drifting where two wind zones blow toward each other',()=>{
  const w=boat(30,0),s=w.ship;
  s.point=[1000,500];assert.equal(windFor(w).heading,270);
  s.point=[898,500];const start=s.point;
  steer(w,null);
  let previous=windFor(w).bearing,largestTurn=0,intermediate=false;
  for(let ms=0;ms<20000;ms+=50){
    step(w,50);
    const {bearing,heading}=windFor(w);
    largestTurn=Math.max(largestTurn,Math.acos(Math.cos(bearing-previous)));
    if(Math.abs(heading/45-Math.round(heading/45))>.001)intermediate=true;
    previous=bearing;
  }
  assert.equal(s.phase,'sailing');
  assert.ok(Math.hypot(s.point[0]-start[0],s.point[1]-start[1])>30,'stalled at '+s.point);
  assert.ok(intermediate);
  assert.ok(largestTurn<Math.PI/18,'abrupt wind change of '+largestTurn*180/Math.PI+' degrees');
});

test('eight seconds of helm smoothly add propulsion to the downwind drift',()=>{
  const w=boat(39,0);
  w.ship.point=[600,400];
  steer(w,0);
  // One-second distances from the integral of constant thrust against quadratic drag,
  // with a 7-unit drift and a full downwind ground speed of 58.
  for(const distance of [11.17445,19.39522,27.24695,34.53093,41.10779,46.90255,51.89903,56.12745]){
    const x=w.ship.point[0];step(w,1000);
    close(w.ship.point[0]-x,distance);
  }
  const atFullSpeed=w.ship.point[0];step(w,1000);close(w.ship.point[0]-atFullSpeed,58);
});

test('a beam wind changes the ground track, releasing the helm removes propulsion but keeps leeway',()=>{
  const w=boat(39,-Math.PI/2);
  w.ship.point=[340,610];
  steer(w,-Math.PI/2);step(w,8000);
  const [x,y]=w.ship.point;step(w,1000);
  close(w.ship.point[0]-x,28);
  close(y-w.ship.point[1],30);
  close(windMotion(w.ship,windFor(w)).topSpeed,41.03657);
  steer(w,null);step(w,500);
  const coast=windMotion(w.ship,windFor(w));
  assert.ok(coast.velocity[0]>7&&coast.velocity[0]<28&&coast.velocity[1]<0);
  step(w,2000);
  const [driftingX,driftingY]=w.ship.point;step(w,1000);
  close(w.ship.point[0]-driftingX,7);close(w.ship.point[1],driftingY);
});

test('the windlass cancels drift for its sailing time, and a tied boat stays put',()=>{
  const w=boat(39,Math.PI);w.ship.inventory.windlass=1;w.ship.loadout[0]='windlass';
  assert.ok(cast(w,0));step(w,6000);
  close(w.ship.point[0],800);close(w.ship.point[1],480);
  step(w,500);close(w.ship.point[0],800.75);
  step(w,1000);close(windMotion(w.ship,windFor(w)).speed,7);
  for(const phase of ['paused','moored','ashore','port'] as const){
    w.ship.phase=phase;const fixed=[...w.ship.point];
    step(w,5000);assert.deepEqual(w.ship.point,fixed);
  }
});

test('the speed shown when the bank holds a drifting ship matches its actual displacement',()=>{
  const w=newWorld('normal');depart(w);w.ship.seed=48; // Wind blows north into the launch quay.
  step(w,4500);const at=w.ship.point;step(w,1000);
  assert.equal(w.ship.phase,'sailing');assert.deepEqual(w.ship.point,at);
  close(windMotion(w.ship,windFor(w)).speed,0);
});

test('a locked tutorial passage stops both drift and ground speed at the chart edge',()=>{
  const w=newWorld('normal');depart(w);w.ship.seed=3;
  const [x,y]=regions[village].exits[0].point;
  w.ship.point=[x-1,y];step(w,1000);
  assert.equal(w.ship.region,village);assert.deepEqual(w.ship.point,[x,y]);
  close(windMotion(w.ship,windFor(w)).speed,0);
});

test('a released ship can drift into dark fog and suffers ordinary entry damage',()=>{
  const w=newWorld('normal');depart(w);w.ship.point=[1490,340];w.ship.seed=71;
  step(w,1000);
  assert.equal(w.ship.fog,'湾口灯');assert.equal(w.ship.hp,8);
  step(w,1000);assert.equal(w.ship.hp,8);
});

const riggingTiers:[Blueprint[],number][]=[
  [[],30], [['lightRigging'],36], [['lightRigging','oceanSails'],42], [['lightRigging','oceanSails','stormRig'],45],
];
for(const [plans,cruise] of riggingTiers){
  test('a '+cruise+'-unit rig accelerates against rising water drag to its beam-wind speed in eight seconds',()=>{
    const w=boat(39,-Math.PI/2),s=w.ship;
    w.progress.blueprints.push(...plans);
    s.point=[340,610];
    steer(w,s.heading);
    // Fractions of the rig rating at seconds 1–7 for quadratic drag.
    for(const fraction of [.163280,.321587,.470536,.606776,.728209,.833973,.924253]){
      step(w,1000);close(s.speed,cruise*fraction);
    }
    step(w,999);assert.ok(s.speed<cruise-.001);
    step(w,1);assert.ok(Math.abs(s.speed-cruise)<1e-10);
    const [x,y]=s.point;
    step(w,500);
    close((s.point[0]-x)*2,28);close((y-s.point[1])*2,cruise);
    const motion=windMotion(s,windFor(w)),beam=Math.hypot(cruise,28);
    close(motion.speed,beam);close(motion.topSpeed,beam);
    steer(w,null);step(w,3000);
    const at=s.point;
    step(w,500);close((s.point[0]-at[0])*2,7);close(s.point[1],at[1]);
  });
}

test('an equipped sailfish builds on the upgraded cruising speed and coasts back down at expiry',()=>{
  const w=boat(39,Math.PI,'sailfish'),s=w.ship;
  w.progress.blueprints.push('lightRigging');
  steer(w,s.heading);step(w,8000);close(s.speed,36);
  const before=s.point;
  assert.ok(cast(w,0));
  close(s.speed,36);assert.deepEqual(s.point,before);
  step(w,1000);close(s.speed,90);
  step(w,334);close(s.speed,108);
  const x=s.point[0];step(w,500);
  close((x-s.point[0])*2,80); // A storm headwind costs 28 units per second.
  close(windMotion(s,windFor(w)).topSpeed,80);
  step(w,2166);
  close(s.speed,108);
  close(windMotion(s,windFor(w)).topSpeed,8);
  step(w,250);close(s.speed,90);
  step(w,750);close(s.speed,36);
});

test('sailfish propulsion ends at the exact sailing millisecond inside a step',()=>{
  const w=boat(30,0,'sailfish'),s=w.ship;
  w.progress.blueprints.push('oceanSails');
  assert.ok(cast(w,0));
  steer(w,0);s.voyage.ms=3983;s.anchorUntil=5000;s.speed=108;
  step(w,50);
  close(s.speed,108-72*.033);
  close(s.point[0]-800,108*.05-72*.033**2/2);
});

for(const [plans,cruise] of riggingTiers){
  test('sailfish on a '+cruise+'-unit rig stays adrift until held helm builds to triple speed in two seconds',()=>{
    const w=boat(30,0,'sailfish'),s=w.ship;
    w.progress.blueprints.push(...plans);
    assert.ok(cast(w,0));
    step(w,500);
    close(s.speed,0);close(s.point[0]-800,1);
    steer(w,0);
    step(w,1000);close(s.speed,cruise*1.5);
    step(w,1000);close(s.speed,cruise*3);
    steer(w,null);step(w,1500);close(s.speed,0);
  });
}

test('reapplying the helm resumes from the propulsion remaining after a short release',()=>{
  const w=boat(30,Math.PI),s=w.ship;
  s.anchorUntil=5000;
  steer(w,s.heading);step(w,2000);
  close(s.speed,9.647605);close(800-s.point[0],9.746862);
  steer(w,null);step(w,100);
  close(s.speed,3.647605);
  steer(w,s.heading);step(w,800);
  close(s.speed,7.504374);
});

test('automatic cruise supplies the held helm for both ordinary and sailfish acceleration',()=>{
  const w=boat(30,Math.PI,'sailfish'),s=w.ship;
  s.anchorUntil=7000;
  s.cruise=[{region:village,point:[400,480]}];
  step(w,2000);close(s.speed,9.647605);
  assert.ok(cast(w,0));close(s.speed,9.647605);
  step(w,1000);close(s.speed,54.647605);
  step(w,1000);close(s.speed,90);
  assert.equal(s.helm,null);assert.ok(s.cruise);
});

test('manual frame size does not change the distance during the sailfish ramp and expiry',()=>{
  const fine=boat(30,Math.PI,'sailfish'),coarse=structuredClone(fine);
  for(const [w,frame] of [[fine,16],[coarse,1000]] as const){
    w.ship.anchorUntil=10000;
    steer(w,w.ship.heading);
    const advance=(ms:number)=>{for(let t=0;t<ms;t+=frame)step(w,Math.min(frame,ms-t));};
    advance(1793);
    assert.ok(cast(w,0));
    advance(4557);
    // Area under the ordinary ramp, four-second fast sail and 557 ms of coasting.
    close(800-w.ship.point[0],335.20129);close(w.ship.speed,56.58);
  }
  close(fine.ship.speed,coarse.ship.speed);
  close(fine.ship.point[0],coarse.ship.point[0]);close(fine.ship.point[1],coarse.ship.point[1]);
});

for(const [effect,drive] of [['ordinary',45],['sailfish',135]] as const){
  test(effect+' automatic cruise compensates the crosswind at the upgraded full speed',()=>{
    const w=boat(39,0,effect==='sailfish'?effect:undefined),s=w.ship;
    w.progress.blueprints.push('lightRigging','oceanSails','stormRig');
    if(effect==='sailfish')assert.ok(cast(w,0));
    s.speed=drive;
    s.heading=cruiseHeading(s,windFor(w),-Math.PI/2);
    s.cruise=[{region:village,point:[800,300]}];
    const motion=windMotion(s,windFor(w));
    close(motion.velocity[0],0);
    close(motion.speed,motion.topSpeed);
    step(w,1000);
    close(s.point[0],800);close(480-s.point[1],motion.topSpeed);
    close(s.speed,drive);
  });
}

test('the moon current adds the same nine units to a boosted hull and is included in its cruise heading',()=>{
  const w=boat(30,0,'sailfish'),s=w.ship;
  s.region='月牙环礁';s.point=[1003,387];s.seed=3;
  w.progress.lights['月轮灯']='lit';w.progress.blueprints.push('lightRigging','oceanSails','stormRig');
  assert.ok(cast(w,0));
  s.speed=135;
  s.heading=cruiseHeading(s,windFor(w),-Math.PI/2);
  steer(w,s.heading);
  const withoutCurrent=structuredClone(w);
  delete withoutCurrent.progress.lights['月轮灯'];
  step(w,200);step(withoutCurrent,200);
  close(s.point[0],1003);
  close((s.point[0]-withoutCurrent.ship.point[0])*5,9/Math.SQRT2);
  close((s.point[1]-withoutCurrent.ship.point[1])*5,9/Math.SQRT2);
});

test('a held eastward helm gets underway without being blown backwards out of West Bay',()=>{
  const w=newWorld('normal');depart(w);const s=w.ship;s.seed=47;
  const x=s.point[0];steer(w,0);
  assert.equal(windFor(w).speed,28);assert.equal(windFor(w).heading,270);
  for(let i=0;i<80;i++){
    step(w,100);
    assert.ok(s.point[0]>=x,'lost ground at '+s.voyage.ms);
  }
  assert.ok(s.point[0]>x+8);
  close(windMotion(s,windFor(w)).velocity[0],2);
  steer(w,null);step(w,200);
  assert.ok(windMotion(s,windFor(w)).velocity[0]>0,'a tap of the helm must not instantly reverse the ship');
  steer(w,0);step(w,500);
  assert.ok(s.point[0]>x+8);
});

test('taking the helm brakes an existing gale drift before making headway',()=>{
  const w=boat(39,Math.PI),s=w.ship;
  step(w,1000);const x=s.point[0];steer(w,Math.PI);step(w,50);
  const vx=windMotion(s,windFor(w)).velocity[0];
  assert.ok(vx>0&&vx<7);
  step(w,950);assert.ok(windMotion(s,windFor(w)).velocity[0]<0);
  assert.ok(s.point[0]-x<1.5);
});

test('full sail adds the downwind vector at all eight points, including both diagonals',()=>{
  for(const [seed,wind] of [[17,6],[162,16],[39,28]]){
    for(let i=0;i<8;i++){
      const h=i*Math.PI/4,w=boat(seed,h),s=w.ship;
      s.point=[600,400];s.speed=30;steer(w,h);
      assert.equal(windFor(w).speed,wind);
      step(w,1000);
      close(s.point[0]-600,30*Math.cos(h)+wind);
      close(s.point[1]-400,30*Math.sin(h));
      close(windMotion(s,windFor(w)).speed,Math.hypot(s.point[0]-600,s.point[1]-400));
    }
  }
});

test('full helm retains momentum when turning from headwind to tailwind',()=>{
  const w=boat(39,Math.PI),s=w.ship;
  s.point=[400,400];s.speed=30;steer(w,Math.PI);step(w,100);steer(w,0);
  let speed=2;
  for(let i=0;i<30;i++){
    step(w,100);
    const current=windMotion(s,windFor(w)).speed;
    assert.ok(current-speed<1.1,'accelerated too quickly at '+s.voyage.ms);
    speed=current;
  }
  assert.ok(speed>12&&speed<35);
  step(w,4000);close(windMotion(s,windFor(w)).speed,58);
});

test('a weather front changes the target immediately and the ship gradually',()=>{
  const w=newWorld('normal');depart(w);const s=w.ship;s.seed=1657;steer(w,0);
  step(w,11840);close(windMotion(s,windFor(w)).speed,58);
  step(w,32);
  const motion=windMotion(s,windFor(w));
  close(motion.topSpeed,34);
  assert.ok(motion.speed>56&&motion.speed<=58);
  const saved=structuredClone(w),x=s.point[0];step(w,100);
  assert.ok(s.point[0]-x>5.4);
  step(w,1800);step(saved,1900);
  close(windMotion(s,windFor(w)).speed,34);
  close(saved.ship.point[0],s.point[0]);
});

test('coasting continues after the sails come down until the actual hull settles to leeway',()=>{
  const w=boat(39,0),s=w.ship;
  s.point=[500,400];s.speed=30;steer(w,0);
  step(w,100);
  steer(w,null);step(w,800);
  assert.equal(s.speed,0);
  const coast=windMotion(s,windFor(w));
  assert.ok(coast.speed>30);
  assert.equal(coast.coasting,true);
  step(w,2500);
  const drift=windMotion(s,windFor(w));
  close(drift.speed,7);assert.equal(drift.coasting,false);
});

test('manual and automatic helms both reach a true north track when crabbing into a gale',()=>{
  for(const automatic of [false,true]){
    const w=boat(39,0),s=w.ship;
    s.point=[600,400];s.heading=-Math.PI/2-Math.asin(28/30);
    if(automatic)s.cruise=[{region:village,point:[600,220]}];
    else steer(w,s.heading);
    step(w,8000);
    const start=s.point;
    step(w,1000);
    close(s.point[0],600);
    close(start[1]-s.point[1],10.77033);
  }
});
