import { regions } from '../world/atlas.ts';
import { inletSignal, markRadius } from '../world/inlet-rescue.ts';
import { trialTarget } from '../world/wave-trial.ts';
import { drawTrialPin, trialCaption } from './wave-trial.ts';
import { cellSize, chartShowsPlace, destinationRoute } from '../world/survey.ts';
import type { Point, World } from '../world/types.ts';
import { chartPlaceName, drawShip, paintWater, placeGlyph } from './chart-ink.ts';
import { drawInletPin } from './inlet-rescue.ts';

// North-up local inset. Only visit the survey cells overlapping this crop, even
// when the full ocean contains several thousand explored cells.
export function createMiniChart(canvas: HTMLCanvasElement, button: HTMLButtonElement) {
  const ctx = canvas.getContext('2d');
  let previous = -Infinity;
  return (world: World, force = false) => {
    const time = performance.now();
    if (!ctx || !force && time - previous < 160) return;
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if (!width || !height) return;
    previous = time;
    const {ship, progress} = world;
    const region = regions[ship.region], survey = progress.charts[region.id];
    const [x, y] = ship.point;
    const scale = width / 700;
    const left = x - width / (2 * scale), top = y - height / (2 * scale);
    const right = left + width / scale, bottom = top + height / scale;
    const project = ([px, py]: Point): Point => [(px - left) * scale, (py - top) * scale];
    const dpr = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(width * dpr)) canvas.width = Math.round(width * dpr);
    if (canvas.height !== Math.round(height * dpr)) canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#e5e1cd';
    ctx.fillRect(0, 0, width, height);
    const cells = new Path2D();
    for (let row = Math.max(0, Math.floor(top / cellSize)); row * cellSize < Math.min(region.height, bottom); row++) {
      for (let col = Math.max(0, Math.floor(left / cellSize)); col * cellSize < Math.min(region.width, right); col++) {
        if (!survey?.cells[col + ',' + row]) continue;
        const px = col * cellSize, py = row * cellSize;
        cells.rect(px, py, Math.min(cellSize, region.width - px), Math.min(cellSize, region.height - py));
      }
    }
    paintWater(ctx, { region, cells, bounds: [left, top, right, bottom] }, project([0, 0]), scale, progress, true,ship.voyage.cleared);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 12px system-ui,sans-serif';
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#f4ecd7';
    const names = [];
    for (const place of region.places) {
      if (!chartShowsPlace(progress,region.id,place) || ship.voyage.cleared.includes(place.id)) continue;
      const [px, py] = project(place.point);
      if (px < 2 || py < 2 || px > width - 2 || py > height - 2) continue;
      names.push(chartPlaceName(place, region, world));
      const glyph = placeGlyph(place, world);
      // Offset symbols at a berth so the center ship does not cover the port.
      const gy = Math.hypot(px - width / 2, py - height / 2) < 7 ? py - 9 : py;
      ctx.strokeText(glyph, px, gy);
      ctx.fillStyle = place.kind === 'beacon' && progress.lights[place.id] ? '#92521e' : '#174247';
      ctx.fillText(glyph, px, gy);
    }
    const trial=trialTarget(world);
    if(trial){
      drawTrialPin(ctx,trial,project(trial.point),[width/2,height/2],true);
      names.push(trialCaption(trial));
    }
    const navigation = destinationRoute(progress, ship), marker = navigation?.marker;
    const target = navigation?.direction ?? (marker?.region === ship.region ? marker.point : null);
    if (target && marker) {
      const [tx, ty] = project(target);
      // Keep distant destinations visible as an edge flag on the same bearing.
      const dx = tx - width / 2, dy = ty - height / 2;
      const fraction = Math.min(1, (width / 2 - 9) / (Math.abs(dx) || 1), (height / 2 - 10) / (Math.abs(dy) || 1));
      const px = width / 2 + dx * fraction, py = height / 2 + dy * fraction;
      ctx.fillStyle = '#90481f';
      ctx.strokeText('⚑', px, py - 4);ctx.fillText('⚑', px, py - 4);
      names.push('目的地 ' + marker.label);
    }
    const signal=inletSignal(world);
    if(signal){
      const survivor=signal.kind==='survivor';
      drawInletPin(ctx,project(signal.point),survivor?0:markRadius*scale,survivor);
      names.push(signal.label);
    }
    ctx.save();
    ctx.translate(width / 2, height / 2);
    ctx.scale(.65, .65);
    drawShip(ctx, [0, 0], ship.heading);
    ctx.restore();
    ctx.font = 'bold 9px ui-monospace,monospace';
    ctx.fillStyle = '#405952';ctx.fillText('N', width - 8, 8);
    const description = '打开海图。' + region.id + '，船位居中，北向上。' + names.join('、');
    if (button.getAttribute('aria-label') !== description) button.setAttribute('aria-label', description);
  };
}
