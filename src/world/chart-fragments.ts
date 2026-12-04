import { regions } from './atlas.ts';
import { savePointName } from './harbor.ts';
import { missingChartHint, missingChartQuest } from './quests.ts';
import { chartFragmentCount } from './shop-ledger.ts';
import { cellSize, surveyTile } from './survey.ts';
import type { World } from './types.ts';

export const chartFragment={
  id:'chart-fragment',name:'海图碎片',kind:'测绘道具',
  effect:'在正式港或友岛岸上，从所在海区的小地图随机抄录一幅。抽中已绘图幅也会消耗 1 片。',
} as const;
const cellsPerSide=8,tileSize=cellsPerSide*cellSize;

export function chartFragmentUseReason(w:World){
  if(!chartFragmentCount(w))return '背包里没有海图碎片。';
  if(!savePointName(w))return '请停靠正式港或登上友岛后使用海图碎片。';
  const sea=w.ship.region,missing=missingChartQuest(w.progress,sea);
  return missing?'尚未取得'+sea+'小地图。'+missingChartHint(w.progress,missing):'';
}
export function useChartFragment(w:World,random=Math.random):boolean{
  const reason=chartFragmentUseReason(w);
  if(reason){w.ship.message=reason;return false;}
  const r=regions[w.ship.region];
  const columns=Math.ceil(r.width/tileSize),rows=Math.ceil(r.height/tileSize);
  // Draw from the whole sea each time. Fully charted tiles stay in the pool.
  const index=Math.floor(random()*(columns*rows));
  const column=index%columns,row=Math.floor(index/columns);
  const added=surveyTile(w.progress,r,column,row,cellsPerSide);
  w.progress.shop.chartSpent++;
  const address=String.fromCharCode(65+column)+(row+1);
  const left=column*tileSize,top=row*tileSize;
  const right=Math.min(left+tileSize,r.width),bottom=Math.min(top+tileSize,r.height);
  w.ship.message='已使用 1 片海图碎片，'+r.id+' '+address+' 图幅（向东 '+left+'–'+right+'，向南 '+top+'–'+bottom+'），新增 '+added+' 格。剩余 '+chartFragmentCount(w)+' 片。';
  return true;
}
export function discardChartFragments(w:World,count:number):boolean{
  if(w.ship.phase==='setup'||!Number.isSafeInteger(count)||count<1||count>chartFragmentCount(w))return false;
  w.progress.shop.chartSpent+=count;
  w.ship.message='已抛弃海图碎片 ×'+count+'。';
  return true;
}
