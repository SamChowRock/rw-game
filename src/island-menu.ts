import { fish, gear, slots, type Gear, type Slot } from './game/campaign.ts';
import { type Addressee, type FriendlyIsland, islandServices } from './game/factions.ts';
import { canTrade, islandMail, islandProgress, mailReward, prices, type Goods, type IslandAction } from './game/islands.ts';
import { health, maxHealth } from './game/game.ts';
import type { Logbook } from './game/save.ts';
import { renderLoadout } from './town.ts';

const node = <T extends HTMLElement = HTMLElement>(id:string) => document.getElementById(id) as T;
type MenuActions = {act:(action:IslandAction)=>void; fit:(slot:Slot,id:Gear|null)=>void};

export function islandMenu({act,fit}:MenuActions) {
  for (const to of Object.keys(islandMail) as Addressee[]) {
    const choice = document.createElement('button');
    choice.textContent = islandMail[to].name;
    choice.addEventListener('click',()=>act({type:'mail',to}));
    node('mail-choices').append(choice);
  }
  const goods = (Object.keys(prices) as Goods[]).map(item => {
    const row = document.createElement('div'), info = document.createElement('div');
    const name = document.createElement('strong'), stock = document.createElement('small');
    name.textContent = fish[item].name;
    info.append(name,stock);
    const controls = document.createElement('div');
    const buy = document.createElement('button'), sell = document.createElement('button');
    buy.textContent = '买入 · '+prices[item]+' 券';
    sell.textContent = '卖出';
    buy.setAttribute('aria-label','买入'+fish[item].name+'，'+prices[item]+'张港券');
    sell.setAttribute('aria-label','卖出'+fish[item].name);
    buy.addEventListener('click',()=>act({type:'buy',item}));
    sell.addEventListener('click',()=>act({type:'sell',item}));
    row.className = 'trade-row';
    controls.className = 'service-choices';
    controls.append(buy,sell);
    row.append(info,controls);
    node('trade-goods').append(row);
    return {item,stock,buy,sell};
  });
  const selectFor = (slot:Slot) => node<HTMLSelectElement>('island-equip-'+slot);
  for (const slot of slots) {
    const select = selectFor(slot);
    select.addEventListener('change',()=>fit(slot,Object.hasOwn(gear,select.value) ? select.value as Gear : null));
  }
  const short = node<HTMLButtonElement>('short-pulse'), long = node<HTMLButtonElement>('long-pulse');
  short.addEventListener('click',()=>act({type:'signal',pulse:'短'}));
  long.addEventListener('click',()=>act({type:'signal',pulse:'长'}));

  return (book:Logbook, island:FriendlyIsland, entering:boolean) => {
    const s = book.voyage, work = islandProgress(s,island.shore);
    node('island-name').textContent = island.name;
    node('island-route').textContent = '友岛停泊　／　第 '+s.level+' 关 · 海区 '+(s.reach+1);
    node('island-ship').textContent = '生命 '+health(s)+' / '+maxHealth+'　·　在船 '+s.aboard+' 人';
    node('vouchers').textContent = String(s.vouchers);
    node('island-notice').textContent = s.message;
    if (entering) {
      for (const section of node('island-page').querySelectorAll('details')) section.open = false;
      node('island-name').focus();
    }
    for (const service of Object.keys(islandServices) as (keyof typeof islandServices)[]) {
      node(service+'-service').hidden = !island.services.includes(service);
    }
    node('mail-status').textContent = work.mail ? '已签收' : '报酬 '+mailReward+' 券';
    node('mail-clue').textContent = work.mail ? islandMail[island.address].name+'已签收这件邮包。' :
      '根据信笺选择收件人。「'+islandMail[island.address].clue+'」';
    node('mail-choices').hidden = work.mail;
    if (island.services.includes('trade')) {
      for (const {item,stock,buy,sell} of goods) {
        stock.textContent = '库存 '+s.inventory[item]+' 件';
        buy.disabled = !canTrade(s,item,'buy');
        sell.disabled = !canTrade(s,item,'sell');
      }
    }
    if (island.services.includes('outfit')) {
      renderLoadout(book,selectFor);
      node('island-effects').textContent = s.loadout.flatMap(id => id ? [gear[id].name+' · '+gear[id].effect] : []).join('。');
    }
    if (island.services.includes('signal')) {
      const done = work.signals===island.signal.length;
      node('signal-status').textContent = done ? '已回灯' : work.signals+' / '+island.signal.length+' 拍';
      const destination = s.marks.length<5 ? '下一座航标' : '海区出口';
      node('signal-task').textContent = done ? '本次回灯测到的水道已记入海图。' : '照灯谱依次发出三拍，收到回灯即可测绘'+destination+'附近的水道。';
      node('signal-code').replaceChildren(...Array.from(island.signal,(pulse,i)=>{
        const token = document.createElement('span');
        token.textContent = (i<work.signals ? '✓ ' : '')+pulse;
        token.classList.toggle('sent',i<work.signals);
        return token;
      }));
      short.disabled = done;
      long.disabled = done;
    }
  };
}
