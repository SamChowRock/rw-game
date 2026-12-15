import { worldItemIds } from '../game/campaign.ts';
import { button, el, write } from './dom.ts';
import { buySpecial, seaShipping } from './shipping.ts';
import { buyAtShop, localShop, sellAtShop, type ShopOffer } from './shop.ts';
import type { World } from './types.ts';

type Transaction = (id:string, side:'buy'|'sell')=>void;

function makeCard(template:HTMLTemplateElement, offer:ShopOffer, transact:Transaction) {
  const row=template.content.firstElementChild!.cloneNode(true) as HTMLLIElement;
  const effect=row.querySelector<HTMLElement>('.shop-effect')!;
  const stock=row.querySelector<HTMLElement>('.shop-stock')!;
  const price=row.querySelector<HTMLElement>('.shop-price strong')!;
  const resale=row.querySelector<HTMLElement>('.shop-resale')!;
  const spare=resale.querySelector('span')!;
  const buy=row.querySelector<HTMLButtonElement>('.shop-buy')!;
  const sell=row.querySelector<HTMLButtonElement>('.shop-sell')!;
  row.dataset.offer=offer.id;
  row.dataset.kind=offer.kind;
  row.querySelector('h4')!.textContent=offer.title;
  effect.id='shop-effect-'+offer.id;
  stock.id='shop-stock-'+offer.id;
  const description=effect.id+' '+stock.id;
  buy.setAttribute('aria-describedby',description);
  sell.setAttribute('aria-describedby',description);

  const illustration=row.querySelector('i')!;
  if(offer.kind==='chart')illustration.className='chart-paper';
  else if(offer.kind==='aid'||offer.kind==='gear'&&offer.art==='waterBag'){
    illustration.className='gear-skill-art';
    illustration.dataset.skill=offer.art;
  }else if(offer.kind==='gear'){
    const cell=worldItemIds.indexOf(offer.art);
    illustration.className='gear-art';
    illustration.style.backgroundPosition=(cell%4)*100/3+'% '+Math.floor(cell/4)*50+'%';
  }

  // An exhausted or newly unaffordable offer keeps its keyboard focus after a sale.
  buy.onclick=()=>{if(buy.getAttribute('aria-disabled')!=='true')transact(offer.id,'buy');};
  sell.onclick=()=>{if(sell.getAttribute('aria-disabled')!=='true')transact(offer.id,'sell');};

  return {
    row,
    update(item:ShopOffer){
      effect.textContent=item.detail;
      stock.textContent=item.status;
      price.textContent=String(item.price);
      const action=item.kind==='aid'?'学习':'买入';
      buy.textContent=item.unavailable??action;
      buy.setAttribute('aria-disabled',String(!!item.unavailable));
      buy.setAttribute('aria-label',action+item.title+'，'+item.price+' 金币'+(item.unavailable?'，'+item.unavailable:''));
      resale.hidden=!item.resale;
      if(item.resale){
        spare.textContent='可售 '+item.resale.available+' 件';
        sell.textContent='卖出 +'+item.resale.price+' 金币';
        sell.setAttribute('aria-disabled',String(item.resale.available===0));
        sell.setAttribute('aria-label','卖出'+item.title+'，获得 '+item.resale.price+' 金币，'+spare.textContent);
      }
    },
  };
}

export function createShopView(act:(command:(w:World)=>unknown)=>void) {
  const front=el('shop-front'), shelves=el('shop-goods'), receipt=el('shop-receipt');
  const template=el<HTMLTemplateElement>('shop-card');
  const filters=el('shop-filters').querySelectorAll<HTMLButtonElement>('button');
  const cards=new Map<string,ReturnType<typeof makeCard>>();
  let lastWorld:World|undefined, lastBerth:string|null=null;
  let saleMessage='';
  const bundle=button('bundle-buy');
  bundle.onclick=()=>act(w=>{
    if(!buySpecial(w))return;
    saleMessage=w.ship.message;
    receipt.textContent=saleMessage+' 余额 '+w.ship.coins+' 金币。';
  });

  function filter(category:string) {
    for(const b of filters)b.setAttribute('aria-pressed',String(b.value===category));
    for(const {row} of cards.values())row.hidden=category!=='all'&&row.dataset.kind!==category;
  }
  for(const b of filters)b.onclick=()=>filter(b.value);

  function transact(id:string, side:'buy'|'sell') {
    act(w=>{
      const completed=side==='buy'?buyAtShop(w,id):sellAtShop(w,id);
      if(completed){
        saleMessage=w.ship.message;
        receipt.textContent=saleMessage+' 余额 '+w.ship.coins+' 金币。';
      }
    });
  }

  return (w:World)=>{
    const shop=localShop(w), berth=shop?w.ship.berth:null;
    if(w!==lastWorld||berth!==lastBerth){
      lastWorld=w;
      lastBerth=berth;
      cards.clear();
      shelves.replaceChildren();
      receipt.textContent='';
      saleMessage='';
      if(shop){
        front.dataset.berth=berth!;
        write('shop-name',shop.name);
        write('shop-specialty',shop.specialty);
        for(const item of shop.offers){
          const card=makeCard(template,item,transact);
          shelves.append(card.row);
          cards.set(item.id,card);
        }
        for(const b of filters)b.hidden=b.value!=='all'&&!shop.offers.some(o=>o.kind===b.value);
        filter('all');
      }
    }
    if(!shop)return;
    const sea=seaShipping(w.progress,w.ship.region),offer=sea.special;
    el('shop-special').hidden=!sea.open||!offer||w.ship.phase!=='port';
    if(offer&&sea.open){
      write('bundle-name',offer.name);
      write('bundle-contents',offer.contents);
      write('bundle-buy','买入 · '+offer.price+' 金币');
      bundle.disabled=w.ship.coins<offer.price;
    }
    if(saleMessage&&saleMessage!==w.ship.message){
      saleMessage='';
      receipt.textContent='';
    }
    write('shop-coins',String(w.ship.coins));
    for(const item of shop.offers)cards.get(item.id)!.update(item);
  };
}
