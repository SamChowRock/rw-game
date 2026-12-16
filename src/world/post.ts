import { regions } from './atlas.ts';
import type { Progress, QuestDefinition, World } from './types.ts';

function regionalCharts(group:string){
  // Far Star retains its separate first-letter license.
  return Object.values(regions).filter(r=>r.group===group&&r.id!=='远星洋').map(r=>r.id);
}
export const postRoutes=[
  {id:'north',name:'北岸',home:'北汊口',mouth:'北汊水道北口',lamp:'松针灯',outerMouth:'松门峡南口',port:'松门港',charts:regionalCharts('北岸峡湾')},
  {id:'east',name:'东海',home:'浮标站',mouth:'浮标群岛东口',lamp:'礁门灯',outerMouth:'长礁海南口',port:'礁南站',charts:regionalCharts('东部外海')},
  {id:'south',name:'南岛',home:'浮标站',mouth:'浮标群岛南口',lamp:'红树灯',outerMouth:'红树水巷北口',port:'红树渡',charts:regionalCharts('南部群岛')},
] as const;
type PostRoute=(typeof postRoutes)[number];
export interface FirstPost {route:PostRoute['id'];collected:boolean}

// Keep the chapter ID used by saved rewards, charts and blueprint pages.
export const firstPostChapter={
  id:'main-four',title:'第一条外海邮路',goal:'选择北岸、东海或南岛的一条邮路，点亮入口航标，把首封信送到外港。',
  reward:{coins:4,aid:'bearing'},charts:['远星洋'],
} satisfies QuestDefinition & {charts:string[]};
export const replyPost:QuestDefinition={
  id:'side-post-reply',title:'捎封回信',goal:'将外港的回信捎回这条邮路的出发港。',reward:{coins:1},
};

export function selectedPostRoute(p:Progress){
  return postRoutes.find(route=>route.id===p.firstPost?.route);
}

export function collectFirstLetter(w:World){
  const {progress:p,ship:s}=w,post=p.firstPost;
  if(!post||post.collected||p.quests[firstPostChapter.id]!=='active'||s.phase!=='port')return '';
  const route=selectedPostRoute(p);
  if(!route||s.berth!==route.home)return '';
  post.collected=true;
  return route.home+'的首封信已交给你，收件港是'+route.port+'。';
}

export function canChoosePostRoute(w:World){
  return w.ship.phase==='port'&&w.progress.quests[firstPostChapter.id]==='active'&&!w.progress.firstPost;
}
// Chart commissions and mail are independent. Remind the captain while the
// first letter is still within reach, without silently committing to a route.
export function firstLetterOffer(w:World){
  const {progress:p,ship:s}=w;
  if(s.phase!=='port'||p.quests['main-inner']!=='claimed'||p.quests[firstPostChapter.id])return '';
  const choices=postRoutes.filter(r=>r.home===s.berth);
  if(!choices.length)return '';
  const paired=choices.find(r=>p.quests['route-'+r.id]==='active');
  return paired?'选'+paired.name+'邮路，就能在'+s.berth+'取信。去'+paired.lamp+'绘图时可顺路送到'+paired.port+'。':
    '这里能取'+choices.map(r=>r.name).join('或')+'邮路的首封信。选好邮路再走，可少跑一趟。';
}
export function choosePostRoute(w:World,id:string){
  const route=postRoutes.find(option=>option.id===id);
  if(!route||!canChoosePostRoute(w))return false;
  w.progress.firstPost={route:route.id,collected:false};
  w.ship.message='已选'+route.name+'邮路。'+(collectFirstLetter(w)||'请到'+route.home+'取寄往'+route.port+'的首封信。');
  return true;
}

export function firstPostCourse(w:World,route:PostRoute){
  if(!w.progress.firstPost?.collected)
    return {nextStop:route.home,hint:'驶入'+route.home+'取信，收件港是'+route.port+'。'};
  const onOuterShore=regions[w.ship.region].places.some(place=>place.id===route.port);
  if(!w.progress.lights[route.lamp])
    return {nextStop:route.lamp,hint:'驶向'+(onOuterShore?route.outerMouth:route.mouth)+'，从雾前岔口进湾点亮'+route.lamp+'。'};
  const approach=onOuterShore?'':'经'+route.lamp+'穿过已经散雾的峡口，';
  return {nextStop:route.port,hint:approach+'在'+route.port+'的港务所递交首封信。'};
}

export function restorePost(w:World){
  const p=w.progress,status=p.quests[firstPostChapter.id],post=p.firstPost;
  if(!status||!selectedPostRoute(p)||typeof post?.collected!=='boolean'||(status==='claimed'&&!post.collected))
    delete p.firstPost;
  if(!p.firstPost||status!=='claimed')delete p.quests[replyPost.id];
  collectFirstLetter(w);
}
