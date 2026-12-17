import { actionRadius, village } from './atlas.ts';
import { button, el, write } from './dom.ts';
import { sailingForecast } from './forecast.ts';
import { chooseDetour, chooseItinerary, detourPlans, routePlans, routeTip } from './itineraries.ts';
import { followItinerary, itineraryNavigation } from './itinerary-navigation.ts';
import { showLogbook, showTimes } from './logbook-ui.ts';
import { abandonRequest, ferryOffer, handleRequest, hasMeteorologist, passengerSummary, requestCue, toggleFerry } from './sea-requests.ts';
import { claimSail, equipSail, festivals, seaShipping, shippingReport } from './shipping.ts';
import type { Progress, World } from './types.ts';

type Act=(command:(w:World)=>unknown)=>void;

function showWeather(w:World){
  const s=w.ship;
  const card=el('departure-weather');
  card.hidden=!['port','ashore'].includes(s.phase)||!!w.progress.pilotIntroPending;
  if(card.hidden)return;
  const forecast=sailingForecast(w);
  card.style.setProperty('--wind-bearing',forecast.heading+'deg');
  write('forecast-wind',forecast.weather);
  write('forecast-mouths',forecast.passages.join('\n'));
  el('forecast-hold').replaceChildren(...forecast.holds.map(({name,recommended,capacity,warning})=>{
    const line=document.createElement('p'),ready=capacity>=recommended;
    line.classList.toggle('short',!ready||!!warning);
    line.textContent=warning?name+' · '+warning+'，现有 '+s.supplies+' 点':
      name+' · 建议补给舱 '+recommended+' 点，当前 '+capacity+' 点 · '+(ready?'达到建议值':'断粮危险，只能试航');
    return line;
  }));
  write('forecast-reason',forecast.advice);
  write('forecast-gear',forecast.gear.join('　'));
}

function festivalRows(node:HTMLElement,p:Progress,act?:Act){
  const items=festivals(p);
  if(!node.children.length)for(const {group,color} of items){
    const row=document.createElement('div'),title=document.createElement('b'),count=document.createElement('span');
    row.className='festival-row';
    row.style.setProperty('--cloth',color);
    title.textContent=group;
    row.append(title,count);
    if(act){
      const change=document.createElement('button');
      change.type='button';
      change.onclick=()=>act(w=>{
        const f=festivals(w.progress).find(f=>f.group===group)!;
        if(!f.claimed)claimSail(w,group);
        else equipSail(w,f.equipped?null:group);
      });
      row.append(change);
    }
    node.append(row);
  }
  for(const [i,f] of items.entries()){
    const row=node.children[i];
    row.querySelector('span')!.textContent=f.lit+' / '+f.total;
    row.classList.toggle('lit',f.open);
    const change=row.querySelector('button');
    if(change){
      change.disabled=!f.open;
      change.setAttribute('aria-pressed',String(f.equipped));
      change.textContent=(f.equipped?'已升起 · ':f.claimed?'换上':f.open?'领取':'')+f.name;
    }
  }
}
export function showFleetAtlas(p:Progress,overview:boolean){
  el('atlas-commerce').hidden=!overview;
  if(!overview)return;
  const report=shippingReport(p);
  write('atlas-network',(report.restored?'全球通航 · ':'')+report.routes+' 条邮路 · '+report.links+' 区通商\n'+report.seas+' 片海区全亮 · '+report.groups+' 区庆典');
  festivalRows(el('atlas-festivals'),p);
}

function showFleet(w:World,act:Act){
  const {ship:s,progress:p}=w;
  const office=el('shipping-office'),badge=button('shipping-badge');
  const port=s.phase==='port';
  badge.hidden=office.hidden=!port||s.region===village&&!p.tutorial;
  if(office.hidden)return;
  const sea=seaShipping(p,s.region),fairs=festivals(p);
  const local=fairs.find(f=>f.group===sea.group),active=fairs.find(f=>f.open&&!f.claimed);
  const event=local?.open?local:active;
  badge.classList.toggle('festival',!!event);
  if(event)badge.style.setProperty('--cloth',event.color);
  const state=sea.total?'本海区 '+sea.lit+'/'+sea.total+' 灯':'查看外海航运';
  write('shipping-badge',(p.won?'全球通航 · ':'')+(active?active.name+' 待领取':local?.open?local.group+' · 通航庆典':
    state+(sea.open?' · 特供已上架':sea.lit>=2?' · 商船往来':sea.lit?' · 邮船通航':''))+'  ›');
  write('shipping-title',p.won?'全球通航庆典':local?.open?local.group+' · 通航庆典':'航运与庆典');
  write('shipping-local',(sea.total?state+'。':'')+(sea.open?'本港商店在售「'+sea.special!.name+'」。':
    '一盏灯开邮路，两盏灯通商。海区全亮后，本地商店会供应特色船具。')+'分区全亮可在任一正式港领帆。');
  festivalRows(el('festival-list'),p,act);
}

function showOrder(w:World,lookup:boolean){
  const cue=requestCue(w);
  if(lookup){
    el('order-log').hidden=!cue;
    if(cue){
      write('order-log-title','海上委托 · '+cue.title);
      const tip=cue.action==='舱满'?' 救援舱已满。':cue.action?' 在 '+actionRadius+' 单位内按 G '+cue.action+'。':'';
      write('order-log-detail',cue.detail+tip);
      button('order-abandon').hidden=cue.stage==='offer';
    }
    return;
  }
  el('sea-order').hidden=!cue||w.ship.phase!=='sailing';
  if(!cue)return;
  write('order-title',cue.title);
  const instruction=cue.stage==='search'?' · M 查图':
    cue.action&&!cue.ready&&cue.action!=='舱满'?' · 靠近至 '+actionRadius+' 单位':'';
  write('order-detail',cue.detail+instruction);
  const take=button('order-action');
  take.hidden=!cue.action;
  take.disabled=!cue.ready;
  write('order-verb',cue.action??'');
}

export function createVoyageUI(act:Act){
  const plans=el('voyage-plans');
  const options=[...plans.querySelectorAll('button')];
  const navigation=el('plan-navigation'),follow=button('plan-follow'),keep=button('plan-keep');
  let retained:{destination:string;target:string}|undefined;
  for(const b of options)b.onclick=()=>{
    act(w=>{
      const id=b.getAttribute('aria-pressed')==='true'?null:b.value;
      retained=undefined;
      if(w.ship.phase==='sailing')chooseDetour(w,id);
      else chooseItinerary(w,id);
    });
    if(!navigation.hidden)navigation.scrollIntoView({block:'nearest'});
  };
  follow.onclick=()=>act(w=>{
    retained=undefined;
    followItinerary(w);
  });
  keep.onclick=()=>act(w=>{
    const offer=itineraryNavigation(w);
    if(!offer?.target||!offer.previous)return;
    retained={destination:offer.previous.id,target:offer.target.name};
    w.ship.message='保留原导航至「'+offer.previous.label+'」，取件指引仍按所选航线。';
  });
  button('ferry-book').onclick=()=>act(toggleFerry);
  button('order-action').onclick=()=>act(handleRequest);
  button('order-abandon').onclick=()=>act(abandonRequest);

  let previousFork='',until=0,previousWorld:World|undefined;
  let nextForecast=0;
  return {
    times:showTimes,
    panel(w:World){
      showWeather(w);
      nextForecast=w.ship.berthMs;
      showFleet(w,act);
      const temporary=w.ship.phase==='sailing';
      const choices=temporary?detourPlans(w):routePlans(w);
      plans.hidden=!choices.length;
      write('plans-label',temporary?'临时改道 · 只追踪到下次抵港':'取件航线 · 任选一条追踪');
      for(const [index,item] of choices.entries()){
        const b=options[index];
        b.value=item.id;
        b.setAttribute('aria-pressed',String(item.selected));
        const name=document.createElement('strong'),detail=document.createElement('span');
        name.textContent=item.name+(item.selected?' · 取消追踪':'');
        detail.textContent=item.detail;
        b.replaceChildren(name,detail);
      }
      const ferry=ferryOffer(w);
      el('ferry-desk').hidden=!ferry;
      if(ferry){
        write('ferry-detail',ferry.detail);
        write('ferry-book',ferry.label);
        button('ferry-book').setAttribute('aria-pressed',String(ferry.booked));
      }
      this.log(w);
    },
    log(w:World){
      const offer=itineraryNavigation(w);
      navigation.hidden=!offer;
      if(offer){
        const kept=retained&&retained.destination===offer.previous?.id&&retained.target===offer.target?.name?offer.previous:undefined;
        write('plan-advice',kept?'已保留原导航至「'+kept.label+'」。'+(w.ship.cruise?'切换目的地将停止巡航。':''):offer.advice);
        follow.hidden=!offer.target;
        keep.hidden=!offer.target||!offer.previous||!!kept;
        if(offer.target)write('plan-follow','导航至'+offer.target.name);
      }
      showTimes(w);
      showLogbook(w);
      showOrder(w,true);
      const crew=passengerSummary(w);
      const reports=hasMeteorologist(w);
      const winds=reports?sailingForecast(w,true).adjacent:[];
      if(reports&&!winds.length)winds.push('气象员只预报走过的航口。这里还没有通行记录。');
      el('crew-detail').hidden=!crew&&!winds.length;
      write('crew-detail',[crew,...winds].filter(Boolean).join('\n'));
    },
    sailing(w:World){
      const s=w.ship,atSea=s.phase==='sailing';
      if(s.phase==='ashore'&&s.berthMs>=nextForecast){
        showWeather(w);
        // Wind shifts every twelve seconds and the sky changes every twenty.
        nextForecast=Math.min(...[12000,20000].map(period=>(Math.floor(s.berthMs/period)+1)*period));
      }
      const crew=atSea?passengerSummary(w):'';
      el('crew-line').hidden=!crew;
      if(crew)write('crew-line',crew);
      const fork=atSea?routeTip(w):'';
      if(fork!==previousFork||previousWorld!==w){
        previousWorld=w;previousFork=fork;until=s.voyage.ms+14000;
        write('route-fork',fork?'取件岔路 · 按 J 比较走法，临时改道':'');
      }
      el('route-fork').hidden=!fork||s.voyage.ms>=until;
      showOrder(w,false);
    },
  };
}
