import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';
import { chromium } from 'playwright-core';
import type { drawPassagePortrait } from '../../src/render/world-scene.ts';
import { wildlifeCatalog, type Species } from '../../src/world/passage-events.ts';

test('图鉴中每种生物都有可辨认的独立插图，缩略图不会截去头尾',async t=>{
  const browser=await chromium.launch({channel:'chrome',executablePath:process.env.CHROME_PATH});
  t.after(()=>browser.close());
  const page=await browser.newPage();
  const bundle=await build({entryPoints:['src/render/world-scene.ts'],bundle:true,write:false,globalName:'scene'});
  await page.addScriptTag({content:bundle.outputFiles[0].text});
  const issues=await page.evaluate(kinds=>{
    const {scene}=window as unknown as {scene:{drawPassagePortrait:typeof drawPassagePortrait}};
    const canvas=document.createElement('canvas'),c=canvas.getContext('2d',{willReadFrequently:true})!;
    const images=new Set<string>(),issues:string[]=[];
    for(const kind of kinds){
      scene.drawPassagePortrait(canvas,kind);
      const {width,height}=canvas,pixels=c.getImageData(0,0,width,height).data;
      let ink=0,clipped=false;
      for(let y=0;y<height;y++)for(let x=0;x<width;x++){
        const i=4*(y*width+x);
        // Ignore the low-contrast background ripples.
        if([0,1,2].every(channel=>Math.abs(pixels[i+channel]-pixels[channel])<=50))continue;
        ink++;
        if(x<4||y<4||x>=width-4||y>=height-4)clipped=true;
      }
      const image=canvas.toDataURL();
      if(ink<width*height*.04)issues.push(kind+' 缩略图太淡或空白');
      if(clipped)issues.push(kind+' 插图没有留出边距');
      if(images.has(image))issues.push(kind+' 重复插图');
      images.add(image);
    }
    return issues;
  },Object.keys(wildlifeCatalog) as Species[]);
  assert.deepEqual(issues,[]);
});
