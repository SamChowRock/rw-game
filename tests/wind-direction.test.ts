import assert from 'node:assert/strict';
import test from 'node:test';
import { relativeWindLabel } from '../src/game/wind.ts';

test('罗盘在转舵时仍显示斜风的助推、受阻与侧推分量',()=>{
  const label=(degrees:number)=>relativeWindLabel(degrees*Math.PI/180);
  assert.match(label(15),/助推.*右舷/);
  assert.match(label(-165),/受阻.*左舷/);
  assert.match(label(75),/助推.*右舷/);
  assert.match(label(255),/受阻.*左舷/);
  // Avoid spurious left/right flicker as the bow finishes turning.
  assert.doesNotMatch(label(359.9),/舷/);
  assert.match(label(-90.1),/横风.*左舷/);
});
