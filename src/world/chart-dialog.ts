import { chartPlaceName, drawShip, paintWater, placeGlyph } from '../render/chart-ink.ts';
import { drawInletPin } from '../render/inlet-rescue.ts';
import { drawTrialPin, trialCaption } from '../render/wave-trial.ts';
import { trialTarget } from './wave-trial.ts';
import { distance, landAt, regions } from './atlas.ts';
import { button, choices, el, select, write } from './dom.ts';
import { activeReport, inletSignal, markRadius } from './inlet-rescue.ts';
import { lampHints } from './lighthouse.ts';
import { counts, placeName, routeProjection, sailingTime } from './labels.ts';
import { hostileShore, patrolDispersed } from './pirates.ts';
import { missingChartHint, missingChartQuest } from './quests.ts';
import { requestCue } from './sea-requests.ts';
import { showFleetAtlas } from './voyage-ui.ts';
import { addMarker, cellSize, chartShowsPlace, courseStatus, isMapped, knownRoutePlan, needsReefClearance, removeMarker, setDestination } from './survey.ts';
import type { Marker, Place, Point, Progress, Region, Ship, World } from './types.ts';

type Bounds = [left: number, top: number, right: number, bottom: number];
type Camera = { center: Point; zoom: number };
type Chart = { region: Region; cells: Path2D; bounds: Bounds; places: Place[]; offset: Point; scale: number };
type Selection = { point: Point; place?: Place; marker?: Marker };
type Contact = { start: Point; point: Point; moved: boolean };

const ink = '#183f3f';
const paper = '#e5e1cd';
const gold = '#a05a20';
const clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(high, n));
const middle = (a: Point, b: Point): Point => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const center = ([left, top, right, bottom]: Bounds): Point => middle([left, top], [right, bottom]);

function chartFor(region: Region, progress: Progress, cleared:readonly string[]): Chart {
  const survey = progress.charts[region.id];
  const cells = new Path2D();
  let bounds: Bounds = [Infinity, Infinity, -Infinity, -Infinity];
  for (const key of Object.keys(survey?.cells ?? {})) {
    const [column, row] = key.split(',').map(Number);
    const x = column * cellSize;
    const y = row * cellSize;
    if (!Number.isInteger(column) || !Number.isInteger(row) || x < 0 || y < 0 || x >= region.width || y >= region.height) continue;
    const right = Math.min(x + cellSize, region.width);
    const bottom = Math.min(y + cellSize, region.height);
    cells.rect(x, y, right - x, bottom - y);
    bounds = [Math.min(bounds[0], x), Math.min(bounds[1], y), Math.max(bounds[2], right), Math.max(bounds[3], bottom)];
  }
  if (!Number.isFinite(bounds[0])) {
    bounds = [region.width / 2 - 100, region.height / 2 - 100, region.width / 2 + 100, region.height / 2 + 100];
  }
  const scale = Math.min(246 / region.width, 174 / region.height);
  // Keep each measured outline in its atlas position and preserve its local aspect ratio.
  const guided=!missingChartQuest(progress,region.id);
  return {
    region, cells, bounds, scale,
    places: region.places.filter(place => chartShowsPlace(progress,region.id,place) && !cleared.includes(place.id) && (guided || place.kind!=='beacon')),
    offset: [region.overview[0] * 540 - scale * region.width / 2, region.overview[1] * 250 - scale * region.height / 2],
  };
}

function overviewPoint(chart: Chart, [x, y]: Point): Point {
  return [chart.offset[0] + x * chart.scale, chart.offset[1] + y * chart.scale];
}

function chartText(ctx: CanvasRenderingContext2D, label: string, point: Point, bold = false) {
  ctx.font = (bold ? '650 ' : '500 ') + '12px system-ui, "PingFang SC", sans-serif';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 3;
  ctx.strokeStyle = paper;
  ctx.strokeText(label, ...point);
  ctx.fillStyle = ink;
  ctx.fillText(label, ...point);
}

function visitedPlaceName(place: Place, region: Region, world: World) {
  const label = chartPlaceName(place, region, world);
  if (place.kind !== 'port') return label;
  if(needsReefClearance(world.progress,{region:region.id,point:place.point}))return label+'（封港，待清礁）';
  return label + (world.progress.ports.includes(place.id) ? '（已停靠）' : '（未停靠）');
}

export function createChartDialog(getWorld: () => World, onEdit: () => void, onClose: () => void) {
  const dialog = el<HTMLDialogElement>('atlas-dialog');
  const canvas = el<HTMLCanvasElement>('atlas-canvas');
  const ctx = canvas.getContext('2d');
  const regionSelect = select('atlas-region');
  const placeSelect = select('atlas-place');
  const portPreview = el('atlas-port-preview');
  const nameInput = el<HTMLInputElement>('marker-name');
  const list = el('marker-list');
  const add = button('add-marker');
  const direct = button('atlas-destination');
  const legs = el('atlas-legs');
  const localView = button('atlas-local');
  const worldView = button('atlas-world');
  const controls = [button('zoom-out'), button('zoom-in')];
  const cameras = new Map<string, Camera>();
  const pointers = new Map<number, Contact>();
  let chartId = '';
  let overview = false;
  let charts = new Map<string, Chart>();
  let worldBounds: Bounds = [0, 0, 0, 0];
  let selection: Selection | undefined;
  let overviewHits: { id: string; bounds: Bounds }[] = [];

  const legend = '➤ 船位　◇ 暗灯　◆ 亮灯　斜纹 雾带　∷ 灯照礁区　□ 未停靠　■ 已停靠　🔧 修船　⚑ 标记';
  const prompt = '点选港口或航标可直接设为目的地，也可标记已测水面。';
  const size = (): Point => [canvas.clientWidth, canvas.clientHeight];
  const cameraKey = () => overview ? '' : chartId;
  const bounds = () => overview ? worldBounds : charts.get(chartId)!.bounds;
  const camera = (): Camera => {
    const key = cameraKey();
    let current = cameras.get(key);
    if (!current) {
      current = { center: center(bounds()), zoom: 1 };
      cameras.set(key, current);
    }
    return current;
  };
  function fitScale() {
    const [width, height] = size();
    const [left, top, right, bottom] = bounds();
    const padding = overview ? 50 : 72;
    return Math.min(Math.max(1, width - padding) / Math.max(160, right - left),
      Math.max(1, height - padding) / Math.max(100, bottom - top), overview ? 5 : 1.15);
  }
  function projection() {
    const current = camera();
    const scale = fitScale() * current.zoom;
    const [width, height] = size();
    const origin: Point = [width / 2 - current.center[0] * scale, height / 2 - current.center[1] * scale];
    return {
      scale, origin,
      project: ([x, y]: Point): Point => [origin[0] + x * scale, origin[1] + y * scale],
      unproject: ([x, y]: Point): Point => [(x - origin[0]) / scale, (y - origin[1]) / scale],
    };
  }

  function collectCharts(progress: Progress, ship: Ship) {
    const visible = [...new Set([ship.region, ...progress.visited])].filter(id => regions[id]);
    charts = new Map(visible.map(id => [id, chartFor(regions[id], progress,ship.voyage.cleared)]));
    const cue=requestCue(getWorld()),signal=inletSignal(getWorld());
    function include([x,y]:Point,r:number){
      const b=charts.get(ship.region)!.bounds;
      b[0]=Math.min(b[0],x-r);b[1]=Math.min(b[1],y-r);
      b[2]=Math.max(b[2],x+r);b[3]=Math.max(b[3],y+r);
    }
    if(cue?.point&&cue.radius)include(cue.point,cue.radius);
    if(signal)include(signal.point,markRadius);
    const trial=trialTarget(getWorld());
    if(trial)include(trial.point,64);
    worldBounds = [Infinity, Infinity, -Infinity, -Infinity];
    for (const chart of charts.values()) {
      const [left, top, right, bottom] = chart.bounds;
      const [x, y] = overviewPoint(chart, [left, top]);
      const [r, b] = overviewPoint(chart, [right, bottom]);
      worldBounds = [Math.min(worldBounds[0], x), Math.min(worldBounds[1], y - 9), Math.max(worldBounds[2], r), Math.max(worldBounds[3], b)];
    }
  }

  function drawOverview(context: CanvasRenderingContext2D, progress: Progress, ship: Ship, view: ReturnType<typeof projection>) {
    overviewHits = [];
    for (const chart of charts.values()) {
      paintWater(context, chart, view.project(chart.offset), view.scale * chart.scale, progress, false);
    }
    context.beginPath();
    const crossings = new Set(progress.crossings);
    const drawn = new Set<string>();
    for (const chart of charts.values()) {
      for (const exit of chart.region.exits) {
        const other = charts.get(exit.to);
        if (!other || drawn.has(exit.id)) continue;
        const crossed=crossings.has(exit.id),lit=!!progress.lights[exit.id];
        if (!crossed&&!lit)continue;
        const back = other.region.exits.find(entry => entry.id === exit.id);
        if (!back) continue;
        if(!crossed&&!progress.won&&(!chart.places.some(p=>p.id==='航口/'+exit.id)||
            !other.places.some(p=>p.id==='航口/'+exit.id)))continue;
        drawn.add(exit.id);
        context.beginPath();
        context.moveTo(...view.project(overviewPoint(chart, exit.point)));
        context.lineTo(...view.project(overviewPoint(other, back.point)));
        context.setLineDash(crossed?[]:[4,3]);
        context.strokeStyle=lit?gold:'#456c62';
        context.lineWidth=lit?2:1.5;
        context.stroke();
      }
    }
    context.setLineDash([]);
    for (const chart of charts.values()) {
      for (const place of chart.places) {
        if (place.kind !== 'exit') continue;
        const point = view.project(overviewPoint(chart, place.point));
        context.beginPath();
        context.arc(...point, 2.8, 0, Math.PI * 2);
        context.fillStyle = paper;
        context.fill();
        context.strokeStyle = ink;
        context.lineWidth = 1;
        context.stroke();
        overviewHits.push({ id: chart.region.id, bounds: [point[0] - 6, point[1] - 6, point[0] + 6, point[1] + 6] });
      }
      const [left, top, right] = chart.bounds;
      const [x, y] = view.project(overviewPoint(chart, [(left + right) / 2, top]));
      context.textAlign = 'center';
      context.textBaseline = 'bottom';
      chartText(context, chart.region.id, [x, y - 5], chart.region.id === ship.region);
      const halfText = context.measureText(chart.region.id).width / 2;
      overviewHits.push({ id: chart.region.id, bounds: [x - halfText - 5, y - 23, x + halfText + 5, y - 1] });
    }
    const shipChart = charts.get(ship.region);
    if (shipChart) drawShip(context, view.project(overviewPoint(shipChart, ship.point)), ship.heading);
  }

  function drawLocal(context: CanvasRenderingContext2D, world: World, view: ReturnType<typeof projection>) {
    const { progress, ship } = world;
    const chart = charts.get(chartId)!;
    paintWater(context, chart, view.origin, view.scale, progress, true,ship.voyage.cleared);
    const occupied: Bounds[] = [];
    const trial=ship.region===chartId?trialTarget(world):undefined;
    if(trial){
      const [sx,sy]=view.project(ship.point);
      const title=drawTrialPin(context,trial,view.project(trial.point),[sx,sy]);
      if(title)occupied.push([title[0]-52,title[1]-12,title[0]+52,title[1]+12]);
      occupied.push([sx-10,sy-10,sx+10,sy+10]);
    }
    context.textBaseline = 'middle';
    context.textAlign = 'center';
    const positions = chart.places.map(place => ({ place, point: view.project(place.point) }));
    for (const { place, point } of positions) {
      context.font = '650 16px system-ui, "PingFang SC", sans-serif';
      context.fillStyle = place.kind === 'beacon' && progress.lights[place.id] ? gold : ink;
      context.lineWidth = 2.5;
      context.strokeStyle = paper;
      context.lineJoin = 'round';
      const symbol = placeGlyph(place, world);
      context.strokeText(symbol, ...point);
      context.fillText(symbol, ...point);
    }
    const [width, height] = size();
    context.textAlign = 'left';
    for (const { place, point: [x, y] } of positions) {
      if (!['port', 'island', 'exit', 'beacon', 'seamark'].includes(place.kind) || x < 0 || x > width || y < 0 || y > height) continue;
      const label = place.kind === 'island' ? place.name : placeName(place, chart.region, progress);
      context.font = '500 12px system-ui, "PingFang SC", sans-serif';
      const textWidth = context.measureText(label).width;
      const left = x + textWidth + 13 < width ? x + 11 : x - textWidth - 11;
      for(const row of trial?[y,y-18,y+18]:[y]){
        const box: Bounds = [left, row - 6, left + textWidth, row + 6];
        if (occupied.some(([a, b, c, d]) => box[0] < c && box[1] < d && box[2] > a && box[3] > b)) continue;
        occupied.push(box);
        chartText(context, label, [left, row]);
        break;
      }
    }
    for (const marker of progress.markers) {
      if (marker.region !== chartId) continue;
      const [x, y] = view.project(marker.point);
      context.beginPath();
      context.moveTo(x, y + 2);
      context.lineTo(x, y - 12);
      context.lineTo(x + 9, y - 9);
      context.lineTo(x, y - 5);
      context.lineWidth = 2;
      context.strokeStyle = progress.destination === marker.id ? gold : ink;
      context.fillStyle = progress.destination === marker.id ? '#efc383' : '#eff1d9';
      context.fill();
      context.stroke();
    }
    if (selection) {
      context.beginPath();
      context.arc(...view.project(selection.point), 10, 0, Math.PI * 2);
      context.lineWidth = 2;
      context.strokeStyle = gold;
      context.stroke();
    }
    if (ship.region === chartId) {
      const cue=requestCue(getWorld());
      if(cue?.point&&(cue.stage==='search'||cue.stage==='target')){
        const [x,y]=view.project(cue.point),r=cue.radius?cue.radius*view.scale:9;
        context.save();
        context.beginPath();
        context.arc(x,y,r,0,2*Math.PI);
        context.fillStyle='#e9ab3530';context.fill();
        context.strokeStyle='#96491c';context.lineWidth=2;
        if(cue.radius)context.setLineDash([6,4]);
        context.stroke();context.setLineDash([]);
        context.beginPath();context.moveTo(x-5,y-5);context.lineTo(x+5,y+5);
        context.moveTo(x+5,y-5);context.lineTo(x-5,y+5);context.stroke();
        chartText(context,cue.title,[x+8,y-r-4]);
        context.restore();
      }
      const signal=inletSignal(world);
      if(signal){
        const [x,y]=view.project(signal.point),survivor=signal.kind==='survivor';
        const radius=survivor?0:markRadius*view.scale;
        drawInletPin(context,[x,y],radius,survivor);
        context.save();context.textAlign='center';
        const offset=radius>48?16:radius+16;
        chartText(context,signal.label,[x,y<offset+8?y+offset:y-offset],true);
        context.restore();
      }
      drawShip(context, view.project(ship.point), ship.heading);
    }
  }

  function paint() {
    if (!dialog.open || !ctx) return;
    const [width, height] = size();
    if (!width || !height) return;
    const pixelRatio = window.devicePixelRatio || 1;
    const pixelWidth = Math.round(width * pixelRatio);
    const pixelHeight = Math.round(height * pixelRatio);
    if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
    if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
    ctx.setTransform(pixelWidth / width, 0, 0, pixelHeight / height, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const world = getWorld();
    const view = projection();
    if (overview) drawOverview(ctx, world.progress, world.ship, view);
    else drawLocal(ctx, world, view);
    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
    chartText(ctx, '↑ 北', [width - 11, 10], true);
  }

  function selectedMarker(progress:Progress) {
    if (!selection) return;
    if (selection.marker) return selection.marker;
    const point = selection.point;
    const same = (m:Marker) => m.region === chartId && distance(m.point,point)<1e-6;
    return progress.markers.find(m => m.id === progress.destination && same(m)) ?? progress.markers.find(same);
  }

  function describeSelection(message?: string) {
    const world = getWorld(), { progress, ship } = world;
    const chart = charts.get(chartId)!;
    placeSelect.value = selection?.place?.id ?? '';
    const marker = selectedMarker(progress);
    const label = selection?.place ? visitedPlaceName(selection.place, chart.region, world) : marker?.label;
    let detail = message ?? (overview ? '点选海区查看局部海图。' : label || (selection ? '已测绘水面' : prompt));
    if(!message&&!selection&&!overview&&chartId===ship.region){
      const cue=requestCue(getWorld());
      if(cue?.stage==='search'||cue?.stage==='target')detail=cue.title+' · '+cue.detail;
      const signal=inletSignal(world),job=ship.inlet;
      const clue=job?.id===ship.region&&!job.aboard?activeReport(world)?.marks[(job.trail??0)-1]?.clue:undefined;
      const search=signal?.label??clue;
      if(search)detail='岛后搜救 · '+search+(detail!==prompt?'　'+detail:'');
      const trial=trialTarget(world);
      if(trial)detail=trialCaption(trial)+(detail!==prompt?'　'+detail:'');
    }
    const berth = overview ? undefined : selection?.place;
    const active = !!marker && marker.id === progress.destination;
    direct.hidden = overview || (!marker && !berth);
    direct.setAttribute('aria-pressed', String(active));
    direct.textContent = active ? '取消目的地' : '设为目的地';
    if (!message && berth?.kind === 'pirate') {
      if (!hostileShore(world, berth)) {
        detail += patrolDispersed(progress, berth) ? ' · 灯亮后转为中立，靠岸 −2' : ' · 驻船已沉，靠岸 −2';
      } else if (berth.darkOnly) {
        detail += ' · 点亮本区任一相连航标即可转为中立。海峡两侧共享灯光，已出海的追船仍会追击。';
      } else detail += ' · 点灯不影响常驻敌岛。';
    }
    if(!message&&berth?.kind==='seamark'){
      const gate=chart.region.tideGate;
      const note=gate&&berth.id===gate.mark.id?'通往'+gate.mouth.to+'。白浪分开时从两桩之间穿过，每 16 秒通潮 8 秒。':
        berth.id==='守望水船'?'驶近后发信，每航次最多取 8 点补给。':
        berth.id==='月弧流'?'顺着弯流每秒可借 9 单位水速，横切浪带即可离开。':'已从此处取到方位。两条方位线相交处有船。';
      detail+=' · '+note;
    }
    if(!message&&berth?.kind==='beacon'&&progress.lights[berth.id]&&lampHints[berth.id])detail+=' · '+lampHints[berth.id];
    portPreview.hidden = !berth?.landmark;
    if (berth?.landmark) {
      portPreview.dataset.berth = berth.id;
      if (!message) detail += ' · ' + berth.landmark;
    } else {
      delete portPreview.dataset.berth;
    }
    legs.hidden=true;
    legs.replaceChildren();
    if (!overview && selection) {
      const destination = { region: chartId, point: selection.point };
      const status = courseStatus(progress,ship,destination);
      if(status==='approach')detail+=' · 巡航将在封港礁前暂停';
      const plan = status==='arrived'||status==='clearing'?null:knownRoutePlan(progress, ship, destination);
      if(status==='arrived')detail+=' · 已抵达';
      else if(status==='clearing')detail+=' · 请先清开封港礁';
      else if(plan){
        if(status==='approach')detail+=' · 估算至清礁位置';
        const budget=routeProjection(world,plan.legs);
        if(!budget.stop)detail+=' · 本船'+budget.hud;
        else {
          detail+=' · 全程约 '+sailingTime(plan.seconds)+' · '+budget.stop+'。';
          legs.hidden=false;
          for(const {port,text,shortage} of budget.segments){
            const item=document.createElement('li');
            item.textContent=(port??(status==='approach'?'封港礁前':label??'目的地'))+' · '+text;
            item.toggleAttribute('data-shortage',shortage);
            legs.append(item);
          }
        }
      }else if(berth?.kind!=='seamark')detail+=' · 航路尚未测通';
    }
    write('atlas-selection', detail);
    add.disabled = overview || !selection;
    nameInput.disabled = add.disabled;
  }

  function toggleDestination(marker:Marker) {
    const {progress,ship}=getWorld();
    const cancel=progress.destination===marker.id;
    setDestination(progress,cancel?null:marker.id);
    ship.cruise=null;
    onEdit();
    renderMarkers();
    const feedback=(cancel?'已取消目的地':'已设为目的地')+'「'+marker.label+'」';
    describeSelection(selectedMarker(progress)?.id===marker.id?feedback:undefined);
    paint();
  }

  direct.onclick=()=>{
    if(overview||!selection||direct.hidden)return;
    const {progress}=getWorld();
    const label=nameInput.value.trim()||(selection.place&&placeName(selection.place,charts.get(chartId)!.region,progress));
    const marker=selectedMarker(progress)??addMarker(progress,chartId,selection.point,label);
    if(!marker){describeSelection('此处不能设为目的地');return;}
    nameInput.value='';
    toggleDestination(marker);
  };

  function renderMarkers() {
    const { progress } = getWorld();
    const records = progress.markers.map(marker => {
      const row = document.createElement('div');
      row.className = 'marker-record';
      const title = document.createElement('b');
      title.textContent = marker.label;
      const location = document.createElement('p');
      location.textContent = marker.region;
      const toolbar = document.createElement('div');
      toolbar.className = 'toolbar';
      const control = (label: string, action: () => void) => {
        const item = document.createElement('button');
        item.type = 'button';
        item.textContent = label;
        item.setAttribute('aria-label', label + ' ' + marker.label);
        item.onclick = action;
        return item;
      };
      const active = progress.destination === marker.id;
      const locate = control('查看', () => {
        showRegion(marker.region, { point: marker.point, marker });
        placeSelect.focus();
      });
      const destination = control(active ? '取消目的地' : '设为目的地', () => {
        toggleDestination(marker);
        toolbarFor(marker.id)?.querySelector<HTMLButtonElement>('button[aria-pressed]')?.focus();
      });
      destination.setAttribute('aria-pressed', String(active));
      const remove = control('删除', () => {
        const world = getWorld();
        if (world.progress.destination === marker.id) world.ship.cruise = null;
        removeMarker(world.progress, marker.id);
        if (selection?.marker?.id === marker.id) selection = { point: marker.point };
        onEdit();
        refresh();
        (list.querySelector('button') ?? worldView).focus();
      });
      remove.setAttribute('aria-label', '删除标记 ' + marker.label);
      toolbar.dataset.marker = marker.id;
      toolbar.append(locate, destination, remove);
      row.append(title, location, toolbar);
      return row;
    });
    if (!records.length) {
      const empty = document.createElement('small');
      empty.textContent = '暂无标记';
      list.replaceChildren(empty);
    } else {
      list.replaceChildren(...records);
    }
  }

  function toolbarFor(id: string) {
    return [...list.querySelectorAll<HTMLElement>('[data-marker]')].find(toolbar => toolbar.dataset.marker === id);
  }

  function refresh() {
    const world = getWorld(), { progress, ship } = world;
    localView.setAttribute('aria-pressed', String(!overview));
    worldView.setAttribute('aria-pressed', String(overview));
    const chart = charts.get(chartId)!;
    const regionChoices: [string, string][] = [...charts.keys()].map(id =>
      [id, progress.unfinishedSeas?.includes(id) ? id + '（未穿过逆浪）' : id]);
    if (overview) regionChoices.unshift(['', '选择海区']);
    choices(regionSelect, regionChoices, overview ? '' : chartId);
    choices(placeSelect, [['', '选择地标'], ...chart.places.map((place): [string, string] =>
      [place.id, visitedPlaceName(place, chart.region, world)])], '');
    el('places-field').hidden = overview;
    el('marker-field').hidden = overview;
    add.hidden = overview;
    write('atlas-count', overview ? counts(progress) : chartId + '　' + counts(progress));
    const missing=missingChartQuest(progress,chartId);
    const islands=chart.places.some(p=>p.kind==='pirate')?'　△ 常驻敌岛　▽ 临时敌岛　∙ 中立岸':'';
    showFleetAtlas(progress,overview);
    write('map-legend', overview ? '➤ 船位　◎ 已发现航口　实线 已穿过的海峡　金线 通邮（虚线未穿过）' :
      (missing?'目视航行 · '+missingChartHint(progress,missing):legend)+islands);
    canvas.setAttribute('aria-label', overview ? '世界总览，点选海区查看局部图' : '已测绘水面与地标，轻点选点，拖动平移，滚轮缩放');
    regionSelect.setAttribute('aria-label', '已发现海区，当前船位在' + ship.region);
    describeSelection();
    renderMarkers();
    paint();
  }

  function showRegion(id: string, next?: Selection) {
    if (!charts.has(id)) return;
    const previous = chartId;
    const fromOverview = overview;
    overview = false;
    chartId = id;
    if (next || previous !== id || fromOverview) selection = next;
    if (next) camera().center = [...next.point];
    nameInput.value = '';
    refresh();
  }

  function chooseAt(point: Point) {
    const progress = getWorld().progress;
    const { unproject, project } = projection();
    const [x, y] = unproject(point);
    if (overview) {
      const [sx, sy] = point;
      const hit = overviewHits.find(({ bounds: [l, t, r, b] }) => sx >= l && sx <= r && sy >= t && sy <= b);
      const chart = hit ? charts.get(hit.id) : [...charts.values()].find(c =>
        isMapped(progress, c.region.id, [(x - c.offset[0]) / c.scale, (y - c.offset[1]) / c.scale]));
      if (chart) showRegion(chart.region.id);
      else write('atlas-selection', '此处尚未测绘');
      return;
    }
    const chart = charts.get(chartId)!;
    const near = (m:Marker) => m.region === chartId && distance(project(m.point), point) <= 9;
    const marker = progress.markers.find(m => m.id === progress.destination && near(m)) ?? progress.markers.find(near);
    const closest = chart.places.reduce<Place | undefined>((found, place) => {
      const gap = distance(project(place.point), point);
      return gap <= 10 && (!found || gap < distance(project(found.point), point)) ? place : found;
    }, undefined);
    const target: Point = [x, y];
    selection = marker ? { point: marker.point, marker } : closest ? { point: closest.point, place: closest } : undefined;
    const mapped = isMapped(progress, chartId, target);
    if (!selection && mapped && !landAt(chart.region, target)) selection = { point: target };
    nameInput.value = '';
    describeSelection(selection ? undefined : mapped ? '此处是陆地' : '此处尚未测绘');
    paint();
  }

  function offset(event: MouseEvent): Point {
    const rect = canvas.getBoundingClientRect();
    return [event.clientX - rect.left - canvas.clientLeft, event.clientY - rect.top - canvas.clientTop];
  }

  function moveView(from: Point, to: Point, factor = 1) {
    const anchor = projection().unproject(from);
    const current = camera();
    current.zoom = clamp(current.zoom * factor, 0.6, overview ? 12 : 8);
    const [width, height] = size();
    const scale = fitScale() * current.zoom;
    const [left, top, right, bottom] = bounds();
    current.center = [
      clamp(anchor[0] - (to[0] - width / 2) / scale, left, right),
      clamp(anchor[1] - (to[1] - height / 2) / scale, top, bottom),
    ];
    paint();
  }

  canvas.addEventListener('wheel', event => {
    event.preventDefault();
    const at = offset(event);
    const step = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? canvas.clientHeight : 1;
    moveView(at, at, Math.exp(clamp(-event.deltaY * step * 0.0018, -0.7, 0.7)));
  }, { passive: false });
  canvas.addEventListener('pointerdown', event => {
    if (event.button !== 0 || pointers.size >= 2) return;
    event.preventDefault();
    el('atlas-keys').focus({ preventScroll: true });
    const point = offset(event);
    pointers.set(event.pointerId, { start: point, point, moved: pointers.size > 0 });
    if (pointers.size > 1) for (const contact of pointers.values()) contact.moved = true;
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', event => {
    const contact = pointers.get(event.pointerId);
    if (!contact) return;
    const point = offset(event);
    const other = [...pointers.values()].find(candidate => candidate !== contact);
    if (other) {
      const oldGap = Math.max(1, distance(contact.point, other.point));
      moveView(middle(contact.point, other.point), middle(point, other.point), distance(point, other.point) / oldGap);
    } else if (contact.moved || distance(contact.start, point) >= 5) {
      moveView(contact.moved ? contact.point : contact.start, point);
      contact.moved = true;
    }
    contact.point = point;
  });
  canvas.addEventListener('pointerup', event => {
    const contact = pointers.get(event.pointerId);
    pointers.delete(event.pointerId);
    const point = offset(event);
    if (contact && !contact.moved && distance(contact.start, point) < 5) chooseAt(point);
  });
  for (const type of ['pointercancel', 'lostpointercapture'] as const) {
    canvas.addEventListener(type, event => pointers.delete(event.pointerId));
  }

  localView.onclick = () => showRegion(chartId);
  worldView.onclick = () => {
    if (overview) return;
    overview = true;
    refresh();
  };
  regionSelect.onchange = () => showRegion(regionSelect.value);
  placeSelect.onchange = () => {
    const place = charts.get(chartId)?.places.find(site => site.id === placeSelect.value);
    selection = place && { place, point: place.point };
    if (place) camera().center = [...place.point];
    nameInput.value = '';
    describeSelection();
    paint();
  };
  controls.forEach((control, index) => {
    control.onclick = () => {
      const [width, height] = size();
      const at: Point = [width / 2, height / 2];
      moveView(at, at, index ? 1.35 : 1 / 1.35);
    };
  });
  button('zoom-fit').onclick = () => {
    cameras.delete(cameraKey());
    paint();
  };
  add.onclick = () => {
    if (!selection || overview) return;
    const { progress } = getWorld();
    const place = selection.place;
    const label = nameInput.value.trim() || (place && placeName(place, charts.get(chartId)!.region, progress));
    const marker = addMarker(progress, chartId, selection.point, label || undefined);
    if (!marker) {
      describeSelection('此处不能添加标记');
      return;
    }
    nameInput.value = '';
    onEdit();
    renderMarkers();
    describeSelection('已添加标记「' + marker.label + '」');
    paint();
  };
  nameInput.addEventListener('keydown', event => {
    if (event.key === 'Enter') add.click();
  });

  function close() {
    if (dialog.open) dialog.close();
  }
  button('atlas-close').onclick = close;
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    pointers.clear();
    onClose();
  });
  new ResizeObserver(paint).observe(canvas);

  return {
    open() {
      if (dialog.open) return;
      const { progress, ship } = getWorld();
      collectCharts(progress, ship);
      chartId = ship.region;
      overview = false;
      cameras.clear();
      selection = undefined;
      nameInput.value = '';
      dialog.showModal();
      refresh();
    },
    close,
    isOpen: () => dialog.open,
  };
}
