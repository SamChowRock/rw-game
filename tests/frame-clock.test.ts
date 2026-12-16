import assert from 'node:assert/strict';
import test from 'node:test';
import {createFrameClock} from '../src/platform/frame-clock.ts';

test('输入先于较早的回调时间戳时，不重复推进航时',()=>{
  const clock=createFrameClock(0);
  assert.equal(clock.advance(102),102);
  assert.equal(clock.advance(100),0);
  assert.equal(clock.advance(116),14);
  let elapsed=0;
  for(let frame=1;frame<=540;frame++){
    const now=116+frame*1000/60;
    elapsed+=clock.advance(now+2)+clock.advance(now);
  }
  assert.equal(elapsed,9002);
});

test('显示器刷新率和时间戳精度不改变每秒 30 帧的长期目标',()=>{
  for(const hz of [60,120,144,165,240]){
    const clock=createFrameClock(0);
    let paints=0;
    for(let i=0;i<hz*60;i++){
      const now=Math.round(i*10000/hz)/10;
      if(clock.paintDue(now))paints++;
    }
    assert.equal(paints,1800,hz+' Hz');
  }
});

test('长帧或暂停后只画当前帧，不连续补画错过的帧',()=>{
  const clock=createFrameClock(0);
  assert.ok(clock.paintDue(0));
  assert.ok(clock.paintDue(30000));
  assert.ok(!clock.paintDue(30016.7));
  assert.ok(clock.paintDue(30033.3));
});
