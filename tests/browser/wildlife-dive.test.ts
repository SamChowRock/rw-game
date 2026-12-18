import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';
import { chromium } from 'playwright-core';
import { depart, newWorld } from '../../src/world/harbor.ts';
import type { createWorldScene } from '../../src/render/world-scene.ts';
import type { PassageEvent } from '../../src/world/passage-events.ts';

for(const webgl of [true,false])test((webgl?'WebGL':'Canvas')+' · 生物在船头前下潜，贴船可见，驶过后浮起',async t=>{
  const browser=await chromium.launch({channel:'chrome',executablePath:process.env.CHROME_PATH});
  t.after(()=>browser.close());
  const page=await browser.newPage({reducedMotion:webgl?'no-preference':'reduce'});
  const bundle=await build({entryPoints:['src/render/world-scene.ts'],bundle:true,write:false,globalName:'scene'});
  await page.addScriptTag({content:bundle.outputFiles[0].text});
  const w=newWorld('normal');
  w.progress.tutorial=true;
  depart(w);
  Object.assign(w.ship,{region:'潮门湾',point:[1500,1400],heading:0,seed:1});
  w.ship.voyage.passage={random:181,remaining:2000,bag:[],recent:[],active:[]};
  const result=await page.evaluate(({w,webgl})=>{
    function canvas(){
      const node=document.createElement('canvas');
      node.width=1200;node.height=800;document.body.append(node);return node;
    }
    const ocean=canvas(),chart=canvas(),c=chart.getContext('2d',{willReadFrequently:true})!;
    if(!webgl)ocean.getContext('2d');
    const {scene}=window as unknown as {scene:{createWorldScene:typeof createWorldScene}};
    const draw=scene.createWorldScene(ocean,chart),s=w.ship,events=s.voyage.passage!.active;
    const fish:PassageEvent={kind:'mullet',point:[1500,1400],expiresAt:45000};
    // Compare the animal to the same frame without it, in a strip excluding
    // the surface nameplate. Keep the encounter fixed and drive past it.
    function pixels(event:PassageEvent,gap:number,y:number,offset=0,x=0){
      s.point=[1500-gap,1400+offset];
      function sample(){
        draw(w);
        return c.getImageData(600+(gap+x)*2-32,400+y*2-10,64,20).data;
      }
      const water=sample();
      events.push(event);
      const sighting=sample();
      events.pop();
      let count=0;
      for(let i=0;i<water.length;i+=4){
        if(Math.abs(water[i+1]-sighting[i+1])+Math.abs(water[i+2]-sighting[i+2])>40)count++;
      }
      return count;
    }
    const far=pixels(fish,100,0),near=pixels(fish,35,0);
    const beside=pixels(fish,0,28),past=pixels(fish,-10,28);
    const cargo=pixels({...fish,kind:'cargo'},35,0);
    // Approach from the west, then turn into the fish's original escape path.
    pixels(fish,70,0);
    for(let dx=56;dx>0;dx-=4)pixels(fish,dx,0,(56-dx)/2);
    const turning=pixels(fish,0,-24,28,24);
    const surfaced=pixels(fish,-100,0);
    const squid:PassageEvent={...fish,kind:'fireflySquid'};
    const squidDay=pixels(squid,0,28);
    w.progress.sunMs=300000;w.progress.lampOff=true;
    const hidden=pixels(fish,125,0),night=pixels(fish,0,28);
    const squidNight=pixels(squid,0,28);
    return {far,near,beside,past,surfaced,cargo,turning,hidden,night,squidDay,squidNight,point:fish.point};
  },{w,webgl});
  const report=JSON.stringify(result);
  assert.ok(result.far>350&&result.near<result.far*.25,report);
  assert.ok(result.beside>150&&result.past>150&&result.night>150,report);
  assert.ok(result.surfaced>350&&result.cargo>250,report);
  assert.ok(result.turning>150,report);
  assert.ok(result.squidDay===0&&result.squidNight>150,report);
  assert.equal(result.hidden,0,report);
  assert.deepEqual(result.point,[1500,1400]);
});
