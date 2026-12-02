import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { regions } from '../src/world/atlas.ts';

test('every formal port and landable island has a distinct visible landmark and arrival painting', async () => {
  const berths = Object.values(regions).flatMap(region =>
    region.places.filter(place => place.kind === 'port' || place.kind === 'island'));
  const landmarks = new Set<string>();
  for (const place of berths) {
    assert.ok(place.landmark && place.landmark.trim(), place.name + ' needs a shore landmark');
    assert.ok(!landmarks.has(place.landmark), place.name + ' repeats another landmark');
    landmarks.add(place.landmark);
  }

  const sheet = new URL('../src/port-scenes.css', import.meta.url);
  const css = await readFile(sheet, 'utf8');
  const images = new Map(Array.from(
    css.matchAll(/\[data-berth="([^"]+)"\]\s*\{[^}]*?url\(['"]([^'"]+)['"]\)/g),
    match => [match[1], match[2]] as const));
  assert.deepEqual(new Set(images.keys()), new Set(berths.map(place => place.id)));
  const paintings = new Set<string>();
  for (const [id, path] of images) {
    const bytes = await readFile(new URL(path, sheet));
    const digest = createHash('sha256').update(bytes).digest('hex');
    assert.ok(!paintings.has(digest), id + ' shares an arrival painting');
    paintings.add(digest);
  }
});
