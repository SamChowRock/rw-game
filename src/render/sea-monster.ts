import { activeSeaMonster, monsterRules, monsterSpecies, recentSurfacing, type MonsterKind } from '../world/sea-monster.ts';
import type { Ship } from '../world/types.ts';

type Pen=CanvasRenderingContext2D;
const tau=2*Math.PI;
function ink(c:Pen,path:string,fill:string|CanvasGradient,stroke?:string,width=.8){
  const p=new Path2D(path);
  if(fill){c.fillStyle=fill;c.fill(p);}
  if(stroke){c.strokeStyle=stroke;c.lineWidth=width;c.stroke(p);}
}
function dot(c:Pen,x:number,y:number,r:number,color:string){
  c.beginPath();c.arc(x,y,r,0,tau);c.fillStyle=color;c.fill();
}
function glow(c:Pen,x:number,y:number,r:number,color:string){
  const halo=c.createRadialGradient(x,y,0,x,y,r);
  halo.addColorStop(0,color+'bd');halo.addColorStop(1,color+'00');
  c.fillStyle=halo;c.fillRect(x-r,y-r,r*2,r*2);
}
function spark(c:Pen,x:number,y:number,size:number){
  c.save();c.translate(x,y);c.scale(size,size);
  ink(c,'M0 -1 Q.09 -.1 .85 0 Q.1 .1 0 1 Q-.1 .1 -.85 0 Q-.1 -.1 0 -1','#ffefb4');
  c.restore();
}
function whale(c:Pen,t:number){
  const rise=Math.sin(t*3);
  const back=c.createLinearGradient(-15,-17,-10,13);
  back.addColorStop(0,'#84eee6');back.addColorStop(.28,'#407a9a');
  back.addColorStop(.7,'#314565');back.addColorStop(1,'#20344e');
  c.save();c.translate(-43,7);c.rotate(rise*.17);
  ink(c,'M5 -4 C-5 -1 -7 -12 -22 -13 Q-19 -3 -10 2 Q-19 8 -21 16 C-8 14 -3 7 6 4Z',back,'#8bc7cd');
  ink(c,'M-18 -10 Q-8 -8 -6 2 L-17 12 L-4 4Z','#6087a8');c.restore();
  ink(c,'M-14 -11 C-25 -23 -29 -16 -33 -17 L-30 -9Z','#3b6b86','#85d4d1');
  ink(c,'M-44 5 C-32 3 -28 -8 -18 -12 C-2 -18 21 -16 27 -7 Q31 -1 29 4 C25 15 5 19 -11 15 C-27 12 -32 8 -44 11Z',back,'#99e9e3');
  ink(c,'M28 1 C26 16 7 19 -11 15 C-23 13 -36 8 -42 10 C-34 6 -19 9 -9 6 Q17 8 28 1Z','#a9ded7');
  ink(c,'M-6 9 C11 14 24 9 28 2 M-11 10 Q11 20 25 8 M-12 13 Q5 20 19 13','','#5a8998',.72);
  ink(c,'M-5 6 Q15 8 28 1','','#182e48',1.2);
  c.save();c.translate(-7,5);c.rotate(rise*.13);
  ink(c,'M5 0 C-1 0 -5 2 -9 7 Q-17 16 -27 17 C-15 22 1 14 5 4','#447497','#a7ded8');
  ink(c,'M1 5 Q-10 15 -23 17 Q-9 16 1 5','#8fbecb');c.restore();
  for(const [x,y,r] of [[-33,4,.65],[-25,-2,1],[-19,-1,.65],[-14,-6,1],[-9,-3,.7],[-4,-9,1.3],[3,-5,.8],[9,-11,.8],[20,-6,1]]){
    glow(c,x,y,4,'#93ffff');dot(c,x,y,r,'#dafff3');
  }
  ink(c,'M-25 -2 L-14 -6 L-9 -3 L-4 -9 L3 -5 L9 -11','','#b8f6f293',.4);
  spark(c,-4,-9,2.9);spark(c,-25,-2,2.2);
  dot(c,10,1,2.4,'#142a42');dot(c,10.1,.7,1.4,'#ffda82');dot(c,10.7,.3,.8,'#fffce2');
  ink(c,'M13 -2 Q10 -4 7 -1','','#92c5ce',.7);
}
function shark(c:Pen,t:number){
  c.save();c.translate(-30,0);c.rotate(Math.sin(t*7)*.45);
  ink(c,'M3 -2 L-9 -10 L-6 0 L-11 9 L3 2Z','#547884','#b4d6cb');c.restore();
  ink(c,'M-13 -3 L-24 -16 L-21 -5 M-13 3 L-24 16 L-21 5','#355768','#87afac');
  ink(c,'M1 0 Q-8 -11 -22 -5 L-31 -1 L-31 1 L-22 5 Q-8 11 1 0Z','#213849','#95d8cb');
  ink(c,'M-1 1 Q-13 5 -25 2 Q-19 8 -9 5Z','#79989c');
  for(const x of [-24,-19,-14])ink(c,'M'+x+' -1 l-5 -7 l9 6Z','#c78948','#ffdb90',.5);
  for(const y of [-3,3])dot(c,-6,y,1.35,'#ffe5a0');
}
function ray(c:Pen,t:number){
  ink(c,'M-12 0 Q-21 -2 -29 0 T-46 '+Math.sin(t*4)*5,'','#96c3b2',1.2);
  for(const side of [-1,1]){
    c.save();c.scale(1,side*(.9+.14*Math.sin(t*3.6)));
    ink(c,'M1 0 Q-7 4 -11 13 Q-14 21 -25 24 C-18 14 -27 13 -20 0Z','#285b6b','#b9eccb');
    ink(c,'M-5 5 Q-13 16 -21 20 L-19 14 Q-13 13 -5 5','#4d908e');
    for(let i=0;i<5;i++)dot(c,-11-2*i,5+2*i,.8,'#b9f6d7');
    c.restore();
  }
  ink(c,'M4 -5 Q1 0 4 5 C-3 3 -14 9 -24 0 C-14 -9 -3 -3 4 -5Z','#265164','#97cabb');
  for(const y of [-2.4,2.4])dot(c,-3,y,1.2,'#fae493');
}
function squid(c:Pen,t:number){
  for(let i=-3;i<=3;i++){
    const curl=i*3+Math.sin(t*5+i)*3;
    ink(c,'M-10 '+i+'Q-20 '+(i*5)+' -27 '+curl+'T-39 '+(i*4), '',i%2?'#de8e7c':'#99546c',2);
    dot(c,-39,i*4,1,'#ffc297');
  }
  ink(c,'M-13 0 Q-18 -15 -5 -8 L2 0 L-5 8 Q-18 15 -13 0','#8b465d','#f1a486');
  ink(c,'M2 0 Q-12 -13 -16 0 Q-12 13 2 0','#76394e','#ffc3a2');
  for(const y of [-4,4]){
    glow(c,-12,y,8,'#ff6734');dot(c,-12,y,2.1,'#ffbb78');dot(c,-12,y,1,'#541833');
  }
  for(let i=0;i<3;i++)dot(c,-4-2*i,0,1,'#f7966e');
}
const drawBody={shark,ray,squid,whale};

export function monsterPortrait(canvas:HTMLCanvasElement,kind:MonsterKind){
  canvas.width=272;canvas.height=176;
  const c=canvas.getContext('2d');if(!c)return;
  const sea=c.createLinearGradient(0,0,0,176);
  sea.addColorStop(0,'#286174');sea.addColorStop(1,'#102838');
  c.fillStyle=sea;c.fillRect(0,0,272,176);
  c.translate(136,88);glow(c,0,0,110,'#339fa5');
  c.lineCap='round';c.lineJoin='round';
  for(let i=0;i<15;i++){
    const x=(i*83)%256-128,y=(i*113)%160-80;
    dot(c,x,y,1.7,'#e8f7e249');dot(c,x+12,y+4,1,'#e8f7e285');
  }
  const size=kind==='whale'?2.55:kind==='ray'?3:4.4;
  c.rotate(-.28);c.scale(size,size);c.translate(18,0);drawBody[kind](c,.4);
}

function ripple(c:Pen,radius:number,intensity:number){
  c.save();c.globalAlpha*=intensity;c.beginPath();
  c.ellipse(0,0,radius,radius*.36,0,0,tau);c.lineWidth=1;c.strokeStyle='#9fffe9';c.stroke();c.restore();
}
function breach(c:Pen,progress:number,time:number){
  // A short arcing rise, then a wave front from re-entry. Keep the shadow on the water.
  const t=Math.min(1,progress*1.45),height=4*t*(1-t);
  glow(c,-8,0,78,'#27bace');
  for(const sign of [-1,1]){
    for(let i=0;i<13;i++){
      const age=(progress*1.5-i*.017),flight=Math.min(1,Math.max(0,age*1.3));
      const x=sign*(15+flight*(25+i*2)),y=2-(1-flight)*flight*(50+(i*79)%137);
      if(flight>0&&flight<1){
        dot(c,x,y,1.15-(i%3)*.23,'#b4f9f3');
        if(i%4===0)spark(c,x,y,2.4);
      }
    }
  }
  c.fillStyle='#102c418c';c.beginPath();c.ellipse(-12,0,40,9,0,0,tau);c.fill();
  for(let i=0;i<3;i++)ripple(c,30+progress*46+12*i,.8-i*.18);
  if(t===1)for(let i=0;i<3;i++)ripple(c,8+(progress-.68)*150+i*11,.96-i*.2);
  c.save();c.beginPath();c.rect(-100,-100,205,106);c.clip();
  c.translate(-8+20*t,3-height*35+Math.max(0,progress-.68)*175);
  c.rotate(-.83+t*1.47);whale(c,time);c.restore();
  for(let i=0;i<21;i++){
    const x=(i*67)%116-61,y=(i*13)%16-8;
    dot(c,x,y,1+i%4*.45,'#bff9efaf');
  }
}

function caption(c:Pen,scale:number,text:string,friendly:boolean){
  c.save();c.scale(1/scale,1/scale);
  c.font='bold 13px system-ui';c.textAlign='center';c.textBaseline='middle';
  const w=c.measureText(text).width+16;
  c.beginPath();c.roundRect(-w/2,-11,w,22,5);
  c.fillStyle='#092d3cee';c.fill();c.strokeStyle=friendly?'#74dfd1b3':'#eca680b3';c.lineWidth=1;c.stroke();
  c.fillStyle=friendly?'#aafcec':'#ffe2ad';c.fillText(text,0,0);c.restore();
}

export function drawSeaMonster(c:Pen,s:Ship,scale:number,seconds:number){
  const active=activeSeaMonster(s),pose=recentSurfacing(s);
  if(!active&&!pose)return;
  const {point:[x,y],kind}=active??pose!;
  const angle=pose?.angle??Math.atan2(s.point[1]-y,s.point[0]-x);
  const song=kind==='whale';
  c.save();c.translate(x,y);
  if(pose){
    const p=(s.voyage.ms-pose.at)/3600;
    c.globalAlpha*=Math.min(1,(1-p)*4);
    c.save();
    if(song){
      if(Math.cos(angle)<0)c.scale(-1,1);
      breach(c,seconds?p:.36,seconds);
    }else{
      ripple(c,16+p*25,.75);ripple(c,12+p*22,.65);
      c.globalAlpha*=1-p;c.rotate(angle+Math.PI);c.translate(20+(seconds?p*30:0),0);
      drawBody[kind](c,seconds);
    }
    c.restore();
    c.translate(0,song?32:24);caption(c,scale,monsterSpecies[kind].name+(song?' · 补绘海图':' · 游离'),true);
  }else if(active){
    const chase=active.phase==='chase',breathe=Math.sin(seconds*3);
    c.save();c.rotate(angle);
    if(song){
      c.rotate(-angle);if(Math.cos(angle)<0)c.scale(-1,1);
      glow(c,-14,0,62,'#31789f');
      ripple(c,44+breathe*2,.58);ripple(c,49+breathe,.34);
      c.save();c.globalAlpha*=.72;c.translate(0,2+breathe);c.scale(.8,.8);whale(c,seconds);c.restore();
      for(let i=0;i<7;i++)spark(c,i*10-48,Math.sin(i*7)*8-14,2+Math.sin(seconds*4+i));
    }else{
      c.fillStyle='#102e39a8';c.beginPath();c.ellipse(-14,0,22,8,0,0,tau);c.fill();
      for(const side of [-1,1]){
        c.save();c.scale(1,side);
        ink(c,'M2 2 Q-6 6 -18 10 T-38 '+(15+breathe*2),'','#a6ded5',1.7);
        ink(c,'M-10 10 Q-22 16 -30 17','','#f4f8e8',.9);
        c.restore();
      }
      c.globalAlpha*=chase?1:.62;drawBody[kind](c,seconds);
    }
    c.restore();
    const since=kind==='shark'?active.downwindSince:active.responseSince;
    if(since!==undefined){
      const duration=kind==='shark'?monsterRules.downwindMs:monsterRules.responseMs;
      c.beginPath();c.arc(0,0,14,-tau/4,-tau/4+tau*(s.voyage.ms-since)/duration);
      c.strokeStyle='#ffedac';c.lineWidth=2.1;c.stroke();
    }
    c.translate(0,song?30:24+Math.max(0,-Math.sin(angle))*24);
    caption(c,scale,monsterSpecies[kind].name+' · '+(song?'鲸歌':chase?'追击':'水迹'),song);
  }
  c.restore();
}
