import test from 'node:test';
import assert from 'node:assert/strict';
import { tracks } from '../src/game/exploration.ts';
import { waters, worldSize } from '../src/game/waters.ts';
import { courseCamera, helmAt } from '../src/render/camera.ts';
import { channel } from '../src/game/channels.ts';
import { reachCount, mapId } from '../src/game/atlas.ts';
import { trimLimit } from '../src/game/wind.ts';

test('每关十二片水域，中心线与所有支流始终向东；镜头后界内船位可见',()=>{
  assert.equal(waters.length,10*reachCount);
  for (let level=1;level<=10;level++) {
    let total=0;
    for (let reach=0;reach<reachCount;reach++) {
      const id=mapId({level,reach}), track=tracks[id-1], camera=courseCamera(track);
      total+=track.total;
      for(const aspect of [.85,1.7,2.5]) {
        let prevX=-Infinity, prevView=-Infinity;
        for(let i=0;i<=80;i++) {
          const f=i/80,v=camera(f,aspect), x=track.position(f)[0];
          assert.ok(x>prevX && v.x>prevView);
          assert.ok(v.x>=0 && v.x+v.width<=worldSize.width+1e-6);
          for(const df of [-85/track.total,0,85/track.total]) {
            const at=Math.max(0,Math.min(1,f+df));
            for(const lane of [-1,1]) {
              const ship=track.lanePosition(at,lane),[px,py]=ship,v=camera(f,aspect,ship);
              assert.ok(px>=v.x && px<=v.x+v.width && py>=v.y && py<=v.y+v.height,'camera '+[id,f,aspect,px,py].join('/'));
              if(df===0) assert.equal(px,x);
            }
          }
          prevX=x;prevView=v.x;
        }
      }
    }
    assert.ok(total>=10*tracks[level-1].total);
  }
});

test('首航开阔段占海图高度至少七成，十道可直接操舵，单道峡口无法横移',()=>{
  const track=tracks[0], f=.075, view=courseCamera(track)(f,1.7);
  const center=track.position(f), a=track.lanePosition(f,-1),b=track.lanePosition(f,1);
  assert.ok(Math.abs(a[1]-b[1])/view.height>5);
  assert.equal(channel(1,f).lanes.length,10);
  assert.equal(helmAt(a,center,a,b),-1);assert.equal(helmAt(b,center,a,b),1);
  assert.equal(channel(1,.39).lanes.length,3);
  assert.equal(channel(1,.423).lanes.length,1);
  assert.deepEqual(track.lanePosition(.423,-1),track.lanePosition(.423,1));
});
