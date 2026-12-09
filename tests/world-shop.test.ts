import assert from 'node:assert/strict';
import { test } from 'node:test';
import { regions } from '../src/world/atlas.ts';
import { fit, newWorld, trade } from '../src/world/harbor.ts';
import { buyAtShop, localShop, sellAtShop } from '../src/world/shop.ts';
import { pageShops } from '../src/world/shop-stock.ts';
import { collectFragment } from '../src/world/ship-upgrades.ts';
import type { World } from '../src/world/types.ts';

function visitShop(w: World, berth: string) {
  for (const region of Object.values(regions)) {
    const place = region.places.find(p => p.id === berth && (p.kind === 'port' || p.kind === 'island'));
    if (!place) continue;
    w.ship.region = region.id;
    w.ship.point = [...place.point];
    w.ship.berth = place.id;
    w.ship.phase = place.kind === 'port' ? 'port' : 'ashore';
    if (place.kind === 'port') w.ship.lastPort = place.id;
    if (!w.progress.visited.includes(region.id)) w.progress.visited.push(region.id);
    return;
  }
  assert.fail('Unknown shop ' + berth);
}

test('the village shop sells starter gear and island markets buy back only spare goods', () => {
  const w = newWorld('normal');
  w.ship.coins = 2;
  w.ship.inventory.sailfish = 0;
  assert.ok(trade(w, 'sailfish', 'buy'));
  assert.equal(w.ship.coins, 0);
  assert.equal(w.ship.inventory.sailfish, 1);
  assert.equal(sellAtShop(w, 'gear:sailfish'), false);
  visitShop(w, '青帆集');
  w.ship.loadout[0] = 'sailfish';
  assert.equal(sellAtShop(w, 'gear:sailfish'), false);
  w.ship.loadout[0] = null;
  assert.ok(sellAtShop(w, 'gear:sailfish'));
  assert.equal(w.ship.coins, 1);
  assert.equal(w.ship.inventory.sailfish, 0);
});

test('all 55 shores stock chart fragments and together stock all 37 distinct source pages', () => {
  const w = newWorld('normal');
  const names = new Set<string>(), pages = new Set<string>();
  for (const region of Object.values(regions)) {
    for (const place of region.places.filter(p => p.kind === 'port' || p.kind === 'island')) {
      visitShop(w, place.id);
      const shop = localShop(w);
      assert.ok(shop, place.id);
      names.add(shop.name);
      assert.equal(shop.offers.find(o => o.id === 'chart-fragment')?.price, 2, place.id);
      assert.equal(shop.offers.some(o => o.id === 'aid:grapple'), place.id === '青帆集', place.id);
      for (const offer of shop.offers.filter(o => o.kind === 'blueprint')) pages.add(region.id + '/' + offer.id);
    }
  }
  assert.equal(names.size, 55);
  assert.equal(pages.size, 37);
  assert.deepEqual(pageShops('浮标群岛','instrumentRack'), ['白鹭灯屿']);
  assert.deepEqual(pageShops('冰镜湾','instrumentRack'), ['镜湾港','白石埠']);
  visitShop(w, '浮标站');
  assert.ok(!localShop(w)?.offers.some(o => o.id === 'page:instrumentRack'));
  assert.match(localShop(w)!.specialty, /白鹭灯屿/);
  visitShop(w, '白鹭灯屿');
  assert.ok(localShop(w)?.offers.some(o => o.id === 'page:instrumentRack'));
  assert.ok(localShop(w)?.offers.some(o => o.id === 'gear:ray'));
  w.ship.coins = 30;
  assert.equal(buyAtShop(w, 'gear:flyingfish'), false);
  assert.equal(w.ship.coins, 30);
});

test('the Qingfan market teaches grappling on payment and keeps the learned offer visible', () => {
  const w = newWorld('normal');
  const id = 'aid:grapple';
  w.ship.coins = 24;
  visitShop(w, '双桅埠');
  assert.equal(buyAtShop(w,id), false);
  visitShop(w, '青帆集');
  const offer = () => localShop(w)!.offers.find(o => o.id === id);
  assert.equal(offer()?.price, 12);
  w.ship.coins = 11;
  assert.equal(buyAtShop(w,id), false);
  assert.equal(w.ship.coins,11);
  assert.equal(fit(w,0,'grapple'), false);
  w.ship.coins = 24;
  w.ship.phase = 'moored';
  assert.equal(buyAtShop(w,id), false);
  w.ship.phase = 'ashore';
  assert.ok(buyAtShop(w,id));
  assert.equal(w.ship.coins, 12);
  assert.ok(fit(w,0,'grapple'));
  assert.equal(fit(w,1,'grapple'), false);
  assert.match(offer()!.status, /已学会/);
  assert.ok(offer()!.unavailable);
  assert.equal(buyAtShop(w,id), false);
  assert.equal(sellAtShop(w,id), false);
  assert.equal(w.ship.coins, 12);
});

test('chart fragments can be stocked without a local chart and never reveal cells on purchase', () => {
  const w = newWorld('normal');
  visitShop(w, '白鹭灯屿');
  w.ship.coins = 6;
  const charts = structuredClone(w.progress.charts);
  assert.ok(buyAtShop(w, 'chart-fragment'));
  assert.ok(buyAtShop(w, 'chart-fragment'));
  assert.equal(w.progress.shop.chartBought - w.progress.shop.chartSpent, 2);
  assert.equal(w.ship.coins, 2);
  assert.deepEqual(w.progress.charts, charts);
  w.ship.phase = 'moored';
  assert.equal(localShop(w), null);
  assert.equal(buyAtShop(w, 'chart-fragment'), false);
  assert.equal(buyAtShop(w, 'page:instrumentRack'), false);
  assert.equal(w.ship.coins, 2);
  assert.equal(w.progress.shop.chartBought, 2);
  visitShop(w, '青帆集');
  w.ship.coins = 1;
  assert.equal(buyAtShop(w, 'chart-fragment'), false);
  assert.equal(w.ship.coins, 1);
  assert.equal(w.progress.shop.chartBought, 2);
});

test('paid pages share a rising price across plans and shores, and grant only the named local page', () => {
  const w = newWorld('normal');
  visitShop(w, '白鹭灯屿');
  w.ship.coins = 30;
  assert.ok(buyAtShop(w, 'page:instrumentRack'));
  assert.deepEqual(w.ship.fragments.instrumentRack, ['浮标群岛']);
  assert.equal(w.ship.coins, 26);
  assert.equal(buyAtShop(w, 'page:instrumentRack'), false);
  visitShop(w, '松门港');
  assert.equal(buyAtShop(w, 'page:instrumentRack'), false);
  assert.equal(localShop(w)!.offers.find(o => o.id === 'page:frames')?.price, 12);
  assert.ok(buyAtShop(w, 'page:frames'));
  assert.equal(w.ship.coins, 14);
  visitShop(w, '镜湾港');
  assert.equal(localShop(w)!.offers.find(o => o.id === 'page:instrumentRack')?.price, 24);
  assert.equal(buyAtShop(w, 'page:instrumentRack'), false);
  assert.equal(w.progress.shop.pages.length, 2);
  assert.equal(w.ship.coins, 14);
});

test('pages earned at sea and paid pages complete one rack and open the third slot at the counter', () => {
  const w = newWorld('normal');
  for (const sea of ['浮标群岛', '冰镜湾', '断桅群礁']) collectFragment(w, 'instrumentRack', sea);
  visitShop(w, '剪风港');
  w.ship.coins = 10;
  assert.ok(buyAtShop(w, 'page:instrumentRack'));
  assert.equal(w.ship.coins, 6);
  assert.equal(w.ship.loadout.length, 3);
  assert.equal(w.ship.fragments.instrumentRack, undefined);
  assert.ok(w.progress.blueprints.includes('instrumentRack'));
  assert.equal(buyAtShop(w, 'page:instrumentRack'), false);
  assert.equal(w.progress.shop.pages.length, 1);
  assert.equal(w.ship.coins, 6);
});
