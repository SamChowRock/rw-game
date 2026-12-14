import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';
import { chromium } from 'playwright-core';
import { depart, newWorld } from '../../src/world/harbor.ts';
import type { createWorldScene } from '../../src/render/world-scene.ts';

// Compare the actual rendered water, away from routes, land, the sight ring and the hull.
for(const webgl of [true,false])test((webgl?'WebGL':'Canvas')+' · 海面随船位移动，侧漂与倒退显示实际航迹',async t=>{
  const browser=await chromium.launch({channel:'chrome',executablePath:process.env.CHROME_PATH});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  const bundle=await build({entryPoints:['src/render/world-scene.ts'],bundle:true,write:false,globalName:'scene'});
  await page.addScriptTag({content:bundle.outputFiles[0].text});
  const w=newWorld('normal');depart(w);
  Object.assign(w.ship,{seed:39,heading:Math.PI,point:[800,400]}); // Storm blowing east, bow pointing west.
  const measure=()=>page.evaluate(({w,webgl})=>{
    function canvas(){
      const node=document.createElement('canvas');
      node.width=1200;node.height=800;
      document.body.append(node);return node;
    }
    const ocean=canvas(),chart=canvas(),buffer=canvas().getContext('2d')!;
    if(!webgl)ocean.getContext('2d'); // Select the real non-WebGL path.
    const {scene}=window as unknown as {scene:{createWorldScene:typeof createWorldScene}};
    const draw=scene.createWorldScene(ocean,chart);
    let paintedOcean=false;
    function frame(){
      draw(w);
      buffer.clearRect(0,0,1200,800);
      buffer.drawImage(ocean,0,0);
      paintedOcean=buffer.getImageData(0,0,1,1).data[1]>0;
      buffer.drawImage(chart,0,0);
      return buffer.getImageData(0,0,1200,800).data;
    }
    const initial=frame();
    w.ship.point=[813,407];
    const moved=frame();
    // At this scale a translation of (13,7) moves the sea left 26 px and up 14 px.
    function error(sample:Uint8ClampedArray,dx:number,dy:number){
      let difference=0;
      for(let y=214;y<320;y++)for(let x=460;x<740;x++){
        const i=(y*1200+x)*4+1;
        difference+=Math.abs(initial[i]-sample[i+(dy*1200+dx)*4]);
      }
      return difference;
    }
    w.ship.point=[800,400];w.ship.phase='moored';
    const stopped=frame();
    w.ship.phase='sailing';w.ship.heading=Math.PI/2;
    const sideways=frame();
    // Only the direction of travel is east of the hull in both cases.
    function eastOfHull(pixels:Uint8ClampedArray){
      let visible=0;
      for(let y=382;y<418;y++)for(let x=644;x<684;x++){
        const i=(y*1200+x)*4+1;
        if(Math.abs(pixels[i]-stopped[i])>45)visible++;
      }
      return visible;
    }
    // Half a second of this storm at 2 px per world unit carries the crests 57 px east.
    w.ship.voyage.ms+=500;
    const later=frame();
    return {paintedOcean,fixed:error(moved,0,0),shifted:error(moved,-26,-14),
      still:error(later,0,0),downwind:error(later,57,0),
      reverse:eastOfHull(initial),sideways:eastOfHull(sideways)};
  },{w,webgl});
  const result=await measure();
  assert.equal(result.paintedOcean,webgl);
  assert.ok(result.downwind<result.still*.65,'浪脊未随风前进 '+JSON.stringify(result));
  assert.ok(result.reverse>20&&result.sideways>20,'缺少实际漂移方向 '+JSON.stringify(result));
  await page.emulateMedia({reducedMotion:'reduce'});
  const reduced=await measure();
  assert.ok(reduced.shifted<reduced.fixed*.3,'海面锁定在镜头上 '+JSON.stringify(reduced));
  assert.ok(reduced.still<reduced.downwind*.1,'减少动画时浪脊仍在推进 '+JSON.stringify(reduced));
});
