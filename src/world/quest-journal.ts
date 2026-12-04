import { button, el, write } from './dom.ts';
import { canChoosePostRoute, choosePostRoute, firstPostChapter, postRoutes, replyPost } from './post.ts';
import { acceptQuest, claimQuest, questJournal, type QuestEntry } from './quests.ts';
import type { Ship, World } from './types.ts';

const stateLabel:Record<QuestEntry['state'],string>={
  available:'可领取',active:'已领取',ready:'待交付',claimed:'已领奖',locked:'本局未选',
};

function kindLabel(q:QuestEntry,chapters:QuestEntry[]){
  if(q.kind==='main')return '主线 · 第 '+(chapters.indexOf(q)+1)+' 章';
  return q.kind==='route'?'分区主线':'支线 · '+q.location;
}

function payout(q:QuestEntry){
  if(!q.charts.length)return q.reward;
  const charts=q.charts.join('、')+'小地图';
  return [q.reward,charts].filter(Boolean).join('、');
}

export function featuredQuest(rows:QuestEntry[],ship:Ship){
  const pending=rows.filter(q=>q.state!=='claimed'&&q.state!=='locked');
  const underway=pending.filter(q=>q.state==='active'||q.state==='ready');
  return pending.find(q=>ship.phase==='ashore'&&q.location===ship.berth)
    ??underway.find(q=>q.kind==='main')
    ??underway.find(q=>q.id===replyPost.id)
    ??underway.find(q=>q.kind==='route')
    ??pending.find(q=>q.kind!=='route'&&(q.canAccept||q.canClaim))
    ??pending.find(q=>q.kind!=='route');
}

function actionLabel(q:QuestEntry){
  if(q.id===firstPostChapter.id&&q.canClaim)return '递交首封信并领奖';
  if(q.id===replyPost.id)return q.canClaim?'交回信':'捎上回信';
  return q.canClaim?'交付并领奖':q.kind==='side'?'领取支线':'领取主线';
}

function record(q:QuestEntry,chapters:QuestEntry[]){
  const row=document.createElement('div'),title=document.createElement('dt'),body=document.createElement('dd');
  title.textContent=q.kind==='route'?q.title:kindLabel(q,chapters)+'　'+q.title;
  if(q.state==='locked'){
    body.textContent=stateLabel.locked+' · '+q.hint;
  }else if(q.kind==='route'&&q.state==='available'){
    const goal=document.createElement('p'),charts=document.createElement('p');
    goal.textContent=q.goal;
    charts.textContent='小地图　'+q.charts.join('、');
    const details=document.createElement('details'),label=document.createElement('summary');
    const progress=document.createElement('p'),pages=document.createElement('p');
    label.textContent='查看点灯进度与改装图页';
    progress.textContent=q.progress+' · '+q.hint;
    pages.textContent=q.reward;
    details.append(label,progress,pages);
    body.append(goal,charts,details);
  }else if(q.state==='claimed'){
    body.textContent=payout(q);
  }else{
    const progress=document.createElement('strong'),goal=document.createElement('p'),next=document.createElement('p');
    const terms=document.createElement('p');
    progress.textContent=stateLabel[q.state]+' · '+q.progress;
    goal.textContent=q.goal;
    next.textContent='下一步　'+q.hint;
    terms.textContent='奖励　'+payout(q)+'　·　领奖地点　'+q.location;
    body.append(progress,goal,next,terms);
  }
  row.append(title,body);
  return row;
}

export function createQuestJournal(
  act:(command:(w:World)=>unknown)=>void,
  confirmAction:(title:string,detail:string,proceed:()=>void)=>void,
){
  const journal=el('quest-journal'),feature=el('quest-current'),title=el('quest-title');
  const action=button('quest-action'),track=button('quest-track'),history=el('quest-history');
  const postalChoices=el('quest-post-routes');
  let current:QuestEntry|undefined,previous='';

  for(const route of postRoutes){
    const pick=document.createElement('button'),name=document.createElement('strong'),course=document.createElement('span');
    pick.type='button';name.textContent=route.name;course.textContent=route.home+' → '+route.lamp+' → '+route.port;
    pick.append(name,course);
    pick.onclick=()=>{act(w=>choosePostRoute(w,route.id));title.focus({preventScroll:true});};
    postalChoices.append(pick);
  }

  // A focused disclosure uses Space even when the ship is in range of a beacon.
  journal.addEventListener('keydown',e=>{
    if(e.code==='Space'&&e.target instanceof HTMLElement&&e.target.closest('summary,button'))e.stopPropagation();
  });
  function submit(q:QuestEntry,trigger:HTMLButtonElement){
    const focused=document.activeElement===trigger;
    act(w=>q.canClaim?claimQuest(w,q.id):acceptQuest(w,q.id));
    if(focused)(current?title:el('quest-history-label')).focus({preventScroll:true});
  }
  action.onclick=()=>{if(current)submit(current,action);};

  return (w:World)=>{
    const rows=questJournal(w),s=w.ship;
    const snapshot=JSON.stringify([s.phase,s.berth,rows]);
    if(previous===snapshot)return;
    previous=snapshot;
    const chapters=rows.filter(q=>q.kind==='main');
    const pending=rows.filter(q=>q.kind!=='route'&&q.state!=='claimed');
    const routes=rows.filter(q=>q.kind==='route');
    const selected=routes.filter(q=>q.state!=='available'&&q.state!=='locked');
    current=featuredQuest(rows,s);
    const secondary=pending.filter(q=>q!==current);
    const local=secondary.filter(q=>q.canAccept||q.canClaim);
    const others=secondary.filter(q=>!q.canAccept&&!q.canClaim),claimed=rows.filter(q=>q.state==='claimed');
    journal.hidden=!rows.length;
    feature.hidden=!current;
    track.hidden=!current;
    postalChoices.hidden=current?.id!==firstPostChapter.id||!canChoosePostRoute(w);
    if(current){
      const q=current;
      feature.dataset.state=q.state;
      feature.dataset.kind=track.dataset.kind=q.kind;
      track.dataset.state=q.state;
      write('quest-kind',kindLabel(q,chapters));write('quest-state',stateLabel[q.state]);
      write('quest-title',q.title);write('quest-goal',q.goal);write('quest-progress',q.progress);
      write('quest-hint',q.nextStop?'下一站　'+q.nextStop+'。'+q.hint:'下一步　'+q.hint);
      write('quest-reward','奖励　'+payout(q));
      write('quest-desk','领奖地点　'+q.location);
      action.hidden=!q.canAccept&&!q.canClaim;
      if(!action.hidden)write('quest-action',actionLabel(q));
      if(!track.hidden){
        write('quest-track-title',(q.kind==='side'?'支线':'主线')+' · '+q.title);
        write('quest-track-progress',q.nextStop?'下一站 '+q.nextStop:q.state==='ready'?'待交付':q.state==='available'?'待领取':q.progress);
      }
    }
    const localList=el('quest-local');
    localList.hidden=!local.length;
    localList.replaceChildren(...local.map(q=>{
      const row=document.createElement('div'),detail=document.createElement('details');
      const label=document.createElement('summary'),terms=document.createElement('p'),take=document.createElement('button');
      label.textContent=q.title;terms.textContent=q.goal+' 奖励　'+payout(q);
      detail.append(label,terms);
      take.type='button';take.textContent=actionLabel(q);take.onclick=()=>submit(q,take);
      row.append(detail,take);
      return row;
    }));
    const choices=routes.filter(q=>q!==current&&q.state!=='claimed');
    el('quest-routes').hidden=!choices.length;
    el('quest-route-note').hidden=selected.length>0;
    write('quest-routes-label',selected.length
      ? '分区绘图 · 本局已选'+selected.map(q=>q.title).join('、')
      : '分区绘图 · 本局三选一');
    el('quest-route-list').replaceChildren(...choices.map(q=>{
      const row=record(q,chapters);
      if(q.canAccept||q.canClaim){
        const b=document.createElement('button');
        b.type='button';b.dataset.quest=q.id;b.textContent=q.canClaim?'交付并取得小地图':'选择'+q.title;
        const submit=()=>{
          act(w=>q.canClaim?claimQuest(w,q.id):acceptQuest(w,q.id));
          (el('quest-routes').hidden?el('quest-title'):el('quest-routes-label')).focus({preventScroll:true});
        };
        b.onclick=q.canClaim?submit:()=>confirmAction('选定'+q.title,
          '确认后，本局另外两份绘图委托将锁定，对应海域仍可自由航行。交付「'+q.title+'」可获得'+q.charts.join('、')+'的小地图。',submit);
        row.lastElementChild!.append(b);
      }
      return row;
    }));
    el('quest-more').hidden=!others.length;
    write('quest-more-label','其他在办任务（'+others.length+'）');
    el('quest-more-list').replaceChildren(...others.map(q=>record(q,chapters)));
    history.hidden=!claimed.length;
    write('quest-history-label','已领奖的任务（'+claimed.length+'）');
    el('quest-history-list').replaceChildren(...claimed.map(q=>record(q,chapters)));
  };
}
