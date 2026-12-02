import { drawPassagePortrait } from '../render/world-scene.ts';
import { regions } from './atlas.ts';
import { button, choices, el, select, write } from './dom.ts';
import { fieldGuidePage, guideRecords, type GuideFilter, type GuideRecord } from './notebook-index.ts';
import { isWildlife, passageCatalog, wildlifeBySea, wildlifeCatalog, type Sighting, type Species } from './passage-events.ts';
import { acceptQuest, claimQuest, questJournal, wildlifeCommission } from './quests.ts';
import type { World } from './types.ts';

function observation({kind,region}:Sighting) {
  const sight=passageCatalog[kind];
  const row=document.createElement('li'),portrait=document.createElement('canvas');
  portrait.setAttribute('aria-hidden','true');
  drawPassagePortrait(portrait,kind);
  const text=document.createElement('div'),name=document.createElement('strong');
  const location=document.createElement('small'),note=document.createElement('p');
  name.textContent=sight.name;
  location.textContent='初见于'+region;
  note.textContent=sight.family==='wildlife'?sight.detail:sight.note;
  text.append(name,location,note);
  row.append(portrait,text);
  return row;
}

export function notebookControls(act:(command:(w:World)=>unknown)=>void) {
  const jump=select('notebook-page'),previous=button('notebook-prev'),next=button('notebook-next');
  const observations=el<HTMLDetailsElement>('notebook-observations');
  const filters={all:'全部',unseen:'待发现',seen:'已发现'} as const;
  let records:GuideRecord<Species>[]=[],selected:Species|null=null,page=1;
  let chosenArea:string|null=null,shipArea='',filter:GuideFilter='all';
  let worldId='',lastSightings='';

  function chooseArea(area:string){chosenArea=area;page=1;selected=null;renderIndex();}
  function chooseFilter(nextFilter:GuideFilter){filter=nextFilter;page=1;selected=null;renderIndex();}
  const areaTabs=['',...Object.keys(wildlifeBySea)].map(area=>{
    const tab=document.createElement('button'),count=document.createElement('small');
    tab.type='button';tab.append(area||'全部海域',count);
    tab.onclick=()=>chooseArea(area);
    el('notebook-habitats').append(tab);
    return {area,tab,count};
  });
  const filterTabs=(Object.keys(filters) as GuideFilter[]).map(value=>{
    const tab=button('notebook-'+value);
    tab.onclick=()=>chooseFilter(value);
    return {value,tab};
  });

  function showEntry(record:GuideRecord<Species>) {
    selected=record.kind;
    const unseen=!record.firstSeen;
    el('notebook-entry').classList.toggle('unseen',unseen);
    drawPassagePortrait(el<HTMLCanvasElement>('notebook-portrait'),record.kind,3,unseen);
    write('notebook-entry-status',unseen?'待发现 · 观察线索':'已发现');
    write('notebook-name',record.title);
    write('notebook-location',record.firstSeen?'初见于'+record.firstSeen.region:'出没于'+record.habitats.join('、'));
    write('notebook-detail',record.detail);
  }
  function renderIndex() {
    const area=chosenArea??shipArea,result=fieldGuidePage(records,area,filter,page);
    page=result.page;
    for(const item of areaTabs)item.tab.setAttribute('aria-pressed',String(item.area===area));
    const totals={all:result.available,unseen:result.available-result.known,seen:result.known};
    for(const {value,tab} of filterTabs){
      tab.setAttribute('aria-pressed',String(value===filter));
      tab.textContent=filters[value]+' '+totals[value];
    }
    el('notebook-spread').hidden=!result.total;
    el('notebook-empty').hidden=!!result.total;
    el('notebook-pages').hidden=result.pages<=1;
    const current=result.entries.find(record=>record.kind===selected)??result.entries[0];
    const list=el('notebook-species');
    list.classList.toggle('illustrated',result.total<=4);
    list.replaceChildren(...result.entries.map(record=>{
      const li=document.createElement('li'),label=document.createElement('label');
      const radio=document.createElement('input'),name=document.createElement('span');
      radio.type='radio';radio.name='notebook-species-choice';radio.value=record.kind;
      radio.checked=record===current;radio.setAttribute('aria-controls','notebook-entry');
      radio.setAttribute('aria-label',(record.firstSeen?'已发现，':'待发现，')+record.title);
      radio.onchange=()=>showEntry(record);
      const thumbnail=document.createElement('canvas');
      thumbnail.setAttribute('aria-hidden','true');
      thumbnail.classList.toggle('unseen',!record.firstSeen);
      drawPassagePortrait(thumbnail,record.kind,1,!record.firstSeen);
      name.textContent=record.title;label.append(radio,thumbnail,name);li.append(label);
      return li;
    }));
    if(!current){
      selected=null;
      const otherSeas=!!area&&filter==='unseen'&&records.some(record=>!record.firstSeen);
      const fallback:GuideFilter=filter==='seen'?'unseen':'seen';
      const switchView=button('notebook-switch-view');
      write('notebook-empty-text',filter==='seen'?'这里还没有你的观察记录。':'这里的生物都已经记录在册。');
      switchView.textContent=otherSeas?'查看其他海域的线索':fallback==='unseen'?'翻看待发现线索':'翻看已发现记录';
      switchView.onclick=()=>{
        if(otherSeas)chooseArea('');else chooseFilter(fallback);
        button('notebook-'+filter).focus();
      };
      return;
    }
    showEntry(current);
    previous.disabled=page===1;next.disabled=page===result.pages;
    if(result.pages>1)choices(jump,Array.from({length:result.pages},(_,i)=>[String(i+1),'第 '+(i+1)+' / '+result.pages+' 页']),String(page));
  }
  previous.onclick=()=>{page--;renderIndex();};
  next.onclick=()=>{page++;renderIndex();};
  jump.onchange=()=>{page=Number(jump.value);renderIndex();};

  const action=button('notebook-action'),id=wildlifeCommission.id;
  action.onclick=()=>act(w=>{
    if(w.progress.quests[id])claimQuest(w,id);
    else acceptQuest(w,id);
  });
  return (w:World)=>{
    const sightings=w.progress.sightings;
    const entry=questJournal(w).find(q=>q.id===id);
    el('notebook-commission').hidden=!entry;
    if(entry){
      write('notebook-quest-title','支线 · '+entry.title);
      write('notebook-goal',entry.goal);
      const status=entry.state==='claimed'?'已领奖':entry.state==='ready'?'待交付':
        entry.state==='active'?'已领取':'正式港可领取';
      write('notebook-terms',status+' · '+entry.reward);
      action.hidden=!entry.canAccept&&!entry.canClaim;
      write('notebook-action',entry.canClaim?'交付并领奖':'领取支线');
    }
    const snapshot=JSON.stringify(sightings),newWorld=w.id!==worldId;
    const area=regions[w.ship.region].group,moved=shipArea!==area;
    shipArea=area;
    if(newWorld){
      worldId=w.id;chosenArea=null;filter='all';page=1;selected=null;observations.open=false;
    }else if(moved&&chosenArea===null){
      page=1;selected=null;
    }
    if(!newWorld&&snapshot===lastSightings){
      if(moved&&chosenArea===null)renderIndex();
      return;
    }
    records=guideRecords(wildlifeCatalog,wildlifeBySea,sightings.filter(isWildlife));
    write('notebook-count',records.filter(record=>record.firstSeen).length+' / '+records.length+' 种');
    for(const {area,tab,count} of areaTabs){
      const local=area?records.filter(record=>record.habitats.includes(area)):records;
      const seen=local.filter(record=>record.firstSeen).length;
      count.textContent=seen+'/'+local.length;
      tab.setAttribute('aria-label',(area||'全部海域')+'，已发现 '+seen+' 种，共 '+local.length+' 种');
    }
    renderIndex();
    const notes=sightings.filter(s=>!isWildlife(s));
    observations.hidden=!notes.length;
    write('notebook-notes-label','沿途见闻（'+notes.length+'）');
    el('notebook-notes').replaceChildren(...notes.map(observation));
    lastSightings=snapshot;
  };
}
