import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {build} from 'esbuild';
import {chromium} from 'playwright-core';
import {depart,newWorld} from '../../src/world/harbor.ts';
import type {createWorldScene} from '../../src/render/world-scene.ts';
import type {createMiniChart} from '../../src/render/mini-chart.ts';
import type {createChartDialog} from '../../src/world/chart-dialog.ts';

test('试航测线随航口转向，夜航横漂仍可见。两张海图只提示当前目标，不绘入未知海域',async t=>{
  const bundle=await build({stdin:{contents:`
    export {createWorldScene} from './src/render/world-scene.ts';
    export {createMiniChart} from './src/render/mini-chart.ts';
    export {createChartDialog} from './src/world/chart-dialog.ts';
  `,resolveDir:process.cwd()},bundle:true,write:false,globalName:'trialView'});
  const browser=await chromium.launch({channel:'chrome',executablePath:process.env.CHROME_PATH});
  t.after(()=>browser.close());
  const p=await browser.newPage({viewport:{width:1366,height:768},reducedMotion:'reduce'});
  const html=await readFile(new URL('../../index.html',import.meta.url),'utf8');
  await p.setContent(html.replace(/<script .*?<\/script>|<link .*?>/g,''));
  await p.addScriptTag({content:bundle.outputFiles[0].text});
  const w=newWorld('normal');
  w.progress.tutorial=true;
  w.progress.visited.push('裂冰峡','长雷洋');
  w.progress.sunMs=300000;w.progress.lampOff=true;
  depart(w);
  const result=await p.evaluate(w=>{
    type Views={createWorldScene:typeof createWorldScene;createMiniChart:typeof createMiniChart;createChartDialog:typeof createChartDialog};
    const {trialView}=window as unknown as {trialView:Views};
    function canvas(width:number,height:number){
      const node=document.createElement('canvas');
      node.width=width;node.height=height;document.body.append(node);return node;
    }
    const ocean=canvas(1200,800),chart=canvas(1200,800),mini=canvas(180,100);
    ocean.getContext('2d');
    const c=chart.getContext('2d')!,button=document.createElement('button');
    const draw=trialView.createWorldScene(ocean,chart),paint=trialView.createMiniChart(mini,button);
    document.getElementById('scene')!.hidden=false;
    const atlas=trialView.createChartDialog(()=>w,()=>{},()=>{});
    const before=JSON.stringify(w.progress.charts),s=w.ship;
    function sample(horizontal:boolean){
      const sea=horizontal?'裂冰峡':'长雷洋';
      s.voyage.headSea=horizontal?'裂冰灯':'雷鸣灯';
      // Each gate is 8 units inside the boundary. Both ships have made 120
      // units of inward progress and slipped 150 units across the channel.
      Object.assign(s,{region:sea,point:horizontal?[1850,1772]:[128,1190],lastPort:horizontal?'霜桥港':'燕尾渡'});
      const band=()=>horizontal?c.getImageData(455,277,290,7).data:c.getImageData(717,255,7,290).data;
      draw(w);const normal=band();
      Object.assign(s,{waveTrial:{sea,stage:'sampling',depth:0}});
      draw(w);const measured=band();
      paint(w,true);atlas.open();
      const detail=document.getElementById('atlas-selection')!.textContent;
      atlas.close();
      const label=button.getAttribute('aria-label');
      delete s.waveTrial;
      draw(w);paint(w,true);
      const cleared=band();
      return {detail,label,cleared:button.getAttribute('aria-label'),
        changed:measured.filter((n,i)=>Math.abs(normal[i]-n)>40).length,
        stale:cleared.filter((n,i)=>Math.abs(normal[i]-n)>40).length};
    }
    return {samples:[sample(true),sample(false)],charted:before!==JSON.stringify(w.progress.charts)};
  },w);
  assert.equal(result.charted,false);
  for(const item of result.samples){
    assert.ok(item.changed>150,JSON.stringify(item));
    assert.ok(item.stale<10,JSON.stringify(item));
    assert.match(item.detail!,/逆浪试航/);
    assert.match(item.label!,/逆浪试航/);
    assert.doesNotMatch(item.cleared!,/逆浪试航/);
  }
});
