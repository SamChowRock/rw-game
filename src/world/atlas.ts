import { addInlets } from './inlets.ts';
import {outerSeas,outerStraits,type ShoreSide as Side,type StraitEnd as End} from './outer-seas.ts';
import type {Exit,Kind,Place,Point,Region,Service,TideGate} from './types.ts';

export const village='西湾新手村',startPort='西湾邮埠',baseSpeed=30,sight=155;
export const actionRadius=45;
export const dockRadius=32;
export const routeRadius=180;
export const westBayLookout='西湾哨岛';
export const harborReef={region:'碎浪群礁',port:'浪齿埠',id:'浪齿埠封港礁',point:[1485,1390] as Point,range:90};
export const regions:Record<string,Region>={};
export const distance=(a:Point,b:Point)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
export const bearing=(a:Point,b:Point)=>Math.atan2(b[1]-a[1],b[0]-a[0]);

const landBounds=new WeakMap<Point[],Bounds>();
const normals:Record<Side,Point>={N:[0,-1],E:[1,0],S:[0,1],W:[-1,0]};
const hubs:Record<string,Point>={};
function sea(id:string,group:string,overview:Point,width=2400,height=2000,hub:Point=[1200,1000]){
  regions[id]={id,group,overview,width,height,places:[],exits:[],routes:[],fog:[],land:[]};
  hubs[id]=hub;
}
sea(village,'西湾',[-3,0],3000,1000,[1503,500]);
sea('潮门湾','内湾诸港',[-2,0],2400,2900,[1000,1000]);
sea('北汊水道','内湾诸港',[-2,-1]);
sea('浮标群岛','内湾诸港',[-1,1]);
sea('暮色浅滩','内湾诸港',[-1,0]);
sea('松门峡','北岸峡湾',[-2,-2]);
sea('冰镜湾','北岸峡湾',[-2,-3]);
sea('鸣钟群岛','北岸峡湾',[-1,-2]);
sea('白夜海','北岸峡湾',[-1,-3]);
sea('长礁海','东部外海',[0,0]);
sea('鲸脊海沟','东部外海',[1,-2],9250,2200,[900,1100]);
sea('断桅群礁','东部外海',[1,1],9820,2200,[900,1100]);
sea('远星洋','东部外海',[2,0],4600,4600,[2300,2300]);
sea('红树水巷','南部群岛',[-1,2]);
sea('珍珠浅湾','南部群岛',[-1,3]);
sea('风剪海峡','南部群岛',[0,2]);
sea('月牙环礁','南部群岛',[1,3],2500,10380,[1250,9480]);

function route(id:string,...points:Point[]){regions[id].routes.push(points);}
function place(region:string,kind:Kind,id:string,point:Point,extra:Partial<Place>={}){
  const site:Place={id,name:id,kind,point,...extra};
  regions[region].places.push(site);
  return site;
}
export function waterLamp(r:Region,point:Point):Place|undefined{
  let nearest:Place|undefined,gap=Infinity;
  for(const site of r.places)if(site.kind==='beacon'){
    const d=distance(site.point,point);
    if(d<gap){nearest=site;gap=d;}
  }
  return nearest;
}
// The surveyed position is just inside the inner edge. The shoal extends out
// along a submerged shelf, leaving open water down the middle of the fairway.
function addReef(r:Region,id:string,point:Point,axis:Point,side:number){
  const lamp=waterLamp(r,point)!;
  const shape:Point[]=[[-76,8],[-52,-6],[-17,-10],[24,-6],[61,2],[80,19],[52,39],[9,49],[-38,43],[-68,29]];
  const polygon=shape.map(([u,v]):Point=>[point[0]+u*axis[0]-v*side*axis[1],point[1]+u*axis[1]+v*side*axis[0]]);
  place(r.id,'reef',id,point,{name:'暗礁水域',reef:{lamp:lamp.id,polygon}});
}
// At full scale the quay lies six units seaward of the beach.
function dock(region:string,kind:Kind,id:string,point:Point,facing:Point,extra:Partial<Place>={},scale=1){
  place(region,kind,id,point,extra);
  const shape:Point[]=[[6,-16],[6,14],[17,36],[43,51],[77,40],[111,10],[100,-24],[74,-42],[38,-37]];
  const [x,y]=point,[dx,dy]=facing;
  regions[region].land.push({id,polygon:shape.map(([u,v]):Point=>[x+scale*(u*dx-v*dy),y+scale*(u*dy+v*dx)])});
}
function boundary(r:Region,side:Side,lane:number):Point{
  if(side==='E'||side==='W') return [side==='E'?r.width:0,lane];
  return [lane,side==='S'?r.height:0];
}
function exit(region:string,to:string,id:string,side:Side,lane:number,via:Point[]){
  const r=regions[region],normal=normals[side],point=boundary(r,side,lane);
  const e:Exit={id,to,point,normal,halfWidth:55};
  r.exits.push(e);
  place(region,'exit','航口/'+id,point,{name:'航口'});
  route(region,hubs[region],...via,point);
  if(id==='引航水道')return;
  const [x,y]=point,[dx,dy]=normal;
  const local=(inside:number,across:number):Point=>[x-inside*dx-across*dy,y-inside*dy+across*dx];
  r.fog.push({id,polygon:[local(-2,-88),local(-2,88),local(42,88),local(42,-88)]});
}
function link(id:string,a:End,b:End){
  exit(a[0],b[0],id,a[1],a[2],a.slice(3) as Point[]);
  exit(b[0],a[0],id,b[1],b[2],b.slice(3) as Point[]);
}
link('引航水道',[village,'E',500],['潮门湾','W',1000]);
link('北风灯',['潮门湾','N',1000],['北汊水道','S',620]);
link('双帆灯',['潮门湾','E',1650,[1550,1650]],['浮标群岛','W',790]);
link('鹭影灯',['北汊水道','E',850],['暮色浅滩','W',820]);
link('晚潮灯',['浮标群岛','N',1500],['暮色浅滩','S',1420]);
link('冰纹灯',['松门峡','N',1050],['冰镜湾','S',870]);
link('白夜灯',['冰镜湾','E',680],['白夜海','W',950]);
link('钟声灯',['白夜海','S',760],['鸣钟群岛','N',1500]);
link('石拱灯',['鸣钟群岛','W',860],['松门峡','E',920]);
link('鲸骨灯',['长礁海','N',1770],['鲸脊海沟','S',780]);
link('望星灯',['鲸脊海沟','E',1100],['远星洋','N',2300]);
link('归帆灯',['断桅群礁','E',1100],['远星洋','W',2300]);
link('断桅灯',['断桅群礁','W',910],['长礁海','E',1100]);
link('珠母灯',['红树水巷','S',900],['珍珠浅湾','N',1190]);
link('月牙灯',['珍珠浅湾','E',1250],['月牙环礁','W',9530]);
link('剪风灯',['月牙环礁','S',1670],['风剪海峡','E',1280]);
link('沙燕灯',['风剪海峡','W',840],['红树水巷','E',720]);
link('礁门灯',['浮标群岛','E',1130],['长礁海','S',650]);
link('落霞灯',['暮色浅滩','E',1450],['长礁海','W',640]);
link('松针灯',['北汊水道','N',730],['松门峡','S',1410]);
link('雾钟灯',['暮色浅滩','N',1150],['鸣钟群岛','S',1250]);
link('鲸背灯',['白夜海','E',1160],['鲸脊海沟','W',950]);
link('红树灯',['浮标群岛','S',720],['红树水巷','N',1470]);
link('月轮灯',['月牙环礁','N',1250],['远星洋','S',2300]);
link('鹰嘴灯',['风剪海峡','N',1710],['断桅群礁','S',920]);

type Quay=[name:string,x:number,y:number,landmark:string,facing?:Side];
const ports:Record<string,Quay[]>={
  [village]:[
    [startPort,150,500,'松树下的木栈桥通向坡上的邮栈','N'],
    ['引航港',2850,500,'黑白相间的引航塔守着石阶码头','N'],
  ],
  潮门湾:[
    ['潮门港',440,1000,'三道木闸横跨入海的潮渠','N'],
    ['风口渡',950,450,'山岗上的四翼风车正对缆渡','W'],
    ['南帆港',1810,1740,'一排朱红硬帆沿石岸展开','S'],
  ],
  北汊水道:[
    ['北汊口',735,1660,'尖石堤把河口分成两汊','W'],
    ['回湾渡',1850,790,'缆渡藏在环抱草岬的回水弯里'],
  ],
  浮标群岛:[
    ['浮标站',520,810,'条纹浮标在吊架下排满滑道'],
    ['群岛渡',1620,820,'高木桥把三座岩屿连在一起'],
  ],
  暮色浅滩:[
    ['暮湾渡',570,820,'一串灯笼沿芦苇间的石阶亮到水边'],
    ['落霞港',1830,1320,'层层赭红岩台伸向落日','S'],
  ],
  松门峡:[
    ['松门港',1250,1530,'两株老松在进港石阶上方合成拱门','W'],
    ['杉影渡',1930,850,'原木筏贴着映满杉影的水岸'],
  ],
  冰镜湾:[
    ['镜湾港',930,1450,'整面蓝冰崖倒映在平静的湾水里','W'],
    ['白石埠',1780,720,'白色采石阶地直落装船吊架'],
  ],
  鸣钟群岛:[
    ['钟楼港',1410,630,'一口大钟悬在临水的方石钟楼里','E'],
    ['铜铃渡',470,840,'一排铜铃挂在渡船经过的横梁上'],
    ['背风埠',1130,1560,'木屋和短栈道躲在外挑的岩檐下','W'],
  ],
  白夜海:[
    ['极光港',620,850,'绿色极光倒映在北岸泊地'],
    ['雪水渡',1750,1180,'融雪瀑布从小桥旁落入渡口','S'],
  ],
  长礁海:[
    ['礁南站',800,1590,'朱漆小站坐在迎浪的黑色柱礁上','W'],
    ['北灯埠',1410,420,'长防波堤上一高一低两座灯塔相望','W'],
  ],
  鲸脊海沟:[
    ['鲸背港',620,780,'圆脊巨岩像鲸背一样拱出港湾'],
    ['深水渡',1700,1100,'高桩码头的测深绞盘垂向蓝色海沟'],
  ],
  断桅群礁:[
    ['旧桅港',650,1050,'断了桅的旧船壳成了靠船的码头'],
    ['避礁埠',1700,1100,'一列红色标桩沿弯曲石堤绕过暗礁'],
  ],
  远星洋:[
    ['观星港',2300,1120,'铜浑仪的圆环立在观星台前','E'],
    ['东望埠',1090,2300,'悬空望台从晨光中的东崖探出','N'],
    ['长帆渡',2300,3530,'尖长的白帆在远航渡船上并起','W'],
  ],
  红树水巷:[
    ['红树渡',1280,530,'红褐色支柱根拱在木渡口的水面上'],
    ['鹭汀港',1690,1130,'成群白鹭歇在伸入浅海的细沙汀上','S'],
  ],
  珍珠浅湾:[
    ['采珠港',1140,570,'珠蚌吊篮沿水上的竹排排开','W'],
    ['蚌沙渡',1760,1180,'浅色蚌壳在渡船旁堆成沙丘','S'],
  ],
  风剪海峡:[
    ['剪风港',750,850,'两片刀锋般的斜岩夹住入港水道'],
    ['鹰嘴渡',1500,660,'鹰喙形的石岬向渡口上方探出','E'],
  ],
  月牙环礁:[
    ['月牙港',850,9480,'金色月牙沙洲环抱碧绿内湾'],
    ['弦月渡',1600,9910,'高拱石桥和水中倒影合成一轮圆月','E'],
    ['外环埠',1250,8680,'孤栈桥立在外洋与泻湖交界的白浪边','E'],
  ],
};
for(const [id,quays] of Object.entries(ports)){
  for(const [name,x,y,landmark,side='N'] of quays){
    dock(id,'port',name,[x,y],normals[side],{landmark});
    route(id,hubs[id],[x,y]);
  }
}
export const westBayLamp=place(village,'beacon','湾口灯',[1503,482]);
regions[village].fog.push({id:'湾口灯',polygon:[[1496,0],[1510,0],[1510,1000],[1496,1000]]});
function island(id:string,name:string,p:Point,services:Service[],address:Place['address'],landmark:string){
  dock(id,'island',name,p,normals.S,{landmark,services:['outfit',...services],address,signal:services.includes('signal')?'短长短':undefined});
  route(id,hubs[id],p);
}
island('潮门湾','青帆集',[440,2600],['trade'],'market','青绿帆篷遮住水上市集');
route('潮门湾',[440,1000],[440,2600]);
island('北汊水道','杉木坞',[1540,1540],['repair'],'yard','一副未合板的杉木船肋立在船台上');
island('浮标群岛','白鹭灯屿',[810,1390],['signal'],'tower','白鹭掠过白塔顶上的信号臂');
island('暮色浅滩','双桅埠',[640,1420],['trade','repair'],'market','两根高桅用横桁架成船台的门');
island('鸣钟群岛','铜钉岛',[1760,1360],['repair'],'yard','船边的铁匠铺升起一座铜烟囱');
island('断桅群礁','缆绳岛',[720,1470],['repair'],'yard','搓绳轮和成卷粗缆排在临海长棚下');
island('月牙环礁','弦沙岛',[680,9870],['repair'],'yard','靛蓝修帆棚旁的木轨把小船拖上沙嘴');

for(const [id,kind,name,x,y,tier] of [
  ['北汊水道','pirate','北汊黑帆泊地',1040,1350,1],['浮标群岛','pirate','浮标黑帆泊地',700,925,2],
  ['长礁海','pirate','长礁黑帆泊地',1015,1460,3],['松门峡','fort','松门岸炮',1100,630,1],
  ['风剪海峡','fort','风剪岸炮',1680,1140,2],
] as const)dock(id,kind,name,[x,y],normals.S,{tier});

function populateApproaches(r:Region){
  const id=r.id;
  const [x,y]=hubs[id];
  dock(id,'shore',id+'石滩',[x+440,Math.max(75,y-480)],normals.E);
  for(const e of r.exits)if(e.id!=='引航水道')addLampBay(r,e);
  // Each approach carries a few opportunities to rescue and steer around shoals.
  let n=0;
  for(const e of r.exits){
    const segment=r.routes.find(line=>line.at(-1)===e.point)!;
    const a=segment.at(-2)!,b=e.point,len=distance(a,b);
    for(let along=180;along<len-100;along+=680){
      const f=along/len,offset=((n%3)-1)*20;
      const p:Point=[b[0]+(a[0]-b[0])*f-offset*(a[1]-b[1])/len,b[1]+(a[1]-b[1])*f+offset*(a[0]-b[0])/len];
      const kind=n%4===3?'reef':'raft'; n++;
      if(kind==='reef' && along<330)continue;
      if(landAt(r,p)||r.places.some(s=>distance(s.point,p)<90))continue;
      const siteId=id+'/'+kind+'/'+n;
      if(kind==='reef')addReef(r,siteId,p,[(a[0]-b[0])/len,(a[1]-b[1])/len],offset<0?-1:1);
      else place(id,kind,siteId,p,{name:'遇险者'});
    }
  }
}
Object.values(regions).forEach(populateApproaches);
for(const [i,x] of [290,640,1170].entries())place(village,'raft','西湾救生圈'+i,[x,500],{name:'遇险者'});

export function inPolygon([x,y]:Point,poly:Point[]){
  let inside=false;
  for(let i=0,j=poly.length-1;i<poly.length;j=i++){
    const [ax,ay]=poly[i],[bx,by]=poly[j];
    if((ay>y)!==(by>y)&&x<(bx-ax)*(y-ay)/(by-ay)+ax)inside=!inside;
  }
  return inside;
}

// Closed segments also meet when they touch a vertex or run along the same edge.
export function segmentsTouch(a:Point,b:Point,c:Point,d:Point) {
  const epsilon=1e-8;
  for(const axis of [0,1] as const){
    if(Math.max(a[axis],b[axis])+epsilon<Math.min(c[axis],d[axis])||
       Math.max(c[axis],d[axis])+epsilon<Math.min(a[axis],b[axis]))return false;
  }
  const side=(p:Point,q:Point,r:Point)=>{
    const cross=(q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0]);
    return Math.abs(cross)<=epsilon?0:Math.sign(cross);
  };
  return side(a,b,c)*side(a,b,d)<=0&&side(c,d,a)*side(c,d,b)<=0;
}
type Bounds=[number,number,number,number];

function bounds(poly:Point[]):Bounds{
  let box=landBounds.get(poly);
  if(!box){
    const x=poly.map(p=>p[0]),y=poly.map(p=>p[1]);
    box=[Math.min(...x),Math.min(...y),Math.max(...x),Math.max(...y)];
    landBounds.set(poly,box);
  }
  return box;
}
function boxContains(p:Point,box:Bounds,margin=0){
  return p[0]>=box[0]-margin && p[1]>=box[1]-margin && p[0]<=box[2]+margin && p[1]<=box[3]+margin;
}
export function segmentFraction(p:Point,a:Point,b:Point){
  const dx=b[0]-a[0],dy=b[1]-a[1];
  return Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/(dx*dx+dy*dy||1)));
}
function squaredGap(p:Point,a:Point,b:Point){
  const t=segmentFraction(p,a,b);
  return (p[0]-a[0]-t*(b[0]-a[0]))**2+(p[1]-a[1]-t*(b[1]-a[1]))**2;
}
function polygonDistance(poly:Point[],p:Point){
  if(inPolygon(p,poly))return 0;
  let best=Infinity;
  for(let i=0,j=poly.length-1;i<poly.length;j=i++)best=Math.min(best,squaredGap(p,poly[j],poly[i]));
  return Math.sqrt(best);
}
export function coastDistance(r:Region,p:Point,id:string){
  const coast=r.land.find(l=>l.id===id);
  return coast?polygonDistance(coast.polygon,p):Infinity;
}
// Range queries already have the bank. Skip remote islands before measuring
// individual edges, especially along the long ocean crossings.
export function nearbyCoastDistance(coast:Region['land'][number],p:Point,range:number){
  return boxContains(p,bounds(coast.polygon),range)?polygonDistance(coast.polygon,p):Infinity;
}
export function landAt(r:Region,p:Point){
  return r.land.find(l=>boxContains(p,bounds(l.polygon))&&inPolygon(p,l.polygon))?.id??null;
}
export function openWater(r:Region,from:Point,to:Point){
  if(Math.min(to[0],r.width-to[0],to[1],r.height-to[1])<4)return false;
  const steps=Math.max(1,Math.ceil(distance(from,to)/6));
  for(let i=1;i<=steps;i++){
    const t=i/steps;
    if(landAt(r,[from[0]+(to[0]-from[0])*t,from[1]+(to[1]-from[1])*t]))return false;
  }
  return true;
}
export function fogAt(r:Region,p:Point){return r.fog.find(f=>inPolygon(p,f.polygon))?.id??null;}
export function reefAt(r:Region,p:Point){
  return r.places.find(site=>site.reef&&boxContains(p,bounds(site.reef.polygon))&&inPolygon(p,site.reef.polygon));
}
export function withinLane(p:Point,lane:Point[],width:number){
  for(let i=1;i<lane.length;i++)if(squaredGap(p,lane[i-1],lane[i])<=width*width)return true;
  return false;
}
export function routeDistance(r:Region,p:Point,nearest?:Point){
  let best=Infinity;
  for(const line of r.routes)for(let i=1;i<line.length;i++){
    const a=line[i-1],b=line[i],gap=squaredGap(p,a,b);
    if(gap>=best)continue;
    best=gap;
    if(nearest){
      const t=segmentFraction(p,a,b);
      nearest[0]=a[0]+(b[0]-a[0])*t;nearest[1]=a[1]+(b[1]-a[1])*t;
    }
  }
  return Math.sqrt(best);
}
export function portLocation(id:string):{region:string;place:Place}{
  for(const r of Object.values(regions)){
    const p=r.places.find(p=>p.kind==='port'&&p.id===id);
    if(p)return {region:r.id,place:p};
  }
  throw new RangeError('未知港口 '+id);
}

// The same surveyed coastline governs the chart, helm collision and anchorage.
function naturalLand(r:Region,polygon:Point[]){
  r.land.push({id:r.id+'/岸/'+r.land.length,polygon});
}
const outlines:Record<string,Point[]>={
  西湾:[[-1,0],[-.87,-.42],[-.60,-.68],[-.36,-.57],[-.17,-.88],[.12,-1],[.46,-.54],[.70,-.62],[1,-.12],[.78,.47],[.46,.68],[.18,.59],[-.15,.93],[-.58,.65],[-.82,.33]],
  内湾诸港:[[-1,-.15],[-.76,-.72],[-.35,-.6],[-.1,-.94],[.27,-.87],[.74,-.66],[1,-.21],[.84,.21],[.5,.32],[.33,.87],[.03,1],[-.30,.78],[-.66,.82],[-.88,.51]],
  北岸峡湾:[[-1,-.47],[-.75,-.86],[-.52,-.68],[-.39,-.93],[-.12,-.84],[.07,-.47],[.32,-.74],[.78,-.49],[1,-.08],[.88,.28],[.56,.49],[.40,.31],[.14,.94],[-.14,.73],[-.59,.89],[-.77,.28]],
  东部外海:[[-1,.21],[-.78,-.20],[-.69,-.63],[-.44,-.49],[-.11,-.95],[.24,-.55],[.55,-.64],[.66,-.35],[1,-.25],[.70,.18],[.49,.22],[.29,.64],[-.12,.83],[-.56,.57],[-.76,.74]],
  南部群岛:[[-1,.51],[-.91,-.46],[-.59,-.86],[-.12,-1],[.36,-.79],[.77,-.42],[1,.29],[.74,.77],[.35,.87],[.57,.32],[.36,-.05],[.06,-.22],[-.31,-.12],[-.53,.38],[-.67,.95]],
};
type Project=(along:number,across:number)=>Point;
function projection(a:Point,b:Point):Project{
  const len=distance(a,b),dx=(b[0]-a[0])/len,dy=(b[1]-a[1])/len;
  return (u,v)=>[a[0]+u*dx-v*dy,a[1]+u*dy+v*dx];
}
// A buoyed spur turns away from the through channel, before its fog bank.
export function lampBranch(r:Region,id:string):Point[]|undefined{
  const lamp=r.places.find(p=>p.kind==='beacon'&&p.id===id);
  return lamp&&r.routes.find(line=>line.at(-1)===lamp.point);
}
function addLampBay(r:Region,e:Exit){
  const trunk=r.routes.find(line=>line.at(-1)===e.point)!;
  const inland=trunk.at(-2)!,local=projection(e.point,inland);
  const transverse=local(0,1);
  const towardLand=(transverse[0]-e.point[0])*e.normal[0]+(transverse[1]-e.point[1])*e.normal[1];
  const side=towardLand===0?(r.exits.indexOf(e)%2===0?1:-1):towardLand<0?1:-1;
  const path=[local(168,0),local(188,116*side),local(167,251*side)];
  route(r.id,...path);
  place(r.id,'beacon',e.id,path.at(-1)!);
  // A low hook of rock shelters the beacon. Its near tip is visible from the junction.
  const ledge:Point[]=[[76,93],[56,122],[43,176],[46,218],[63,272],[83,301],[104,312],[99,273],[91,243],[83,205],[76,162],[84,124]]
    .map(([u,v])=>local(u,v*side));
  if(clearShore(r,ledge,protectedWater(r)))naturalLand(r,ledge);
}
function protectedWater(r:Region){
  const samples=r.places.map(p=>({p:p.point,gap:p.kind==='exit'?110:48}));
  for(const line of r.routes)for(let i=1;i<line.length;i++){
    const a=line[i-1],b=line[i],steps=Math.max(1,Math.ceil(distance(a,b)/28));
    for(let j=0;j<=steps;j++)samples.push({p:[a[0]+(b[0]-a[0])*j/steps,a[1]+(b[1]-a[1])*j/steps],gap:48});
  }
  return samples;
}
function clearShore(r:Region,poly:Point[],water:ReturnType<typeof protectedWater>){
  const box=bounds(poly);
  if(box[0]<0||box[1]<0||box[2]>r.width||box[3]>r.height)return false;
  if(water.some(({p,gap})=>boxContains(p,box,gap)&&polygonDistance(poly,p)<gap))return false;
  return !r.land.some(l=>poly.some(p=>boxContains(p,bounds(l.polygon),20)&&polygonDistance(l.polygon,p)<20)||
    l.polygon.some(p=>boxContains(p,box,20)&&polygonDistance(poly,p)<20));
}
function sideChannel(r:Region,project:Project,start:number,length:number,side:number,width:number){
  const offset=width*side,water=protectedWater(r);
  const channel:Point[]=[[0,0],[.17,.68],[.39,1],[.66,1.09],[.84,.68],[1,0]]
    .map(([u,v])=>project(start+u*length,v*offset));
  for(let i=1;i<channel.length;i++){
    const a=channel[i-1],b=channel[i],steps=Math.ceil(distance(a,b)/20);
    for(let j=0;j<=steps;j++){
      const p:Point=[a[0]+(b[0]-a[0])*j/steps,a[1]+(b[1]-a[1])*j/steps];
      if(p[0]<40||p[1]<40||p[0]>r.width-40||p[1]>r.height-40||
        r.land.some(l=>boxContains(p,bounds(l.polygon),42)&&polygonDistance(l.polygon,p)<42))return false;
      water.push({p,gap:44});
    }
  }
  const island=outlines[r.group].map(([u,v])=>project(start+length*(.50+.245*u),offset*(.50+.23*v)));
  if(!clearShore(r,island,water))return false;
  route(r.id,...channel);
  naturalLand(r,island);
  return true;
}
function sculptRegion(r:Region,index:number){
  const exits=r.routes.slice(0,r.exits.length);
  if(r.id===village){
    const along=projection([0,500],[3000,500]);
    sideChannel(r,along,430,790,1,235);
    sideChannel(r,along,1670,890,-1,240);
  }else{
    for(const [i,line] of exits.entries()){
      const a=line.at(-2)!,b=line.at(-1)!,len=distance(a,b),along=projection(a,b);
      if(len>6000){
        // Exposed offshore banks split the long passage into a succession of lee channels.
        let flip=1;
        for(let start=1400;start<len-950;start+=1450){
          sideChannel(r,along,start,1060,flip,300);
          flip*=-1;
        }
      }else if(len>=750){
        const side=(i+index)%2===0?-1:1;
        if(!sideChannel(r,along,len*.19,len*.65,side,275))sideChannel(r,along,len*.19,len*.65,-side,275);
      }
    }
  }
  const water=protectedWater(r);
  // Tidal bays, sawtooth fjords, long reef banks and mangrove crescents have different shore profiles.
  const depth=r.group==='北岸峡湾'?320:r.group==='东部外海'?160:230;
  for(const [i,side] of (['N','E','S','W'] as const).entries()){
    const span=side==='N'||side==='S'?r.width:r.height;
    const pieces=Math.max(1,Math.round(span/(r.group==='北岸峡湾'?1150:880)));
    for(let j=0;j<pieces;j++){
      const width=span/pieces;
      const start=(j+.03)*width,end=(j+.96)*width;
      const [nx,ny]=normals[side];
      const shore:Point[]=[boundary(r,side,start),boundary(r,side,end)];
      for(let k=14;k>=0;k--){
        const t=k/14,lane=start+(end-start)*t,phase=index*.9+i*1.7+j*2.1;
        const profile=.73+.18*Math.sin(phase+t*7)+.13*Math.sin(t*18-phase);
        const d=(12+depth*Math.sin(Math.PI*t)**.65*profile);
        const p=boundary(r,side,lane);
        shore.push([p[0]-nx*d,p[1]-ny*d]);
      }
      if(clearShore(r,shore,water))naturalLand(r,shore);
    }
  }
}
Object.values(regions).forEach(sculptRegion);
// Opposing shelves leave a sailable gap in the first bay and the outer narrows.
addReef(regions[village],'西湾南礁',[1680,542],[1,0],1);
addReef(regions[village],'西湾北礁',[1706,460],[1,0],-1);
addReef(regions['断桅群礁'],'断桅对礁',[7600,1060],[1,0],-1);
// This quay occupies open water south of the fairway. Keep previously surveyed banks and their IDs intact.
dock(village,'fort',westBayLookout,[1415,560],normals.S);

// Lay each approach out relative to its own shore, keeping the old chart and coast IDs intact.
function tideGate(r:Region,exit:Exit,name:string,posts:TideGate['posts'],normal:Point,halfWidth:number,lane:Point[]){
  const mark=place(r.id,'seamark',name,lane.at(-1)!);
  r.tideGate={mark,posts,lane,mouth:{...exit,point:mark.point,normal,halfWidth}};
}
for(const r of Object.values(regions))for(const e of r.exits){
  if(!['北风灯','归帆灯','望星灯','月轮灯'].includes(e.id))continue;
  const lamp=r.places.find(p=>p.kind==='beacon'&&p.id===e.id)!;
  const [x,y]=e.point,[nx,ny]=e.normal;
  const side=Math.sign((lamp.point[0]-x)*-ny+(lamp.point[1]-y)*nx);
  const at=(inland:number,across:number):Point=>[x-nx*inland-ny*across*side,y-ny*inland+nx*across*side];
  if(e.id==='北风灯'){
    // The return channel rounds the cape from the northern lamp bay to Tide Bay's eastern fairway.
    if(r.id==='北汊水道')tideGate(r,e,'白桩水道','white',normals.S,28,
      [lamp.point,[414,1703],[360,1718],[335,1865],[320,1950],[320,2000]]);
    else tideGate(r,e,'白桩水道','white',normals.E,28,
      [[2050,1650],[2155,1705],[2255,1780],[2340,1840],[2400,1840]]);
  }else if(e.id==='归帆灯'){
    tideGate(r,e,'红桩潮门','red',e.normal,20,[lamp.point,at(145,332),at(82,350),at(0,350)]);
  }else if(e.id==='望星灯'){
    r.starFix={buoys:[place(r.id,'seamark','单闪星标',at(235,205)),place(r.id,'seamark','双闪星标',at(256,323))],
      boat:place(r.id,'seamark','守望水船',at(352,267))};
  }else{
    const lane=[at(190,263),at(242,293),at(299,300),at(359,275),at(415,219),at(457,141),at(472,64)];
    r.moonStream={lane,bend:place(r.id,'seamark','月弧流',lane[3])};
  }
}

// Open a passage through the tips of the old coastal banks while preserving their
// surveyed outlines and IDs on either side. The adjacent sea gets its own entrance.
function clipBank(polygon:Point[],axis:0|1,limit:number,sign:number){
  const kept:Point[]=[];
  let previous=polygon.at(-1)!;
  for(const point of polygon){
    const inside=(point[axis]-limit)*sign>=0;
    if(inside!==((previous[axis]-limit)*sign>=0)){
      const t=(limit-previous[axis])/(point[axis]-previous[axis]);
      kept.push([previous[0]+t*(point[0]-previous[0]),previous[1]+t*(point[1]-previous[1])]);
    }
    if(inside)kept.push(point);
    previous=point;
  }
  return kept;
}
function openCoastalPassage(r:Region,e:Exit){
  const axis=e.normal[0]===0?0:1,edge=axis===0?1:0,lane=e.point[axis];
  const margin=e.halfWidth+85;
  r.land=r.land.flatMap(bank=>{
    if(!bank.polygon.some(p=>p[edge]===e.point[edge]))return [bank];
    const b=bounds(bank.polygon);
    if(b[axis+2]<lane-margin||b[axis]>lane+margin)return [bank];
    const parts=[clipBank(bank.polygon,axis,lane-margin,-1),clipBank(bank.polygon,axis,lane+margin,1)]
      .filter(part=>part.length>=3).sort((a,b)=>b.length-a.length);
    return parts.map((polygon,i)=>({id:i?bank.id+'/支岸':bank.id,polygon}));
  });
  addLampBay(r,e);
}

// Append to the original atlas after its numbered castaways, reefs and named
// shorelines have been generated. Their old chart and rescue records remain valid.
const originalSeas=Object.keys(regions);
for(const area of outerSeas)sea(area.id,area.group,area.overview,...area.size,area.hub);
for(const [light,a,b] of outerStraits){
  link(light,a,b);
  for(const [id] of [a,b])if(originalSeas.includes(id)){
    const r=regions[id];
    openCoastalPassage(r,r.exits.at(-1)!);
  }
}
for(const {id,port:[name,point,side,landmark]} of outerSeas){
  dock(id,'port',name,point,normals[side],{landmark});
  route(id,hubs[id],point);
}
place(harborReef.region,'reef',harborReef.id,harborReef.point,{name:'封港礁',reef:{lamp:'浪齿灯',polygon:[
  [1400,1376],[1427,1361],[1474,1366],[1516,1358],[1560,1377],[1588,1398],
  [1564,1421],[1518,1428],[1468,1416],[1425,1420],[1404,1405],
]}});
dock('裂冰峡','fort','冰壁炮台',[1705,1380],normals.E,{tier:3});
dock('黑帆海峡','pirate','锁链礁黑帆泊地',[1200,650],normals.W,{tier:3});
for(const [index,{id}] of outerSeas.entries()){
  const r=regions[id];
  populateApproaches(r);
  if(id==='碎浪群礁'){
    for(const e of r.exits){
      const a=hubs[id],length=distance(a,e.point),at=projection(a,e.point);
      const direction:Point=[(e.point[0]-a[0])/length,(e.point[1]-a[1])/length];
      for(const side of [-1,1]){
        addReef(r,e.id+(side<0?'左齿礁':'右齿礁'),at(length*.60+side*16,side*46),direction,side);
      }
    }
  }
  sculptRegion(r,originalSeas.length+index);
}
// These batteries overlook existing fairways. Append their shores so charted coast IDs stay stable.
dock('珊瑚泻湖','fort','白礁炮台',[1320,1210],normals.E);
dock('长雷洋','fort','雷岬炮台',[1475,1170],normals.N);
dock('回风海','fort','双岬炮台',[1605,1230],normals.S);

// Move only after all banks and approaches have been built. The original numbers
// identify survivors in saved games, and their old positions seed passage clearances.
const offshoreRafts:Record<string,[ordinal:number,x:number,y:number][]>={
  潮门湾:[[3,905,220]],
  北汊水道:[[5,890,140]],
  浮标群岛:[[5,2220,1025],[6,1605,960]],
  暮色浅滩:[[5,2280,1300],[7,1250,110]],
  松门峡:[[5,1290,1845],[6,1325,1110]],
  冰镜湾:[[3,2280,810]],
  鸣钟群岛:[[3,135,975],[5,1155,1820]],
  白夜海:[[3,935,1845],[5,2270,1050]],
  长礁海:[[2,1430,795],[3,2265,990]],
  鲸脊海沟:[[3,9030,1005],[7,6390,1195],[9,4990,995],[13,2250,1200]],
  断桅群礁:[[3,8240,1005],[5,6920,1185],[10,3560,1195],[13,1500,1200]],
  远星洋:[[1,2395,220],[6,1560,2400]],
  红树水巷:[[5,1340,150],[6,1130,800]],
  珍珠浅湾:[[3,2270,1120]],
  风剪海峡:[[3,135,955]],
  月牙环礁:[[1,200,9420],[6,1145,860],[10,1350,3600],[15,1145,6980]],
  雪松海湾:[[3,2340,980],[6,1110,850]],
  霜桥水道:[[2,855,915],[3,1195,1885]],
  裂冰峡:[[3,170,800]],
  蓝瓷海:[[1,1135,2050],[5,135,980]],
  海燕水道:[[5,2820,965],[6,2140,940]],
  长雷洋:[[2,855,1045]],
  黑帆海峡:[[3,2525,1130]],
  珊瑚泻湖:[[3,2280,945]],
  碎浪群礁:[[5,1355,180],[6,1300,860]],
  回风海:[[3,1425,220]],
};
const originalRaftPoints=new Map<string,Point>();
for(const [id,rafts] of Object.entries(offshoreRafts))for(const [ordinal,x,y] of rafts){
  const raft=regions[id].places.find(p=>p.id===id+'/raft/'+ordinal)!;
  originalRaftPoints.set(raft.id,raft.point);
  raft.point=[x,y];
  raft.name='落水船匠';
}
export function originalRaftPoint(place:Place):Point{
  return originalRaftPoints.get(place.id)??place.point;
}
export function isShipwright(place:Place):boolean{
  return originalRaftPoints.has(place.id);
}

// Append only after the original place, coast and survivor IDs are fixed.
Object.values(regions).forEach(addInlets);

// Bend the through lanes clear of hostile docking circles after generating the
// coast and survivors. Rejoin the old centerline before each lamp junction.
function bendApproach(region:string,light:string,...points:Point[]){
  const r=regions[region],exit=r.exits.find(e=>e.id===light)!;
  r.routes.find(line=>line.at(-1)===exit.point)!.splice(1,0,...points);
}
bendApproach('浮标群岛','双帆灯',[880,944],[700,875],[440,867]);
bendApproach('风剪海峡','剪风灯',[1500,1070],[1680,1090],[1980,1182]);

// Uncharted pirate islands sit beside the new headlands, beyond the fairways.
for(const [sea,name,x,y,side,tier] of [
  ['潮门湾','东岬黑帆泊地',2040,340,'E',1],
  ['暮色浅滩','霞角黑帆泊地',2200,280,'E',1],
  ['冰镜湾','冰牙黑帆泊地',280,960,'N',2],
  ['鸣钟群岛','铜声黑帆泊地',440,1880,'E',2],
  ['白夜海','夜光黑帆泊地',70,1890,'N',2],
  ['雪松海湾','杉岬黑帆泊地',370,690,'W',2],
  ['霜桥水道','霜崖黑帆泊地',1860,1920,'E',2],
  ['红树水巷','红根黑帆泊地',260,960,'N',2],
  ['珍珠浅湾','珠母黑帆泊地',210,300,'W',2],
  ['碎浪群礁','浪齿黑帆泊地',420,1640,'S',2],
  ['鲸脊海沟','鲸骨黑帆泊地',6320,420,'N',3],
  ['断桅群礁','残桅黑帆泊地',4380,1780,'S',3],
  ['远星洋','暗星黑帆泊地',3240,3160,'E',3],
  ['蓝瓷海','青釉黑帆泊地',1340,270,'W',3],
  ['海燕水道','燕尾黑帆泊地',450,1710,'W',3],
  ['月牙环礁','弯月黑帆泊地',2080,2360,'E',3],
] as const)dock(sea,'pirate',name,[x,y],normals[side],{tier});

// Smaller outposts keep their physical shores when the local lights drive off the patrol.
for(const [sea,name,x,y,side,tier] of [
  ['潮门湾','南岬',1255,2585,'E',1],
  ['北汊水道','分水',2235,1785,'S',1],
  ['浮标群岛','白羽',2293,41,'E',1],
  ['暮色浅滩','暮沙',175,1800,'W',1],
  ['松门峡','松影',2230,1950,'E',2],
  ['冰镜湾','裂镜',2075,1725,'E',2],
  ['鸣钟群岛','哑钟',2125,1875,'N',2],
  ['白夜海','暗雪',1525,1725,'E',2],
  ['雪松海湾','寒枝',2365,235,'N',2],
  ['霜桥水道','霜湾',225,1935,'W',2],
  ['裂冰峡','冰舌',125,1655,'W',2],
  ['长礁海','尖礁',805,135,'W',3],
  ['鲸脊海沟','鲸尾',8820,420,'N',3],
  ['断桅群礁','断索',6325,1925,'S',3],
  ['远星洋','落星',605,3205,'S',3],
  ['蓝瓷海','碎瓷',2355,1945,'S',3],
  ['海燕水道','折翼',2875,185,'W',3],
  ['长雷洋','雷雨',2775,1975,'E',3],
  ['黑帆海峡','铁钩',265,1775,'S',3],
  ['红树水巷','盘根',1990,1690,'E',2],
  ['珍珠浅湾','蚌壳',755,1815,'W',2],
  ['风剪海峡','背风',695,1830,'W',2],
  ['月牙环礁','月影',1925,8485,'E',2],
  ['珊瑚泻湖','赤珊',2405,245,'N',2],
  ['碎浪群礁','碎石',2675,1895,'W',2],
  ['回风海','风眼',2730,310,'E',2],
] as const)dock(sea,'pirate',name+'黑帆前哨',[x,y],normals[side],{tier,darkOnly:true},.5);
