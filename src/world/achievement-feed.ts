import { aids, gear, isAid } from '../game/campaign.ts';
import { seals } from './labels.ts';
import { oceanLights, oceanRegions, worldCoverage } from './survey.ts';
import type { Progress, World } from './types.ts';

type Notice={title:string;detail:string};

const victoryDetail=`已通航 ${oceanRegions.length} 片海区，点亮全部 ${oceanLights.length} 座海峡航标。`;
export function victoryRecord(p:Progress):Notice|undefined{
  if(p.won){
    const history=p.originalWorldVictory?'原海图的通关记录已保留。':'';
    return {title:'点亮全世界',detail:victoryDetail+history+'按 M 查看全球邮路，回港可领四区船帆、接渡客。可以继续探港和救援。'};
  }
  if(p.originalWorldVictory){
    const {seas,lights}=worldCoverage(p);
    return {title:'点亮全世界 · 原海图',detail:`原海图 16 片海区、24 座航标已完成。扩展海图已通航 ${seas}/${oceanRegions.length} 片海区，点亮 ${lights}/${oceanLights.length} 座航标。`};
  }
}
export function createAchievementFeed(initial:World,show:(notice:Notice|null)=>void) {
  let current=initial,settlement=initial.ship.settlement,won=initial.progress.won;
  const pending:Notice[]=[];
  let remaining=0;

  function next() {
    const notice=pending.shift();
    remaining=notice?5000:0;
    show(notice??null);
  }
  function sync(world:World) {
    const result=world.ship.settlement;
    if(world!==current) {
      // Loading a different snapshot establishes a baseline for future unlocks.
      pending.length=0;remaining=0;show(null);
    } else {
      if(world.progress.won&&!won)
        pending.push({title:'点亮全世界',detail:victoryDetail});
      if(result&&result!==settlement) {
        for(const id of result.fresh) {
          const rewards:string[]=[gear[id].name];
          for(const aid of result.freshAids??[])
            if(isAid(aid)&&aids[aid].seal===id)rewards.push(gear[aid].name);
          pending.push({title:seals[id][0],detail:result.port+' · 获得'+rewards.join('、')});
        }
      }
      if(!remaining&&pending.length)next();
    }
    current=world;settlement=result;won=world.progress.won;
  }
  function tick(ms:number) {
    if(remaining>0) {
      remaining-=ms;
      if(remaining<=0)next();
    }
  }
  return {sync,tick};
}
