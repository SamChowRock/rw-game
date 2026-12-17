import { distance, regions, sight, village } from './atlas.ts';
import { daylight, toggleBowLamp, waitForLight } from './daylight.ts';
import { button, el, write } from './dom.ts';
import { bearingDegrees, compassName } from './labels.ts';
import type { World } from './types.ts';

const watches={day:['白昼','黄昏'],dusk:['黄昏','入夜'],night:['夜晚','黎明'],dawn:['黎明','天亮']};

function knownLight({progress:p,ship:s}:World){
  const known=p.charts[s.region]?.places;
  if(!known)return '';
  let bearing='',nearest=Infinity;
  for(const place of regions[s.region].places){
    if(place.kind!=='beacon'||!p.lights[place.id]||!known.includes(place.id))continue;
    const d=distance(s.point,place.point);
    if(d<nearest){
      nearest=d;
      const degrees=bearingDegrees(s.point,place.point);
      bearing=place.name+(d<1?' · 已抵达':' · '+compassName(degrees)+' '+degrees+'°');
    }
  }
  return bearing;
}

export function createNightWatch(act:(command:(w:World)=>unknown)=>void){
  const scene=el('scene'),watch=el('sun-watch'),berth=el('watch-berth'),wait=button('wait-light');
  const pilot=el('night-pilot'),toggle=button('bow-lamp');
  wait.onclick=()=>act(waitForLight);
  toggle.onclick=()=>act(toggleBowLamp);
  return (w:World)=>{
    const {phase,region}=w.ship,sky=daylight(w);
    const {period,remaining,lamp}=sky;
    if(scene.dataset.period!==period)scene.dataset.period=period;
    const home=region===village;
    watch.hidden=home;
    berth.hidden=home||phase!=='ashore'&&phase!=='port';
    pilot.hidden=period==='day'||phase!=='sailing';
    if(home)return;
    const [name,next]=watches[period];
    const seconds=Math.ceil(remaining/1000);
    const countdown=Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')+' 后'+next;
    write('watch-name',name);
    write('watch-countdown',countdown);
    if(!berth.hidden){
      write('wait-light',period==='day'?'等到入夜':'等到天亮');
      write('watch-hint',period==='day'?'夜航可用船头灯寻人辨路。':
        lamp?'出航后按 L 熄灯，夜里偏航可寻鲸踪。':'船灯已熄，听见鲸歌后按 L 亮灯。');
      wait.title='只改变天色，风况、航时和补给不变';
    }
    if(pilot.hidden)return;
    write('night-range',sky.lit?'灯塔引航 · '+sight:'视野 '+sky.radius+(lamp?' · 前方 '+sight:''));
    write('night-bearing',knownLight(w));
    write('lamp-label',lamp?'船灯 亮':'船灯 灭');
    toggle.setAttribute('aria-pressed',String(lamp));
    toggle.title=lamp?'熄灭船头灯，观察暗处的水迹':'点亮船头灯，照向船头左右各 38°';
  };
}
