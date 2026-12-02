import {outposts,allegiance,friendlyIsland,islandServices} from '../game/factions.ts';
import { forks } from '../game/forks.ts';
import { shotPoint,shipTier } from '../game/fishing.ts';
import { enemySite, fuse } from '../game/enemies.ts';
import { mapId,templateIndex } from '../game/atlas.ts';
import { channel } from '../game/channels.ts';
import { reaches } from '../game/campaign.ts';
import { sightRadius, channelLines, visitedLines, tracks } from '../game/exploration.ts';
import { drawFog } from './fog.js';
import { lightLanes,encounterLanes,bow, cameraTime, shipTime, visibility, fogEntry, lightLane, voyageRules, steering, wind } from '../game/game.ts';
import { waters, shoreline, worldSize, chartScale, moonBayCoasts } from '../game/waters.ts';
import { Mesh } from './mesh.js';
import { createGPU } from './gpu.js';
import { courseCamera } from './camera.ts';
const { width: W, height: H } = worldSize;
function rescueMarker(c, x, y, raft) {
    if (raft) {
        c.circle(x, y, 8, '#ffb56e', true);
        for(let i = 0; i < 4; i++){
            const arc = Array.from({
                length: 6
            }, (_, k)=>{
                const a = i * Math.PI / 2 + .6 * k / 5;
                return [x + 6.4 * Math.cos(a), y + 6.4 * Math.sin(a)];
            });
            c.line(arc, '#fff5d8', 3);
        }
        c.circle(x, y, 4, '#16404c', true);
    } else {
        c.polygon([[x - 9, y + 6], [x - 4, y - 5], [x, y - 1], [x + 4, y - 9], [x + 10, y + 6]], '#f39b8b');
        c.line([[x - 11, y + 8], [x - 6, y + 9], [x, y + 8], [x + 6, y + 9], [x + 11, y + 8]], '#eacac1');
    }
}
// Broad, round shore strokes keep the original bay contours even at acute corners.
function roundedShore(c, points, width, color) {
    for (let i = 0; i < points.length; i++) {
        const prev = points[(i + points.length - 1) % points.length];
        const p = points[i], next = points[(i + 1) % points.length];
        c.line([p, next], color, width);
        const ax = p[0] - prev[0], ay = p[1] - prev[1];
        const bx = next[0] - p[0], by = next[1] - p[1];
        const turn = Math.atan2(ax * by - ay * bx, ax * bx + ay * by);
        if (Math.abs(turn) < 1e-6) continue;
        const start = Math.atan2(ay, ax) - Math.sign(turn) * Math.PI / 2;
        const n = Math.max(1, Math.ceil(Math.abs(turn) * Math.sqrt(width / 2)));
        const edge = angle => [p[0] + width / 2 * Math.cos(angle), p[1] + width / 2 * Math.sin(angle)];
        let before = edge(start);
        for (let k = 1; k <= n; k++) {
            const after = edge(start + turn * k / n);
            c.triangleColors([p, before, after], [color, color, color]);
            before = after;
        }
    }
}

function coast(c, sea, points) {
    for (const [width, color] of [
        [60, '#285a60'],
        [58, '#12444d'],
        [38, '#306268'],
        [36, '#194b50'],
        [17, '#43746e'],
        [15, '#265652']
    ]){
        roundedShore(sea, points, width, color);
    }
    roundedShore(c, points, 4, '#839178');
    c.polygon(points, '#526957');
    // Intersect every slanting hatch with the shoreline before emitting the visible segments.
    const spacing=Math.max(1,(Math.max(...points.map(p=>p[0]))-Math.min(...points.map(p=>p[0])))/650);
    const leftEdge = Math.max(0, Math.floor(Math.min(...points.map(p => p[0])) / 12) * 12);
    const rightEdge = Math.min(W, Math.max(...points.map(p => p[0])));
    const topEdge = Math.floor(Math.min(...points.map(p => p[1])) / 8) * 8;
    const bottomEdge = Math.max(...points.map(p => p[1]));
    for(let y = topEdge; y <= bottomEdge; y += 8*spacing){
        for(let x = leftEdge; x <= rightEdge; x += 12*spacing){
            if (Math.sin(x * .32 + y * 1.9) <= .22) continue;
            const crossings = [];
            for(let i = 0; i < points.length; i++){
                const a = points[i], b = points[(i + 1) % points.length];
                const ya = a[1] - y + .4 * (a[0] - x), yb = b[1] - y + .4 * (b[0] - x);
                if ((ya > 0) === (yb > 0)) continue;
                crossings.push(a[0] + (b[0] - a[0]) * ya / (ya - yb));
            }
            crossings.sort((a, b)=>a - b);
            for(let i = 0; i + 1 < crossings.length; i += 2){
                const left = Math.max(x, crossings[i]), right = Math.min(x + 5, crossings[i + 1]);
                if (left < right) c.line([[left, y - .4 * (left - x)], [right, y - .4 * (right - x)]], '#6b8064');
            }
        }
    }
}
function house(c, x, y, s = 1) {
    c.save();
    c.translate(x, y);
    c.scale(s, s);
    c.polygon([[0, 0], [18, -4], [27, 1], [9, 6]], '#293f3e');
    c.polygon([[0, -4], [16, -8], [16, -2], [0, 2]], '#cbb58c');
    c.polygon([[16, -8], [23, -3], [23, 1], [16, -2]], '#9c815e');
    c.polygon([[-2, -4], [4, -11], [20, -15], [15, -8]], '#d88364');
    c.polygon([[15, -8], [20, -15], [25, -8], [23, -3]], '#9b5949');
    c.rect(3, -3, 3, 4, '#405451');
    c.restore();
}
function lightTower(c, x, y) {
    c.save();
    c.translate(x, y);
    c.polygon([[-9, 0], [10, -3], [37, 8], [23, 12]], '#304740');
    c.polygon([[-9, 0], [9, 0], [5, -42], [-4, -42]], '#eee3ba');
    c.polygon([[-8, -12], [8, -12], [7, -24], [-6, -24]], '#c3604a');
    c.polygon([[4, -41], [9, 0], [5, 0], [1, -41]], '#364c4950');
    c.rect(-9, -43, 18, 3, '#233d43');
    c.rect(-6, -54, 12, 11, '#233d43');
    c.rect(-4, -52, 3, 7, '#ffe9a1');
    c.rect(1, -52, 3, 7, '#ffe9a1');
    c.polygon([[-9, -54], [0, -61], [9, -54]], '#bd684c');
    c.line([[0, -62], [0, -67]], '#e5c58c');
    c.restore();
}
const moonTower = [657, 365];
function moonBay(c, sea, label) {
    for (const polygon of moonBayCoasts) coast(c,sea,polygon);
    for (const [x, y] of [[35, 369], [785, 59]]){
        c.save();
        c.translate(x, y);
        c.rotate(-.2);
        c.rect(0, 0, 49, 7, '#483f34');
        c.rect(0, -2, 49, 6, '#ab916b');
        for(let j = 2; j < 49; j += 5)c.line([[j, -2], [j, 4]], '#796b55');
        c.restore();
    }
    for (const [x, y, s] of [
        [
            38,
            52,
            1.1
        ],
        [
            66,
            40,
            .9
        ],
        [
            85,
            26,
            1
        ],
        [
            108,
            35,
            .85
        ],
        [
            16,
            400,
            .95
        ],
        [
            33,
            420,
            1.15
        ],
        [
            750,
            24,
            .7
        ],
        [
            784,
            31,
            .8
        ],
        [
            729,
            384,
            .95
        ],
        [
            754,
            375,
            .8
        ]
    ])house(c, x, y, s);
    lightTower(c, ...moonTower);
    c.save();
    c.translate(657, 316);
    // Subdivision interpolates alpha radially from the lantern to the wedge perimeter.
    const edgeA = [-267, -48], edgeB = [-228, -149];
    function ray(a, t) {
        return [
            (edgeA[0] + a * (edgeB[0] - edgeA[0])) * t,
            (edgeA[1] + a * (edgeB[1] - edgeA[1])) * t
        ];
    }
    function beamTriangle(points) {
        c.triangleColors(points, points.map((p)=>{
            const fraction = Math.max(0, Math.min(1, (Math.hypot(...p) - 4) / 271));
            return '#ffda8d' + Math.round(112 * (1 - fraction)).toString(16).padStart(2, '0');
        }));
    }
    for(let i = 0; i < 8; i++)for(let j = 0; j < 10; j++){
        const a = ray(i / 8, j / 10), b = ray((i + 1) / 8, j / 10);
        const d = ray(i / 8, (j + 1) / 10), e = ray((i + 1) / 8, (j + 1) / 10);
        beamTriangle([
            a,
            e,
            d
        ]);
        if (j) beamTriangle([
            a,
            b,
            e
        ]);
    }
    c.restore();
    label('西湾邮埠', 40, 324, '#bbd1c4', 12);
    label('月牙灯塔', 626, 393, '#e2d6ae', 12);
    label('东港', 770, 109, '#cbd7c7', 12);
    c.save();
    c.translate(61, 170);
    c.line([[0, 24], [0, -22]], '#a0b5a6');
    c.line([[-16, 0], [16, 0]], '#a0b5a6');
    c.polygon([[0, -21], [-4, 0], [0, -4]], '#e1c98f');
    c.polygon([[0, -21], [4, 0], [0, -4]], '#659189');
    label('N', 57, 142, '#dacfaa', 11);
    c.restore();
}
function drawIslands(c, sea, index, track, label, tower) {
    const map = waters[index];
    map.islands.forEach((island, i)=>{
        coast(c, sea, shoreline(island, templateIndex(index+1) * 7 + i));
        const [x, y, rx, ry] = island;
        if (i === 1) lightTower(c, ...tower);
        else if (rx > 60) {
            house(c, x - 15, y, .85);
            house(c, x + 8, y + 6, .65);
        } else {
            c.line([[x - rx * .4, y + ry * .2], [x, y - ry * .3], [x + rx * .35, y]], '#8f9b7c', 2);
        }
    });
    for (const end of [0, 1]){
        const [x, y] = track.position(end), inside = track.position(end === 0 ? .025 : .975);
        const angle = Math.atan2(y - inside[1], x - inside[0]);
        const dx = Math.cos(angle), dy = Math.sin(angle);
        const landX = x + 48 * dx, landY = y + 48 * dy;
        coast(c, sea, shoreline([
            landX,
            landY,
            28,
            22
        ], index + end));
        house(c, landX - 8, landY, .72);
        c.save();
        c.translate(x, y);
        c.rotate(angle);
        c.rect(3, -4, 31, 8, '#b39970');
        for(let j = 4; j < 34; j += 5)c.line([[j, -4], [j, 4]], '#796b55');
        c.restore();
        label(map.ports[end], Math.max(8, Math.min(W - 70, x - 18)), y + 24, '#eadcb7');
    }
}
function seaBackground(index) {
    const c = new Mesh();
    const sea = waters[index].sea;
    // Split the gradient at the line of its middle color stop.
    const topX = (W * W + H * H) / (2 * W), bottomX = W - topX;
    const interpolate = (a, b, t)=>{
        const channel = (i)=>Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, '0');
        return '#' + channel(1) + channel(3) + channel(5);
    };
    const seaColor = ([x, y])=>{
        const t = (W * x + H * y) / (W * W + H * H);
        return t <= .5 ? interpolate(sea[0], sea[1], 2 * t) : interpolate(sea[1], sea[2], 2 * t - 1);
    };
    for (const quad of [
        [[0, 0], [topX, 0], [bottomX, H], [0, H]],
        [[topX, 0], [W, 0], [W, H], [bottomX, H]]
    ]){
        for (const tri of [
            [
                quad[0],
                quad[1],
                quad[2]
            ],
            [
                quad[0],
                quad[2],
                quad[3]
            ]
        ])c.triangleColors(tri, tri.map(seaColor));
    }
    return c;
}
function baseChart(index, track, label, tower, sea) {
    const c = new Mesh();
    for(let x = 0; x < W; x += 40)c.line([[x, 0], [x, H]], '#8cbdba13');
    for(let y = 0; y < H; y += 40)c.line([[0, y], [W, y]], '#8cbdba13');
    let seed = 19;
    const draw = ()=>(seed = seed * 1664525 + 1013904223 >>> 0) / 4294967296;
    for(let i = 0; i < 540; i++){
        const x = draw() * W, y = draw() * H, l = 2 + draw() * 8;
        c.line([[x, y], [x + l * .4, y - 1], [x + l, y]], '#89b9b52b', .8);
    }
    if (index === 0) {
        c.save();
        sea.save();
        c.scale(chartScale, chartScale);
        sea.scale(chartScale, chartScale);
        moonBay(c, sea, (text, x, y, ...style) => label(text, x * chartScale, y * chartScale, ...style));
        c.restore();
        sea.restore();
    }
    else drawIslands(c, sea, index, track, label, tower);
    (waters[index].islets ?? []).forEach((islet,i)=>{
        const rim=shoreline(islet,(index+1)*13+i);
        coast(c,sea,rim);
        const [x,y,rx,ry]=islet;
        c.line([[x-rx*.48,y+ry*.14],[x-rx*.12,y-ry*.3],[x+rx*.31,y-ry*.08]],'#a4ab83',3);
    });
    // A continuous tint marks the water the rudder can reach between the outer guides.
    let port=track.lanePosition(0,-1), starboard=track.lanePosition(0,1);
    for (let i=1;i<=240;i++) {
        const left=track.lanePosition(i/240,-1), right=track.lanePosition(i/240,1);
        c.triangleColors([port,starboard,right],Array(3).fill('#77c9ac28'));
        c.triangleColors([port,right,left],Array(3).fill('#77c9ac28'));
        port=left; starboard=right;
    }
    for (const fork of forks(index+1)) {
        const north=[], south=[];
        for (let n=0;n<=64;n++) {
            const f=fork.start+(fork.end-fork.start)*n/64;
            const a=track.lanePosition(f,fork.cut,0,-1), b=track.lanePosition(f,fork.cut,0,1);
            north.push(a); south.push(b);
            if (n) {
                const last=n-1;
                c.triangleColors([north[last],south[last],b],['#627756','#737d5b','#768363']);
                c.triangleColors([north[last],b,a],['#627756','#768363','#5c7056']);
            }
        }
        c.line(north,'#d3bc85',4); c.line(south,'#a5aa79',4);
        c.line(north,'#819576',1.5); c.line(south,'#809472',1.5);
        for(let n=4;n<61;n+=2){
            const a=north[n], b=south[n], span=b[1]-a[1];
            if(span<22)continue;
            for(const t of [.24,.51,.76]) {
                const y=a[1]+span*t, w=Math.min(16,span*.12);
                c.line([[a[0]-w,y+4],[a[0],y-3],[a[0]+w,y]],'#91a17a',2);
            }
        }
    }
    for (const path of channelLines(index+1)) c.line(path,'#b6d4ce94',1.2,[4,8]);
    // 窄口两侧的浅滩与海图可通行宽度使用同一个断面。
    for (let i=3;i<237;i+=2) {
        const f=i/240, width=channel(index+1,f).width;
        if (width>.48) continue;
        for (const side of [-1,1]) {
            const [x,y]=track.lanePosition(f,side*(1.3+.15*Math.sin(i)),.32);
            c.circle(x,y,3+2*Math.cos(i*.43),'#9caa8559',true);
        }
    }
    for (const f of [
        .07,
        .42,
        .78
    ]){
        const [x, y] = track.position(f), ahead = track.position(f + .004);
        c.save();
        c.translate(x, y);
        c.rotate(Math.atan2(ahead[1] - y, ahead[0] - x));
        c.line([[-4, -3], [1, 0], [-4, 3]], '#d4e4c7', 1.6);
        c.restore();
    }
    return c;
}
function companion(c, kind, x, y, angle, t) {
    c.save();
    c.translate(x, y);
    c.rotate(angle);
    const sway = 3 * Math.sin(t / 75);
    const color = kind === 'breaker' ? '#a1e2d5' : '#f4c76e';
    c.polygon([[-11, 0], [-21, -6 + sway], [-18, sway], [-21, 7 + sway]], color);
    c.polygon([[13, 0], [6, -4], [0, -4], [-5, -11], [-6, -4], [-14, 0], [-5, 3], [4, 4]], color);
    if (kind === 'breaker') {
        c.rect(8, -8, 5, 16, color);
    } else c.polygon([[6, -2], [22, -1], [7, 2]], color);
    c.circle(8, -1, 1, '#153d46', true);
    c.restore();
}
function islandEnemy(c,site,s,player) {
    const contact=s.contact, [x,y]=site.home;
    if (site.kind==='fort') {
        c.rect(x-9,y-6,18,13,'#283e44');
        for (const offset of [-8,-1,6]) c.rect(x+offset,y-10,4,6,'#d7b494');
        const aim=contact?.target ?? player, angle=Math.atan2(aim[1]-y,aim[0]-x);
        c.line([[x,y],[x+14*Math.cos(angle),y+14*Math.sin(angle)]],'#df9e77',4);
        if (contact) {
            const [tx,ty]=contact.target;
            if (contact.phase==='warning') {
                const left=Math.max(0,1-(s.motionTime-contact.since)/fuse);
                c.circle(tx,ty,23,'#f78e6955',true);
                c.circle(tx,ty,23,'#ffd3a9',false,1.5,[4,3]);
                c.circle(tx,ty,4+19*left,'#ffe6ba');
            } else if (contact.phase==='impact') {
                c.circle(tx,ty,7+(s.motionTime-contact.since)*.05,'#f2ddba',false,3);
            }
        }
        return;
    }
    const tier=shipTier(s.level);
    if (s.pirateHits>=tier) return;
    const point=contact?.position ?? site.home;
    if (Math.hypot(player[0]-point[0],player[1]-point[1])>sightRadius && contact) return;
    c.rect(point[0]-9,point[1]-17,18,3,'#332f33');
    c.rect(point[0]-9,point[1]-17,18*(tier-s.pirateHits)/tier,3,'#ffab80');
    if (s.snaredUntil>s.motionTime) c.circle(...point,17,'#a5e4d2',false,2,[3,2]);
    const target=contact?.phase==='chase'?player:site.home;
    c.save(); c.translate(...point);
    c.rotate(contact ? Math.atan2(target[1]-point[1],target[0]-point[0]) : .2);
    c.polygon([[13,0],[4,-5],[-10,-5],[-13,0],[-9,5],[4,5]],'#c19468');
    c.polygon([[10,0],[2,-3],[-8,-3],[-10,0],[-7,3],[2,3]],'#443c3a');
    c.polygon([[4,-9],[5,5],[-8,3]],'#242d31');
    c.line([[4,-10],[4,5]],'#f1d8a0',1.3);
    c.polygon([[4,-10],[-4,-11],[-1,-7],[4,-7]],'#d96855');
    c.restore();
}
function ship(c, x, y, angle) {
    c.save();
    c.translate(x, y);
    c.rotate(angle);
    c.polygon([[2, 3], [-10, 11], [-27, 9], [-27, -3], [-9, -5]], '#092d34aa');
    c.polygon([[0, 0], [-9, 7], [-23, 7], [-27, 3], [-27, -5], [-22, -8], [-9, -7]], '#f5ddac');
    c.polygon([[-2, 0], [-10, 5], [-22, 5], [-24, 2], [-24, -4], [-20, -6], [-10, -5]], '#c47748');
    c.rect(-21, -4, 10, 8, '#f0c98a');
    c.rect(-15, -3, 3, 6, '#405863');
    c.rect(-22, -3, 4, 6, '#854a37');
    c.circle(-2, 0, 1.5, '#fff1be', true);
    c.restore();
}
// 港务所窗外的码头。屋脊、灯塔和邮船沿用航海图的绘制比例。
function portScene(index) {
    const c = new Mesh();
    const sea = waters[index].sea;
    const dusk = index % 3 === 1;
    c.rect(0, 0, 840, 460, dusk ? '#e4c59a' : '#d1ded0');
    c.circle(615-index*12, 94, 35, '#f8e5ae', true);
    const ridge = Array.from({length: 29}, (_, i) =>
        [i*30, 148 + 20*Math.sin(i*.5+index) + 13*Math.cos(i*.9-index)]);
    c.polygon([...ridge,[840,245],[0,245]], '#819b89');
    c.rect(0, 207, 840, 253, sea[1]);
    for (let i=0; i<94; i++) {
        const x = (i*197+index*29)%840, y = 216+(i*53)%240;
        c.line([[x,y],[x+6+(i%17),y]], '#bbd3bc64', 1.4);
    }
    c.polygon([[0,173],[244,181],[373,214],[491,230],[510,246],[339,242],[152,216],[0,225]], '#525e4d');
    for (let i=0;i<9;i++) house(c,i*47-12,188+i*4,1.55+(i+index)%3*.2);
    c.save(); c.translate(441,234); c.scale(1.45,1.45); lightTower(c,0,0); c.restore();
    c.polygon([[0,329],[238,293],[343,296],[342,308],[0,370]], '#8c7054');
    for (let x=24;x<315;x+=48) {
        const y=345-x*.149;
        c.rect(x,y-9,6,21,'#544d41');
        c.circle(x+3,y-9,3,'#d0b689',true);
    }
    c.save(); c.translate(279,329); c.scale(2.2,2.2); ship(c,0,0,-.15); c.restore();
    return c;
}
export function chart(canvas) {
    const gpu = createGPU(canvas);
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const labels = document.createElement('div');
    labels.className = 'harbor-chart-labels';
    labels.setAttribute('aria-hidden', 'true');
    canvas.after(labels);
    function makeLabel(text, x, y, color, size = 12) {
        const node = document.createElement('span');
        node.textContent = text;
        node.dataset.x = x;
        node.dataset.y = y;
        node.style.color = color;
        node.dataset.size = size;
        return node;
    }
    const locator = document.getElementById('locator');
    const marker = name => locator.querySelector('[data-marker="' + name + '"]');
    const towerMarker = marker('tower'), gateMarker = marker('gate'), shipMarker = marker('ship');
    function placeMarker(node, [x, y], approximate) {
        const u = Math.max(0, Math.min(1, x / W)), v = Math.max(0, Math.min(1, y / H));
        const col = Math.min(7, Math.floor(u * 8)), row = Math.min(3, Math.floor(v * 4));
        node.style.left = (approximate ? (col + .5) / 8 : u) * 100 + '%';
        node.style.top = (approximate ? (row + .5) / 4 : v) * 100 + '%';
        return (row + 1) + '行' + (col + 1) + '列';
    }
    const charts = new Map();
    let atlas, plottedChart, solidRoutes;
    const towns = new Map();
    const wake = [];
    const c = new Mesh();
    let seaView;
    function draw(s) {
        const rescue = s.mode === 'rescue';
        const index = rescue ? mapId(s) - 1 : 0;
        const key = rescue ? index : 'practice';
        const previousView = atlas?.key === key ? seaView : undefined;
        seaView = undefined;
        const docked = rescue && s.phase === 'arrived';
        labels.hidden = docked;
        locator.hidden = docked;
        if (docked) {
            if (!towns.has(s.level)) towns.set(s.level,gpu.upload(portScene(s.level-1)));
            gpu.render(towns.get(s.level),null,{x:0,y:0,width:840,height:460});
            return;
        }
        if (atlas?.key !== key) {
            if (!charts.has(key)) {
                if (charts.size>=3) {
                    const oldest=charts.keys().next().value;
                    const {sea,base,overview} = charts.get(oldest);
                    gpu.release(sea); gpu.release(base); gpu.release(overview); charts.delete(oldest);
                }
                const track = tracks[index];
                const ports = [];
                const island = waters[index].islands[1];
                const tower = index === 0 ? moonTower.map(v => v * chartScale) : [island[0], island[1] + 10];
                const sea=seaBackground(index);
                const geometry = baseChart(index, track, (...args) => ports.push(makeLabel(...args)), tower, sea);
                const gateLabels = waters[index].gates.map((_, i) => makeLabel('0' + (i + 1), 0, 0, '#99bdaf', 11));
                const overview=new Mesh();
                for(const path of channelLines(index+1))overview.line(path,'#b5d9ccaa',11,[43,60]);
                const posts=rescue ? outposts(index+1) : [];
                const flags=posts.map(post=>{
                    const flag=makeLabel(post.side==='ally'?'友':'敌',...post.point,'#fff',12);
                    flag.className='island-flag '+post.side;
                    const island=post.side==='ally' && friendlyIsland(index+1,post.shore);
                    flag.title=island ? island.name+' · '+island.services.map(id=>islandServices[id]).join('、')+' · 停稳后按 E 上岛' : '敌占岛 · 登岸即迷航';
                    return flag;
                });
                charts.set(key, {key, track,tower,posts,flags,overview:gpu.upload(overview), camera:courseCamera(track), sea:gpu.upload(sea), base:gpu.upload(geometry), ports, gateLabels});
            }
            atlas = charts.get(key);
            labels.replaceChildren(...atlas.ports, ...atlas.gateLabels,...atlas.flags);
            wake.length = 0;
        }
        c.length = 0;
        if (s.chart !== plottedChart) {
            if (solidRoutes) gpu.release(solidRoutes);
            const lines = new Mesh();
            for (const path of visitedLines(mapId(s),s.chart)) lines.line(path,'#d4eed4',2);
            solidRoutes = gpu.upload(lines);
            plottedChart = s.chart;
        }
        const visible = visibility(s);
        const { lanePosition } = atlas.track;
        const { gates } = waters[index];
        const v = voyageRules(s), f = shipTime(s) / v.duration;
        if (s.mode === 'rescue') {
            const encounters = reaches[index].route;
            for(let i = s.nextEncounter; i < encounters.length; i++){
                if (s.cleared.includes(i)) continue;
                const event = encounters[i];
                for(const lane of encounterLanes(s,event)) if(visible(event.at,lane)) {
                    const [x,y]=lanePosition(event.at,lane);
                    rescueMarker(c,x,y,event.kind==='raft');
                }
            }
        }
        gates.forEach((gate, i)=>{
            const node = atlas.gateLabels[i];
            const selected=lightLane(s,i);
            for(const lane of lightLanes(s,i)) if(lane!==selected && visible(gate,lane)) {
                const q=lanePosition(gate,lane);
                c.circle(...q,10,'#8ccfb5',false,2);c.circle(...q,3,'#f6d98b',true);
            }
            node.hidden = !visible(gate,selected);
            if (node.hidden) return;
            const [x, y] = lanePosition(gate, lightLane(s, i)), active = i === s.marks.length, mark = s.marks[i];
            const color = mark === 'miss' ? '#ed9276' : mark ? '#f5cf76' : active ? '#99f2c9' : '#99bdaf';
            const r = active ? 13 : 8;
            c.circle(x, y, r, active ? '#85f9bc26' : '#183e42', true);
            c.circle(x, y, r, color);
            if (active) {
                c.circle(x, y, r + 5, '#8feacb80', false, 1.25, [3, 5]);
                c.circle(x, y, 5, '#efcd83');
            }
            if (mark === 'miss') {
                c.line([[x - 3, y - 3], [x + 3, y + 3]], color);
                c.line([[x + 3, y - 3], [x - 3, y + 3]], color);
            } else c.circle(x, y, mark ? 4 : 2, color, true);
            const key = color + ':' + r + ':' + selected;
            if (node.dataset.appearance !== key) {
                node.dataset.x = x - 7;
                node.dataset.y = y - (active ? r : 9) - 10;
                node.style.color = color;
                node.dataset.appearance = key;
            }
        });
        gates.forEach((_, i) => {
            if (s.marks[i] !== 'lit' && s.marks[i] !== 'perfect') {
                const entry = fogEntry(s, i);
                if (f <= entry + .035 && channel(mapId(s),entry).lanes.some(lane=>visible(entry,lane))) drawFog(c, atlas.track, entry, s.elapsed, visible);
            }
        });
        const motion = steering(s);
        const p = lanePosition(f, motion.position);
        const towerCell = placeMarker(towerMarker, atlas.tower, true);
        const shipCell = placeMarker(shipMarker, p, false);
        const next = s.marks.length;
        gateMarker.hidden = next >= gates.length;
        let gateDescription = '本区航标已通过';
        if (!gateMarker.hidden) {
            const target = lanePosition(gates[next], lightLane(s, next));
            const gateCell = placeMarker(gateMarker, target, true);
            gateDescription = '下一航标约在' + gateCell;
        }
        locator.setAttribute('aria-label', '海区定位图，从上往下、从左往右。船在' + shipCell + '，灯塔约在' + towerCell + '，' + gateDescription);
        const site=rescue ? enemySite(index+1) : null;
        if (site && (visible(site.at,site.lane) || s.contact)) islandEnemy(c,site,s,p);
        for(const [i,post] of atlas.posts.entries()) {
            const node=atlas.flags[i];
            node.hidden=allegiance(index+1,post.shore,s.level,s.pirateHits)==='neutral';
            const nearby=atlas.track.shoreAt(f,motion.position,sightRadius)===post.shore;
            const far=Math.hypot(post.point[0]-p[0],post.point[1]-p[1])>sightRadius;
            node.dataset.x=nearby && far && s.phase!=='idle' ? p[0]+18 : post.point[0];
            node.dataset.y=nearby && far && s.phase!=='idle' ? p[1]-16 : post.point[1];
        }
        if (s.net) {
            const [x,y]=s.net.point;
            c.circle(x,y,15,'#93e0cdbb',false,1.5,[3,3]);
            for(const shift of [-5,0,5]) {
                c.line([[x-7,y+shift],[x+7,y+shift]],'#b5e9d299',1);
                c.line([[x+shift,y-7],[x+shift,y+7]],'#b5e9d299',1);
            }
            c.circle(x,y,3,'#fac272',true);
        }
        for(const shot of s.shots) if(s.motionTime>=shot.at) {
            const [x,y]=shotPoint(shot,s.motionTime),[dx,dy]=shot.direction;
            c.line([[x-10*dx,y-10*dy],[x,y]],'#b9e9dbbb',2);
            c.save();c.translate(x,y);c.rotate(Math.atan2(dy,dx));
            c.polygon([[5,0],[-3,-3],[-7,-2],[-5,0],[-7,2],[-3,3]],'#e5f8c8');
            c.restore();
        }
        if(s.phase==='sailing' && s.loadout.includes('flyingfish')) {
            const {direction:[dx,dy]}=bow(s);
            c.line([[p[0]+15*dx,p[1]+15*dy],[p[0]+64*dx,p[1]+64*dy]],'#cfedb777',1,[3,5]);
        }
        const angle = Math.atan2(s.courseDirection[1], s.courseDirection[0]);
        if (!s.elapsed || wake.length && s.elapsed < wake[wake.length - 1].time) wake.length = 0;
        while(wake.length && s.elapsed - wake[0].time > 1200)wake.shift();
        const stern = (side)=>[
                p[0] - 24 * Math.cos(angle) - side * 4 * Math.sin(angle),
                p[1] - 24 * Math.sin(angle) + side * 4 * Math.cos(angle)
            ];
        if (s.phase === 'sailing' && (!wake.length || s.elapsed - wake[wake.length - 1].time >= 45)) {
            wake.push({
                time: s.elapsed,
                left: stern(-1),
                right: stern(1)
            });
        }
        for(let i = 1; i < wake.length; i++){
            const before = wake[i - 1], after = wake[i];
            c.save();
            c.opacity = .55 * (1 - (s.elapsed - before.time) / 1200);
            c.line([before.left, after.left], '#cee6d1', 1.4);
            c.line([before.right, after.right], '#cee6d1', 1.4);
            c.restore();
        }
        if (s.elapsed - s.flashAt < 430) {
            const t = (s.elapsed - s.flashAt) / 430;
            c.save();
            c.opacity = 1 - t;
            c.circle(p[0], p[1], 6 + 35 * t, '#ffdb81');
            c.restore();
        }
        if (s.cast?.skill === 'breaker' && s.elapsed - s.cast.at < 720) {
            const age = s.elapsed - s.cast.at, t = age / 720;
            const reef = reaches[index].route[s.cast.target];
            const target = lanePosition(reef.at, reef.lane);
            companion(c, 'breaker', p[0] + (target[0] - p[0]) * t, p[1] + (target[1] - p[1]) * t, Math.atan2(target[1] - p[1], target[0] - p[0]), age);
        }
        if (s.elapsed < s.boostUntil) {
            companion(c, 'sailfish', p[0] + 30 * Math.cos(angle), p[1] + 30 * Math.sin(angle), angle, s.elapsed);
        }
        if (s.phase === 'sailing' || s.phase === 'paused' || s.phase==='moored') {
            c.circle(p[0],p[1],sightRadius,'#e1efd62c',false,1,[5,8]);
        }
        ship(c, ...p, angle);
        const following = s.phase === 'sailing' || s.phase === 'paused' || s.phase==='moored';
        const aspect=canvas.clientWidth/Math.max(1,canvas.clientHeight);
        const view=following && aspect>0
            ? atlas.camera(cameraTime(s)/v.duration,aspect,p,previousView)
            : {x:0,y:0,width:W,height:H};
        if (following && aspect>0) seaView=view;
        for (const node of labels.children) {
            if (node.hidden) continue;
            node.style.left=100*(Number(node.dataset.x)-view.x)/view.width+'%';
            node.style.top=100*(Number(node.dataset.y)-view.y)/view.height+'%';
            node.style.fontSize=Math.max(10,Math.min(18,Number(node.dataset.size)*canvas.clientWidth/view.width))+'px';
        }
        gpu.render(atlas.base,c,view,{
            sea: atlas.sea,
            wind: following ? wind(s) : null,
            seconds: reducedMotion.matches ? 0 : (s.motionTime+s.berthTime)/1000,
            routeOverlay: solidRoutes,
            overview: following ? null : atlas.overview
        });
    }
    draw.dispose = ()=>{
        for (const entry of charts.values()) gpu.release(entry.base);
        charts.clear();
        atlas = undefined;
        wake.length = 0;
        labels.remove();
        gpu.dispose();
    };
    return draw;
}
