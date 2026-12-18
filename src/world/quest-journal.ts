import { button, el, write } from './dom.ts';
import { canChoosePostRoute, choosePostRoute, firstLetterOffer, firstPostChapter, postRoutes, replyPost } from './post.ts';
import { claimQuest, questJournal, type QuestEntry } from './quests.ts';
import type { Ship, World } from './types.ts';

const stateLabel:Record<QuestEntry['state'],string>={
  available:'可领取',active:'已领取',ready:'待交付',claimed:'已领奖',locked:'本局未选',
};

function kindLabel(q:QuestEntry){
  if(q.chapterLabel)return q.chapterLabel;
  if(q.kind==='archive')return '旧海图记录';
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
    ??pending.find(q=>q.id===firstPostChapter.id&&q.canAccept&&postRoutes.some(r=>r.home===ship.berth))
    ??underway.find(q=>q.kind==='route')
    ??pending.find(q=>q.kind!=='route'&&(q.canAccept||q.canClaim))
    ??pending.find(q=>q.kind!=='route');
}

function actionLabel(q:QuestEntry){
  if(q.alreadyAwarded&&q.canClaim)return '登记扩展海图';
  if(q.kind==='archive')return '补领原海图奖励';
  if(q.id===firstPostChapter.id&&q.canClaim)return '递交首封信并领奖';
  if(q.id===replyPost.id)return q.canClaim?'交回信':'捎上回信';
  return q.canClaim?'交付并领奖':'领取「'+q.title+'」';
}

function showOutposts(q:QuestEntry){
  const lesson=q.outposts;
  el('quest-outposts').hidden=!lesson;
  if(!lesson)return;
  el('outpost-states').replaceChildren(...lesson.reports.map(({sea,status})=>{
    const row=document.createElement('div'),name=document.createElement('dt'),state=document.createElement('dd');
    const neutral=status!=='警戒';
    row.dataset.sea=sea;
    row.toggleAttribute('data-neutral',neutral);
    name.textContent=sea;
    state.textContent=(neutral?'∙ ':'▽ ')+status;
    row.append(name,state);
    return row;
  }));
  el('outpost-advice').hidden=q.id!=='main-black-sail';
  write('outpost-advice',lesson.advice);
}

function record(q:QuestEntry){
  const row=document.createElement('div'),title=document.createElement('dt'),body=document.createElement('dd');
  title.textContent=q.kind==='route'?q.title:kindLabel(q)+'　'+q.title;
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
    goal.textContent=q.goal+(q.preparation?.text??'');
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
  receiveQuest:(id:string)=>void,
){
  const journal=el('quest-journal'),feature=el('quest-current'),title=el('quest-title');
  const action=button('quest-action'),track=button('quest-track'),history=el('quest-history');
  const postalChoices=el('quest-post-routes');
  let current:QuestEntry|undefined,previous='';

  for(const route of postRoutes){
    const pick=document.createElement('button'),name=document.createElement('strong'),course=document.createElement('span');
    pick.type='button';name.textContent='选'+route.name;course.textContent=route.home+' → '+route.lamp+' → '+route.port;
    pick.append(name,course);
    pick.onclick=()=>confirmAction('确认选择'+route.name+'邮路？',
      route.home+'（取信港） → '+route.lamp+'（入口灯） → '+route.port+'（收件港）。确认后，本局将固定走这条邮路。取消可返回比较。',()=>{
        act(w=>choosePostRoute(w,route.id));
        title.focus({preventScroll:true});
      });
    postalChoices.append(pick);
  }

  // A focused disclosure uses Space even when the ship is in range of a beacon.
  journal.addEventListener('keydown',e=>{
    if(e.code==='Space'&&e.target instanceof HTMLElement&&e.target.closest('summary,button'))e.stopPropagation();
  });
  function submit(q:QuestEntry,trigger:HTMLButtonElement){
    if(q.canAccept){receiveQuest(q.id);return;}
    const focused=document.activeElement===trigger;
    act(w=>claimQuest(w,q.id));
    if(focused&&(document.activeElement===trigger||document.activeElement===document.body))(current?title:el('quest-history-label')).focus({preventScroll:true});
  }
  action.onclick=()=>{if(current)submit(current,action);};

  return (w:World)=>{
    const rows=questJournal(w),s=w.ship;
    const snapshot=JSON.stringify([s.phase,s.berth,rows]);
    if(previous===snapshot)return;
    previous=snapshot;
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
    const choosingPost=current?.id===firstPostChapter.id&&canChoosePostRoute(w);
    postalChoices.hidden=!choosingPost;
    if(current){
      const q=current;
      const prompt=q.canAccept||choosingPost||(q.id==='main-first'&&q.canClaim);
      feature.dataset.state=track.dataset.state=q.state;
      feature.dataset.kind=track.dataset.kind=q.kind;
      feature.toggleAttribute('data-prompt',prompt);
      track.toggleAttribute('data-prompt',prompt);
      write('quest-kind',choosingPost?kindLabel(q)+' · '+q.title:kindLabel(q));
      write('quest-state',choosingPost?q.progress:stateLabel[q.state]);
      write('quest-title',choosingPost?'为首封信选一条邮路':q.title);
      write('quest-goal',choosingPost?'先比较取信、点灯和交信的地点。选中邮路后，再确认本局的路线。':q.goal);
      const prep=q.preparation;
      el('quest-preparation').hidden=!prep;
      el('quest-preparation').toggleAttribute('data-ready',!!prep?.ready);
      write('quest-preparation-text',prep?.text??'');
      button('quest-outfit').hidden=!prep?.action;
      write('quest-outfit',prep?.action??'');
      write('quest-progress',q.progress);
      el('quest-progress').hidden=choosingPost;
      write('quest-hint',q.nextStop?'下一站　'+q.nextStop+'。'+q.hint:'下一步　'+q.hint);
      el('quest-hint').hidden=prompt&&!(q.id===firstPostChapter.id&&firstLetterOffer(w));
      showOutposts(q);
      write('quest-reward','奖励　'+payout(q));
      write('quest-desk','领奖地点　'+q.location);
      action.hidden=!q.canAccept&&!q.canClaim;
      if(!action.hidden)write('quest-action',actionLabel(q));
      write('quest-track-title',(q.kind==='side'?'支线':q.kind==='archive'?'旧海图':'主线')+' · '+q.title);
      const progress=q.nextStop?'下一站 '+q.nextStop:q.state==='ready'?'待交付':q.state==='available'?'待领取':q.progress;
      write('quest-track-progress',choosingPost?'打开任务 · 选邮路':q.canAccept?'打开任务':progress);
    }
    const localList=el('quest-local');
    localList.hidden=!local.length;
    localList.replaceChildren(...local.map(q=>{
      const row=document.createElement('div'),detail=document.createElement('details');
      const label=document.createElement('summary'),terms=document.createElement('p'),take=document.createElement('button');
      label.textContent=q.title;terms.textContent=q.goal+(q.preparation?.text??'')+' 奖励　'+payout(q);
      detail.append(label,terms);
      take.type='button';take.textContent=actionLabel(q);take.onclick=()=>submit(q,take);
      row.append(detail,take);
      return row;
    }));
    const choices=routes.filter(q=>q!==current&&q.state!=='claimed');
    // A chapter can occupy the main card even when the chart desk has work.
    const commission=choices.find(q=>q.canAccept||q.canClaim);
    button('chart-commission').hidden=!commission;
    if(commission)write('chart-commission',commission.canClaim?commission.title+' · 待交付':'分区绘图待领取 · 三选一');
    el('quest-routes').hidden=!choices.length;
    el('quest-routes').toggleAttribute('data-prompt',!!commission);
    el('quest-route-note').hidden=selected.length>0;
    write('quest-routes-label',selected.length
      ? '分区绘图 · 本局已选'+selected.map(q=>q.title).join('、')
      : '分区绘图 · 本局三选一');
    el('quest-route-list').replaceChildren(...choices.map(q=>{
      const row=record(q);
      if(q.canAccept||q.canClaim){
        const b=document.createElement('button');
        b.type='button';b.dataset.quest=q.id;b.textContent=q.canClaim?'交付并取得小地图':'选择'+q.title;
        const claim=()=>{
          act(w=>claimQuest(w,q.id));
          (el('quest-routes').hidden?el('quest-title'):el('quest-routes-label')).focus({preventScroll:true});
        };
        b.onclick=q.canClaim?claim:()=>confirmAction('选定'+q.title,
          '确认后，本局另外两份绘图委托将锁定，对应海域可凭目视航行。险海通行许可随主线开放。交付「'+q.title+'」可获得'+q.charts.join('、')+'的小地图。',()=>receiveQuest(q.id));
        row.firstElementChild!.append(b);
      }
      return row;
    }));
    el('quest-more').hidden=!others.length;
    write('quest-more-label','其他在办任务（'+others.length+'）');
    el('quest-more-list').replaceChildren(...others.map(record));
    history.hidden=!claimed.length;
    write('quest-history-label','已领奖的任务（'+claimed.length+'）');
    el('quest-history-list').replaceChildren(...claimed.map(record));
  };
}
