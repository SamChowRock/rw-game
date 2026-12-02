import assert from 'node:assert/strict';
import test from 'node:test';
import { village } from '../src/world/atlas.ts';
import { newWorld } from '../src/world/harbor.ts';
import { cellKey, isMapped, knownRouteSeconds, observe } from '../src/world/survey.ts';

test('estimated sailing time includes the charted approaches at both ends of the lane', () => {
  const { progress } = newWorld();
  observe(progress, village, [230, 500]);
  const seconds = knownRouteSeconds(progress, { region: village, point: [150, 530] },
    { region: village, point: [310, 562] });
  assert.equal(seconds, 8.4); // 30 units to the lane, 160 along it, 62 to the destination.
});

test('cross-region sailing time omits the coordinate reset and requires a sailed crossing', () => {
  const { progress } = newWorld();
  const tide = '潮门湾';
  progress.visited.push(tide);
  observe(progress, village, [3000, 500]);
  observe(progress, tide, [0, 1000]);
  const estimate = () => knownRouteSeconds(progress, { region: village, point: [2910, 500] },
    { region: tide, point: [90, 1000] });
  assert.equal(estimate(), null);
  progress.crossings.push('引航水道');
  assert.equal(estimate(), 6); // 90 units on each side of the seam, at 30 units per second.
  delete progress.charts[tide].cells[cellKey([90, 1000])];
  assert.equal(estimate(), null);
});

test('sailing time stays unknown when surveyed endpoints are separated by uncharted water', () => {
  const { progress, ship } = newWorld();
  const destination = { region: village, point: [900, 500] as [number, number] };
  observe(progress, destination.region, destination.point);
  assert.ok(isMapped(progress, ship.region, ship.point));
  assert.ok(isMapped(progress, destination.region, destination.point));
  assert.equal(knownRouteSeconds(progress, ship, destination), null);
});

test('selecting the current surveyed position has no travel time even off the lane', () => {
  const {progress}=newWorld();
  const here={region:village,point:[654,360] as [number,number]};
  observe(progress,village,here.point);
  assert.equal(knownRouteSeconds(progress,here,here),0);
});

test('charted travel time follows each permanent rigging tier',()=>{
  const {progress}=newWorld();
  const from={region:village,point:[150,530] as [number,number]};
  const to={region:village,point:[310,562] as [number,number]};
  observe(progress,village,[230,500]);
  progress.blueprints.push('oceanSails');
  assert.equal(knownRouteSeconds(progress,from,to),7);
  progress.blueprints.push('stormRig');
  assert.equal(knownRouteSeconds(progress,from,to),6);
  progress.blueprints.push('lightRigging');
  assert.equal(knownRouteSeconds(progress,from,to),5.6);
});
