import { fish, skillIds } from '../game/campaign.ts';
import { difficulties } from '../game/game.ts';
import { islandMail } from '../game/islands.ts';
import { regions, startPort } from './atlas.ts';
import { button, choices, el, select, write } from './dom.ts';
import { buySupplies, deliveryRewardText, handoverAtIsland, mail, mailReceipt, passengerCount, repair, signal, upgrade } from './harbor.ts';
import { islandQuests } from './island-quests.ts';
import { firstPostChapter, selectedPostRoute } from './post.ts';
import { placeName, sealHints, seals } from './labels.ts';
import { isChartCommissionLocked, questTitle } from './quests.ts';
import { blueprintEffect, blueprintIds, blueprints, claimedQuestReward, fastSail, hasCalledAtSea, hasFitting, hasPage, recommendedHold, shipLimit, supplyOffer, upgradeTracks, type Blueprint, type UpgradeTrack } from './ship-upgrades.ts';
import { pageShops } from './shop-stock.ts';
import { createShopView } from './shop-view.ts';
import type { World } from './types.ts';

type Command=(world:World)=>unknown;

function blueprintProgress(w:World,id:Blueprint){
  if(hasFitting(w,id))return '已安装';
  const {pages}=blueprints[id];
  return pages.filter(p=>hasPage(w,id,p.sea)).length+'/'+pages.length+' 页';
}

function showBlueprint(w:World,id:Blueprint){
  write('refit-effect',blueprintEffect(w,id));
  const installed=hasFitting(w,id);
  el('refit-sources').hidden=installed;
  if(installed)return;
  el('refit-pages').replaceChildren(...blueprints[id].pages.map(({sea,quest})=>{
    const row=document.createElement('li'),name=document.createElement('strong'),status=document.createElement('span');
    const collected=hasPage(w,id,sea);
    const locked=isChartCommissionLocked(w.progress,quest);
    name.textContent=sea;
    status.textContent=collected?'已收录':'缺页';
    row.append(name,status);
    if(!collected){
      const lead=document.createElement('small');
      const desk=quest===firstPostChapter.id?(selectedPostRoute(w.progress)?.port??'所选邮路的外港'):
        islandQuests.find(q=>q.id===quest)?.island??'任一正式港';
      lead.textContent=locked?'本局未选「'+questTitle(quest)+'」':
        (claimedQuestReward(w.progress,quest)?'已交付':'待交付')+'「'+questTitle(quest)+'」 · '+desk+
        ' · '+(hasCalledAtSea(w,sea)?'已在本海域靠港':'仍需在本海域靠港');
      const shops=document.createElement('small');
      shops.textContent='售卖地点 · '+pageShops(sea,id).join('、');
      row.append(lead,shops);
    }
    return row;
  }));
}

export function dockControls(act:(command:Command)=>void){
  const updateShop=createShopView(act);
  const plan=select('refit-plan');
  const refits=(Object.keys(upgradeTracks) as UpgradeTrack[]).map(track=>{
    const row=document.createElement('div'),name=document.createElement('dt');
    const capacity=document.createElement('dd'),plans=document.createElement('dd');
    name.textContent=upgradeTracks[track].name;
    plans.className='refit-plans';
    row.append(name,capacity,plans);el('refit-stats').append(row);
    return {track,capacity,plans,ids:blueprintIds.filter(id=>blueprints[id].track===track)};
  });
  const holdAdvice=upgradeTracks.supplies.limits.slice(1).map(recommended=>{
    const seas=Object.keys(regions).filter(id=>recommendedHold(id)===recommended);
    const row=document.createElement('li'),limit=document.createElement('b'),status=document.createElement('span');
    limit.textContent=recommended+' 点';
    row.append(limit,seas.join('、'),status);
    el('refit-hold').append(row);
    return {recommended,status};
  });
  const mailButtons=Object.entries(islandMail).map(([to,letter])=>{
    const b=document.createElement('button');
    b.textContent=letter.name;
    b.onclick=()=>act(w=>mail(w,to));
    el('mail-choices').append(b);
    return b;
  });
  button('island-deliver').onclick=()=>act(handoverAtIsland);
  button('buy-supplies').onclick=()=>act(buySupplies);
  button('repair').onclick=()=>act(repair);
  button('upgrade').onclick=()=>act(upgrade);
  for(const [id,pulse] of [['short-pulse','短'],['long-pulse','长']] as const){
    button(id).onclick=()=>act(w=>signal(w,pulse,select('signal-target').value));
  }
  return (w:World)=>{
    updateShop(w);
    const s=w.ship,r=regions[s.region],atPort=s.phase==='port';
    const island=s.phase==='ashore' ? r.places.find(p=>p.id===s.berth&&p.kind==='island') : undefined;
    el('port-services').hidden=!atPort;
    el('island-services').hidden=!island;
    if(atPort){
      write('port-difficulty',difficulties[s.difficulty].name);
      for(const {track,capacity,plans,ids} of refits){
        const {unit,limits}=upgradeTracks[track],current=shipLimit(w,track),max=limits.at(-1)!;
        if(track==='speed'){
          const level=limits.findIndex(limit=>limit===current)+1;
          const next=limits[level];
          capacity.textContent=level+'/'+limits.length+' 级 · '+current+' '+unit+' · '+(next?'下一级 '+next+' '+unit:'已满级');
        }else{
          capacity.textContent=current+' '+unit+' · '+(current===max?'已满级':'最高 '+max+' '+unit);
        }
        plans.textContent=ids.map(id=>blueprints[id].name+' '+blueprintProgress(w,id)).join('\n');
      }
      choices(plan,blueprintIds.map(id=>[id,blueprints[id].name+' · '+blueprintProgress(w,id)]),
        plan.value||blueprintIds.find(id=>!hasFitting(w,id))||blueprintIds[0]);
      plan.onchange=()=>showBlueprint(w,plan.value as Blueprint);
      showBlueprint(w,plan.value as Blueprint);
      const capacity=shipLimit(w,'supplies');
      write('hold-capacity',capacity+' 点');
      for(const {recommended,status} of holdAdvice){
        status.textContent=capacity>=recommended?'达到建议值':'断粮危险';
        status.classList.toggle('short',capacity<recommended);
      }
      const offer=supplyOffer(w);
      write('upgrade',offer?'加装'+blueprints[offer.id].name+'（'+offer.price+' 金币）':'粮柜与桶架均已安装');
      button('upgrade').disabled=!offer||offer.missingSeas.length>0||s.coins<offer.price;
      el('upgrade-terms').hidden=!offer&&hasFitting(w,'deepHold');
      if(offer){
        const terms=[blueprintEffect(w,offer.id),offer.missingSeas.length?
          '还需在'+offer.missingSeas.join('、')+'各停靠一座正式港':'三片海域均已靠港'];
        if(s.coins<offer.price)terms.push('还差 '+(offer.price-s.coins)+' 金币');
        write('upgrade-terms',terms.join('。')+'。');
      }else if(!hasFitting(w,'deepHold')){
        write('upgrade-terms','升至 120 点还需集齐「远航储粮架」图页。展开上方的图页指南查看缺页。');
      }
      const a=s.settlement,p=s.lastPort,earned=w.progress.seals[p]??[];
      const receipt=a?'本航次 '+a.score+' 分，交接 '+a.delivered+' 人，点灯 '+a.lights+' 座。入港船体 '+a.health+'/'+(a.hullLimit??12)+'、补给 '+a.supplies+' 点，已免费修满并补仓。':'';
      const fresh=a?.fresh.length?' 新得'+a.fresh.map(id=>seals[id][0]+'（'+fish[id].name+
        (a.pendingItems&&!a.pendingItems.includes(id)?'，已抛弃':'，本港即可装配')+'）').join('、')+'。':'';
      const sails='入港时，旗鱼快帆不足 '+fastSail.portStock+' 件会免费补足，已装配的也计入总数。';
      write('result',receipt+mailReceipt(a)+sails+'本港最高 '+(w.progress.best[p]??0)+' 分，已获 '+earned.length+'/8 枚印记。'+fresh);
      el('seals').replaceChildren(...skillIds.map(id=>{
        const li=document.createElement('li');
        li.textContent=earned.includes(id)?'✓ '+seals[id][0]+'　'+seals[id][1]+' 奖励'+fish[id].name+'。':
          '◇ 未发现的印记　'+(sealHints[id]??fish[id].hint);
        return li;
      }));
      el('practice').hidden=p!==startPort;
      write('practice-best','缓潮最高 '+w.progress.practice.calm+' 分　急潮最高 '+w.progress.practice.swift+' 分');
    }
    if(!island)return;
    const passengers=passengerCount(s);
    write('island-deliver',passengers?'交接 '+passengers+' 人 · '+deliveryRewardText(passengers,w):'交接乘客（空舱）');
    button('island-deliver').disabled=passengers===0;
    const added=Math.min(6,shipLimit(w,'supplies')-s.supplies);
    write('buy-supplies',added?'购买补给 +'+added+'（1 金币）':'补给已满');
    button('buy-supplies').disabled=!added||s.coins<1;
    button('repair').hidden=!island.services?.includes('repair');
    const hull=shipLimit(w,'hull');
    write('repair',s.hp<hull?'修船 +'+Math.min(2,hull-s.hp)+'（1 金币）':'船体完好');
    button('repair').disabled=s.hp>=hull||s.coins<1;
    const work=s.voyage.islandWork[island.id];
    write('mail-clue',work?.mail?'本航次的信已签收。':islandMail[island.address!].clue);
    for(const b of mailButtons)b.disabled=!!work?.mail;
    el('signal-service').hidden=!island.services?.includes('signal');
    if(island.signal){
      const exits=r.exits.filter(e=>w.progress.charts[r.id]?.places.includes('航口/'+e.id));
      const control=select('signal-target');
      choices(control,exits.map(e=>{
        const mouth=r.places.find(p=>p.id==='航口/'+e.id)!;
        return [e.id,e.id+' · '+placeName(mouth,r,w.progress)];
      }),control.value);
      const sent=work?.signals??0,done=sent===island.signal.length;
      write('signal-code',!exits.length?'先驶近一处航口，再回岛传讯。':done?'已收到回灯。':'灯谱 '+island.signal.split('').join(' · ')+'　已发 '+sent+'/'+island.signal.length+' 拍');
      button('short-pulse').disabled=button('long-pulse').disabled=!exits.length||done;
    }
  };
}
