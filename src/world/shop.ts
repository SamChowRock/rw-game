import { aids, worldItems, type WorldItem } from '../game/campaign.ts';
import { resalePrice } from '../game/islands.ts';
import { spareItemCount, trade } from './harbor.ts';
import { gearEffects } from './labels.ts';
import { missingChartQuest } from './quests.ts';
import { blueprintEffect, blueprints, collectFragment, hasFitting, hasPage, type Blueprint } from './ship-upgrades.ts';
import { blueprintPagePrice, chartFragmentCount, chartFragmentPrice, grapplePrice } from './shop-ledger.ts';
import { gearPrices, stockAtBerth } from './shop-stock.ts';
import type { World } from './types.ts';

type Product =
  | {kind:'chart'; art:'chart'}
  | {kind:'gear'; art:WorldItem}
  | {kind:'aid'; art:'grapple'}
  | {kind:'blueprint'; art:'blueprint'; blueprint:Blueprint};
export type ShopOffer = Product & {
  id:string; title:string; detail:string; status:string; price:number;
  unavailable?:string; resale?:{price:number; available:number};
};

function chartOffer(w: World): ShopOffer {
  const missing = missingChartQuest(w.progress, w.ship.region);
  return {
    id:'chart-fragment', kind:'chart', art:'chart', title:'海图碎片', price:chartFragmentPrice,
    detail:'存入背包。在已取得小地图的海区靠岸使用，随机补绘一块海图，也可能抽到已绘图幅。',
    status:'持有 ' + chartFragmentCount(w) + ' 片 · ' + (missing ? '本地缺少小地图，可先收藏' : '本地可用'),
    unavailable:w.progress.shop.chartBought >= Number.MAX_SAFE_INTEGER ? '已达购买数量上限' : undefined,
  };
}

function pageOffer(w: World, id: Blueprint): ShopOffer {
  const {name,pages} = blueprints[id], region = w.ship.region;
  const bought = w.progress.shop.pages.length;
  const installed = hasFitting(w,id);
  const collected = pages.filter(p => hasPage(w,id,p.sea)).length;
  return {
    id:'page:' + id, kind:'blueprint', art:'blueprint', blueprint:id, title:name + '图页',
    detail:region + '页 · ' + blueprintEffect(w,id) + '。集齐 ' + pages.length + ' 页自动安装。',
    status:'已收 ' + collected + '/' + pages.length + ' 页 · 本局已购 ' + bought +
      ' 页，买后下页 ' + blueprintPagePrice(bought+1) + ' 金币',
    price:blueprintPagePrice(bought),
    unavailable:installed ? '部件已安装' : hasPage(w,id,region) ? '本页已收录' : undefined,
  };
}

export function localShop(w: World) {
  const stock = stockAtBerth(w);
  if (!stock) return null;
  const offers: ShopOffer[] = [chartOffer(w)];
  if(stock.place.id==='青帆集'){
    const bought=w.progress.shop.grappleBought;
    offers.push({
      id:'aid:grapple',kind:'aid',art:'grapple',title:aids.grapple.name,price:grapplePrice,
      detail:gearEffects.grapple,status:bought?'永久技能 · 已学会':'永久技能 · 本局限购一次，学会后可在背包装配',
      unavailable:bought?'已学会':undefined,
    });
  }
  for (const item of stock.goods) {
    offers.push({
      id:'gear:' + item, kind:'gear', art:item, title:worldItems[item].name, detail:gearEffects[item],
      status:'持有 ' + w.ship.inventory[item] + ' 件', price:gearPrices[item],
      unavailable:w.ship.inventory[item] >= Number.MAX_SAFE_INTEGER ? '库存已满' : undefined,
      resale:stock.buysGear ? {price:resalePrice,available:spareItemCount(w,item)} : undefined,
    });
  }
  offers.push(...stock.pages.map(id => pageOffer(w,id)));
  for (const offer of offers) {
    if (!offer.unavailable && w.ship.coins < offer.price) offer.unavailable = '还差 ' + (offer.price-w.ship.coins) + ' 金币';
  }
  return {name:stock.name, specialty:stock.specialty, offers};
}

export function buyAtShop(w: World, id: string) {
  const offer = localShop(w)?.offers.find(o => o.id === id);
  if (!offer) return false;
  const s = w.ship;
  if (offer.unavailable) {
    s.message = offer.unavailable + '。';
    return false;
  }
  if (offer.kind === 'gear') return trade(w,offer.art,'buy');
  const book = w.progress.shop;
  let receipt: string;
  if (offer.kind === 'chart') {
    book.chartBought++;
    receipt = '海图碎片已放入背包，现有 ' + chartFragmentCount(w) + ' 片。';
  } else if (offer.kind === 'aid') {
    book.grappleBought=true;
    if(!w.progress.aids.includes(offer.art))w.progress.aids.push(offer.art);
    receipt='已学会永久技能「'+offer.title+'」，可在背包装配。';
  } else {
    receipt = collectFragment(w,offer.blueprint,s.region);
    if (!receipt) return false;
    book.pages.push({id:offer.blueprint, sea:s.region});
  }
  s.coins -= offer.price;
  s.message = '支付 ' + offer.price + ' 金币。' + receipt;
  return true;
}

export function sellAtShop(w: World, id: string) {
  const offer = localShop(w)?.offers.find(o => o.id === id);
  return offer?.kind === 'gear' && !!offer.resale?.available && trade(w,offer.art,'sell');
}
