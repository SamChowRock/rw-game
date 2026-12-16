import assert from 'node:assert/strict';
import test from 'node:test';
import { chartPlaceName, placeGlyph } from '../src/render/chart-ink.ts';
import { regions } from '../src/world/atlas.ts';
import { newWorld } from '../src/world/harbor.ts';
import { pirateMaxHp } from '../src/world/pirates.ts';

test('海图与小地图按共享航标和各泊地战况区分常驻、临时和中立岛',()=>{
  const w=newWorld('normal');
  const bay=regions['潮门湾'],across=regions['北汊水道'];
  const permanent=bay.places.find(p=>p.kind==='pirate'&&!p.darkOnly)!;
  const temporary=[bay,across].map(r=>({r,place:r.places.find(p=>p.darkOnly)!}));
  assert.equal(placeGlyph(permanent,w),'△');
  for(const {r,place} of temporary){
    assert.equal(placeGlyph(place,w),'▽');
    assert.match(chartPlaceName(place,r,w),/临时敌岛/);
  }
  w.progress.lights['北风灯']='lit';
  for(const {r,place} of temporary){
    assert.equal(placeGlyph(place,w),'∙');
    assert.match(chartPlaceName(place,r,w),/中立岸/);
  }
  assert.equal(placeGlyph(permanent,w),'△');
  assert.match(chartPlaceName(permanent,bay,w),/常驻敌岛/);
  const maxHp=pirateMaxHp(permanent);
  const hits=[maxHp,maxHp-1];
  w.ship.voyage.enemies[permanent.id]={confronted:true,hits,maxHp};
  assert.equal(placeGlyph(permanent,w),'△');
  hits[1]=maxHp;
  assert.equal(placeGlyph(permanent,w),'∙');
  assert.match(chartPlaceName(permanent,bay,w),/中立岸/);
});
