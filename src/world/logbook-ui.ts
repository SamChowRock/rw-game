import { el, write } from './dom.ts';
import { optionalLights } from './outer-chapters.ts';
import { canRecalibrate, clockText, trialIds, trialRules } from './logbook.ts';
import { mainChapters } from './quests.ts';
import type { World } from './types.ts';

export function showTimes(w:World){
  const p=w.progress,t=p.playtime;
  write('active-time',clockText(t?.totalMs??0));
  write('time-label',!t||t.partial?'本次更新后累计':'本局累计');
  write('first-win-time',t?.victoryMs!==undefined?'首次胜利 '+clockText(t.victoryMs):p.won?'此前已通关，暂无首胜计时':'');
  const rows=el('chapter-times');
  const current=mainChapters.findIndex(q=>p.quests[q.id]!=='claimed');
  const count=current<0?mainChapters.length:current+1;
  if(rows.children.length!==count){
    rows.replaceChildren(...mainChapters.slice(0,count).map(({title},i)=>{
      const row=document.createElement('li'),name=document.createElement('span');
      name.textContent=(i+1)+' · '+title;
      row.append(name,document.createElement('b'));
      return row;
    }));
  }
  for(let i=0;i<count;i++){
    const row=rows.children[i],ms=t?.chapters[i];
    const label=(i===current?'进行中 · ':'')+(ms||i===current?clockText(ms??0):'暂无记录');
    if(row.lastElementChild!.textContent!==label)row.lastElementChild!.textContent=label;
  }
}
export function showLogbook(w:World){
  const {progress:p,ship:s}=w,v=s.voyage,log=v.log;
  const lights=optionalLights(w);
  el('optional-lights').hidden=!lights.length;
  write('optional-lights',lights.length?'顺路补灯 · '+lights.slice(0,2).join('、')+'。从本侧灯湾就能点亮，可留到终章。':'');
  const trial=el('gear-trials');
  trial.hidden=p.quests['main-first']!=='claimed';
  if(!trial.hidden){
    const done=p.trials??[];
    write('trial-summary','船具挑战 · '+done.length+'/'+trialIds.length+'　每项首次抵港 +1 金币');
    el('trial-list').replaceChildren(...trialIds.map(id=>{
      const row=document.createElement('li'),name=document.createElement('b');
      const rule=trialRules[id],unlocked=p.aids.includes(rule.skill);
      const met=log?.trials.includes(id)&&s.phase!=='lost'&&(id!=='sounding'||!v.groundings);
      const retry=id==='sounding'&&s.phase!=='port'&&v.groundings>0;
      const again=id==='anchor'&&canRecalibrate(w);
      const text=done.includes(id)?'已领奖':met?'待抵港':!unlocked?'第 '+rule.chapter+' 章解锁':
        retry||s.phase==='lost'?'下航次再试':again?'可复校':'可挑战';
      name.textContent=rule.name+' · '+text;
      row.classList.toggle('complete',done.includes(id));
      row.append(name,document.createTextNode(again?'海峡航标全亮。空舱靠近亮灯，定点抛锚后在绿区按空格复校。':rule.hint));
      return row;
    }));
  }
  const receipt=s.phase==='port'&&s.settlement&&log;
  el('trip-report').hidden=!receipt;
  if(receipt){
    const report=s.settlement?.waveReceipt;
    el('trip-wave').hidden=!report;
    if(report)write('trip-wave','逆浪试航 · '+report.sea+' '+report.depth+' 单位　+'+report.coins+' 金币（已计入净收入）');
    write('trip-title',log.partial?'续玩起算 → '+s.lastPort:log.from+' → '+s.lastPort);
    write('trip-length',Math.round(log.distance).toLocaleString('zh-CN')+' 单位');
    write('trip-time',clockText(v.ms-(log.partial?.ms??0)));
    write('trip-earnings',(log.coins>0?'+':'')+log.coins+' 金币');
    write('trip-rescued',log.rescued+' 人');
    write('trip-discovered',log.known+' 处');
    write('trip-lights',(v.lights-(log.partial?.lights??0))+' 座');
    write('trip-trials',log.trials.length?'挑战完成 · '+log.trials.map(id=>trialRules[id].name).join('、')+'　+'+log.trials.length+' 金币（已计入净收入）':'');
  }
}
