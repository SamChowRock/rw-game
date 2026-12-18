import { drawPassagePortrait } from '../render/world-scene.ts';
import { monsterPortrait } from '../render/sea-monster.ts';
import { regions } from './atlas.ts';
import { button, choices, el, select, write } from './dom.ts';
import { fieldGuidePage, guideRecords, recordsInSea, type GuideRecord } from './notebook-index.ts';
import { isWildlife, passageCatalog, wildlifeBySea, wildlifeCatalog, type Sighting, type Species } from './passage-events.ts';
import { claimQuest, questJournal, wildlifeCommission } from './quests.ts';
import { monsterSpecies, type MonsterNote } from './sea-monster.ts';
import { wildlifeTimeLabel } from './wildlife.ts';
import type { World } from './types.ts';

const fieldTips:Record<string,string>={
  西湾:'湾口灯西北有两段错开的岛岸，绕到外侧看看。',
  内湾诸港:'往南帆港去时，不妨绕去西边的弯湾。',
  北岸峡湾:'在冰镜湾，穿过岛岸间的缺口，看看另一侧的水面。',
  东部外海:'横渡鲸脊海沟时，试试绕到航线两侧的岛群背后。',
  南部群岛:'驶进红树水巷，沿着弧形岛岸找找别的出口。',
};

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

function monsterEntry({kind,region,observed}:MonsterNote){
  const species=monsterSpecies[kind];
  const row=document.createElement('li'),portrait=document.createElement('canvas');
  portrait.setAttribute('aria-hidden','true');monsterPortrait(portrait,kind);
  const info=document.createElement('div'),name=document.createElement('h4'),status=document.createElement('span');
  const location=document.createElement('small'),note=document.createElement('p');
  status.textContent=observed?'已记录习性':'已目击';
  status.toggleAttribute('data-observed',!!observed);
  name.append(species.name,status);
  location.textContent='初见于'+region+' · '+species.habitat;
  note.textContent=species.note;
  info.append(name,location,note);row.append(portrait,info);return row;
}

export function notebookControls(act:(command:(w:World)=>unknown)=>void,receiveQuest:(id:string)=>void) {
  const jump=select('notebook-page'),previous=button('notebook-prev'),next=button('notebook-next');
  const observations=el<HTMLDetailsElement>('notebook-observations');
  const monsters=document.createElement('details'),title=document.createElement('summary');
  const entries=document.createElement('ul'),tip=document.createElement('p');
  monsters.id='notebook-monsters';
  tip.textContent='偏航后留意水迹。夜里试试先熄灯，再循鲸歌点灯回应。每种海怪首次记录习性可得 1 金币。';
  monsters.append(title,tip,entries);
  observations.before(monsters);
  let records:GuideRecord<Species>[]=[],page=1;
  let chosenArea:string|null=null,shipArea='';
  let worldId='',lastSightings='';

  const areaTabs=['',...Object.keys(wildlifeBySea)].map(area=>{
    const tab=document.createElement('button'),count=document.createElement('small');
    tab.type='button';tab.append(area||'全部海域',count);
    tab.onclick=()=>{chosenArea=area;page=1;renderIndex();};
    el('notebook-habitats').append(tab);
    return {area,tab,count};
  });

  function showEntry(record:GuideRecord<Species>) {
    drawPassagePortrait(el<HTMLCanvasElement>('notebook-portrait'),record.kind,3);
    const route=wildlifeCatalog[record.kind].offRouteOnly?'偏航发现':'';
    const period=wildlifeTimeLabel(record.kind);
    write('notebook-entry-status',[record.seenIn.join('、'),route,period].filter(Boolean).join(' · '));
    write('notebook-name',record.title);
    write('notebook-location','初见于'+record.firstSeen);
    write('notebook-detail',record.detail);
  }
  function renderIndex() {
    const area=chosenArea??shipArea,result=fieldGuidePage(records,area,page);
    page=result.page;
    for(const item of areaTabs)item.tab.setAttribute('aria-pressed',String(item.area===area));
    const timeTip=area==='西湾'?'':'外海有昼夜限定的生物，试试在港口等到入夜或天亮。';
    write('notebook-tip',(fieldTips[area]??'驶离熟悉的航线，去岛屿背后的开阔水面转转。')+timeTip);
    el('notebook-spread').hidden=!result.total;
    el('notebook-empty').hidden=!!result.total;
    el('notebook-pages').hidden=result.pages<=1;
    const list=el('notebook-species');
    list.classList.toggle('illustrated',result.total<=4);
    list.replaceChildren(...result.entries.map((record,i)=>{
      const li=document.createElement('li'),label=document.createElement('label');
      const radio=document.createElement('input'),name=document.createElement('span');
      radio.type='radio';radio.name='notebook-species-choice';radio.value=record.kind;
      const period=wildlifeTimeLabel(record.kind);
      if(period)radio.setAttribute('aria-label',record.title+'，'+period);
      radio.checked=i===0;radio.setAttribute('aria-controls','notebook-entry');
      radio.onchange=()=>showEntry(record);
      const thumbnail=document.createElement('canvas');
      thumbnail.setAttribute('aria-hidden','true');
      drawPassagePortrait(thumbnail,record.kind);
      name.textContent=record.title;label.append(radio,thumbnail,name);li.append(label);
      return li;
    }));
    if(!result.total){
      write('notebook-empty-text',area?area+'还没有观察记录':'图鉴还没有观察记录');
      return;
    }
    showEntry(result.entries[0]);
    previous.disabled=page===1;next.disabled=page===result.pages;
    if(result.pages>1)choices(jump,Array.from({length:result.pages},(_,i)=>[String(i+1),'第 '+(i+1)+' / '+result.pages+' 页']),String(page));
  }
  previous.onclick=()=>{page--;renderIndex();};
  next.onclick=()=>{page++;renderIndex();};
  jump.onchange=()=>{page=Number(jump.value);renderIndex();};

  const action=button('notebook-action'),id=wildlifeCommission.id;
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
      action.onclick=entry.canClaim?()=>act(w=>claimQuest(w,id)):()=>receiveQuest(id);
      write('notebook-action',entry.canClaim?'交付并领奖':'领取支线');
    }
    const monstersSeen=w.progress.monsterNotes??[];
    const snapshot=JSON.stringify([sightings,monstersSeen,w.progress.tutorial]),newWorld=w.id!==worldId;
    const area=regions[w.ship.region].group,moved=shipArea!==area;
    shipArea=area;
    if(!newWorld&&!moved&&snapshot===lastSightings)return;
    if(newWorld){worldId=w.id;chosenArea=null;observations.open=monsters.open=false;}
    monsters.hidden=!w.progress.tutorial&&!monstersSeen.length;
    title.textContent='海怪手记'+(monstersSeen.length?' · 目击 '+monstersSeen.length+' 种':'');
    entries.replaceChildren(...monstersSeen.map(monsterEntry));
    const nextRecords=guideRecords(wildlifeCatalog,wildlifeBySea,sightings.filter(isWildlife));
    // Return from a different sea to the new discovery, keeping an explicit all-seas view.
    if(chosenArea&&(moved||recordsInSea(nextRecords,area).length>recordsInSea(records,area).length))chosenArea=null;
    records=nextRecords;
    el('notebook-total').hidden=!records.length;
    write('notebook-count',records.length?records.length+' 种':'');
    for(const {area,tab,count} of areaTabs){
      const seen=recordsInSea(records,area).length;
      count.hidden=!seen;
      count.textContent=seen?String(seen):'';
      tab.setAttribute('aria-label',(area||'全部海域')+(seen?'，已发现 '+seen+' 种':''));
    }
    page=1;
    renderIndex();
    const notes=sightings.filter(s=>!isWildlife(s));
    observations.hidden=!notes.length;
    write('notebook-notes-label','沿途见闻（'+notes.length+'）');
    el('notebook-notes').replaceChildren(...notes.map(observation));
    lastSightings=snapshot;
  };
}
