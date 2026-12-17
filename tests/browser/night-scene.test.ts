import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';
import { chromium } from 'playwright-core';
import { depart, newWorld } from '../../src/world/harbor.ts';
import type { createWorldScene } from '../../src/render/world-scene.ts';

for(const webgl of [true,false])test((webgl?'WebGL':'Canvas')+' · 夜航按船灯方向照出漂流物，保留已测岛岸和危险警示',async t=>{
  const browser=await chromium.launch({channel:'chrome',executablePath:process.env.CHROME_PATH});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:1366,height:768},reducedMotion:'reduce'});
  const bundle=await build({entryPoints:['src/render/world-scene.ts'],bundle:true,write:false,globalName:'scene'});
  await page.addScriptTag({content:bundle.outputFiles[0].text});
  const w=newWorld('normal');
  w.progress.tutorial=true;
  w.progress.visited.push('潮门湾');
  depart(w);
  Object.assign(w.ship,{region:'潮门湾',point:[1500,1400],heading:0,seed:1});
  w.ship.voyage.passage={random:181,remaining:2000,bag:[],recent:[],active:[]};
  const result=await page.evaluate(({w,webgl})=>{
    function canvas(){
      const node=document.createElement('canvas');
      node.width=1200;node.height=800;document.body.append(node);return node;
    }
    const ocean=canvas(),chart=canvas(),buffer=canvas().getContext('2d',{willReadFrequently:true})!;
    if(!webgl)ocean.getContext('2d');
    const {scene}=window as unknown as {scene:{createWorldScene:typeof createWorldScene}};
    const draw=scene.createWorldScene(ocean,chart),s=w.ship,p=w.progress,events=s.voyage.passage!.active;
    function sample(dx:number,dy:number){
      draw(w);
      buffer.clearRect(0,0,1200,800);
      buffer.drawImage(ocean,0,0);buffer.drawImage(chart,0,0);
      // 2 px per world unit. Read just the object, not the label.
      return buffer.getImageData(600+2*dx-16,400+2*dy-16,32,32).data;
    }
    function red(data:Uint8ClampedArray){
      let sum=0;
      for(let i=0;i<data.length;i+=4)sum+=data[i];
      return sum/(data.length/4);
    }
    function difference(a:Uint8ClampedArray,b:Uint8ClampedArray){
      let sum=0;
      for(let i=0;i<a.length;i+=4)sum+=Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2]);
      return sum/(a.length/4);
    }
    function revealed(kind:'mailbag'|'logs'){
      const before=sample(125,0);
      events.push({kind,point:[1625,1400],expiresAt:45000});
      const after=sample(125,0);
      events.pop();
      return difference(before,after);
    }
    p.sunMs=300000;
    const forward=revealed('mailbag'),glow=red(sample(65,0));
    s.heading=Math.PI;
    const aft=revealed('mailbag'),warning=revealed('logs');
    s.heading=0;
    p.lampOff=true;
    const dark=revealed('mailbag'),off=red(sample(65,0));
    // The west arm of the hooked coast is at (1025,1820). At night an
    // uncharted coast outside our view shouldn't match the surveyed one.
    s.point=[1150,1820];
    const unknown=sample(-125,0);
    p.charts['潮门湾']={places:[],cells:{'21,37':1}};
    const known=sample(-125,0);
    // A charted raft outside the light keeps a faint position mark only.
    s.point=[735,1000];
    const hidden=sample(125,0);
    p.charts['潮门湾'].places.push('潮门湾/raft/2');
    const marker=sample(125,0);
    delete p.lampOff;
    const buoy=sample(125,0);
    s.point=[1500,1400];
    p.sunMs=0;
    const day=revealed('mailbag');
    return {forward,aft,warning,day,dark,glow,off,coast:difference(known,unknown),
      marker:difference(hidden,marker),buoy:difference(marker,buoy)};
  },{w,webgl});
  const report=JSON.stringify(result);
  assert.ok(result.forward>20&&result.day>20,report);
  assert.ok(result.aft<1&&result.dark<1,report);
  assert.ok(result.warning>10,report);
  assert.ok(result.glow>result.off+12,report);
  assert.ok(result.coast>20,report);
  assert.ok(result.marker>1&&result.marker<35&&result.buoy>45,report);
});
