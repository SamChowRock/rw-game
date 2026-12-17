import { sight } from '../world/atlas.ts';
import { lampHalfAngle, lightReach, type daylight } from '../world/daylight.ts';
import type { Ship } from '../world/types.ts';
import type { windFor } from '../world/wind.ts';
import type { View } from './camera.ts';

type Pen=CanvasRenderingContext2D;
type Sky=ReturnType<typeof daylight>;
type Weather=ReturnType<typeof windFor>;
const tau=2*Math.PI;

// Both the chart clip and the dashed outline use this contour. A circle
// plus a wedge would leave an old boundary across the middle of the beam.
export function visibleWater(s:Ship,sky:Sky){
  const [x,y]=s.point,r=sky.radius,path=new Path2D();
  if(sky.lamp&&r<sight){
    const a=s.heading-lampHalfAngle,b=s.heading+lampHalfAngle;
    path.arc(x,y,sight,a,b);
    path.arc(x,y,r,b,a+tau);
    path.closePath();
  }else path.arc(x,y,r,0,tau);
  return path;
}

function halo(c:Pen,x:number,y:number,r:number,color:string){
  const glow=c.createRadialGradient(x,y,0,x,y,r);
  glow.addColorStop(0,color);glow.addColorStop(.3,color+'85');glow.addColorStop(1,color+'00');
  c.fillStyle=glow;c.fillRect(x-r,y-r,r*2,r*2);
}

// The moon and low sun are seen only in reflection. Horizontal slices
// break up their disks and stretch into glints towards the viewer.
function reflection(c:Pen,v:View,seconds:number,weather:Weather,sky:Sky,sun:boolean){
  const sunset=sky.period==='dusk';
  const height=v.height;
  const alpha=sun?Math.sin(sky.progress*Math.PI):sky.darkness**2;
  const throughClouds=weather.type==='storm'?.23:weather.type==='overcast'?.66:1;
  if(alpha<.005)return;
  const moonProgress=sky.night?sky.progress:sky.period==='dawn'?1:0;
  const side=sun?(sunset?-1:1):1-2*moonProgress;
  const color=sun?sunset?'#ffb16a':'#ffd6ae':'#88cfff';
  const x=v.x+v.width*(.5+side*(sun?.162:.218));
  const y=v.y+height*(sun?.23:.247-.063*Math.sin(Math.PI*moonProgress)),radius=sun?14:10;
  c.save();c.translate(x,y);
  c.globalAlpha*=alpha*throughClouds;
  c.save();
  c.scale(.49,1.15);c.globalAlpha*=sun?.44:.22;
  halo(c,0,42,height*.55,color);c.restore();
  c.save();c.globalAlpha*=.52;halo(c,0,0,radius*3.4,color);c.restore();
  // Small, reflected wave facets. Draw equal brightnesses together.
  const shimmer=seconds*(1.25+weather.force);
  for(let band=0;band<3;band++){
    c.beginPath();
    for(let i=band;i<141;i+=3){
      const spread=i/141;
      const a=Math.sin(i*52),b=Math.cos(i*17.1);
      const dy=spread*spread*height*.72+2*spread*Math.sin(shimmer+i);
      const ripple=Math.sin(shimmer*1.8+i*8);
      const dx=(a+b)*(6+spread*spread*27)+ripple*(1+spread*5)-side*dy*.17;
      const length=(.7+.3*ripple)*(7+5*b)*(1-spread*.8);
      c.moveTo(dx-length,dy);
      c.lineTo(dx+length,dy+.36*a);
    }
    const track=c.createLinearGradient(0,0,0,height*.7);
    track.addColorStop(0,sun?'#fff6bf':'#dcfaff');track.addColorStop(1,color+'00');
    c.save();c.globalAlpha*=.24+band*.19;
    c.strokeStyle=track;c.lineWidth=.62+band*.22;c.stroke();c.restore();
  }
  c.fillStyle=sun?'#fff1bd':'#e2f7ff';
  for(let i=-radius+1;i<radius;i++){
    const span=Math.sqrt(radius*radius-i*i);
    const dx=Math.sin(shimmer+1.3*i)*(1+weather.force)*(1+i/radius);
    c.fillRect(dx-span,i,2*span,i<=0?1.1:.8+.2*Math.cos(i*4+shimmer));
  }
  c.restore();
}

function stars(c:Pen,v:View,seconds:number){
  // Anchor glints to the surface. Changing their length, rather than
  // blinking on/off, keeps them distinct from floating finds and flares.
  c.beginPath();
  for(let y=Math.floor(v.y/43)*43;y<v.y+v.height;y+=43){
    for(let x=Math.floor(v.x/49)*49;x<v.x+v.width;x+=49){
      const seed=Math.sin(x*.13+y*.849)*5367;
      const a=x+3+43*(seed-Math.floor(seed)),b=y+3+37*(seed*59-Math.floor(seed*59));
      const glint=Math.cos(seed*21);
      const r=(1+.37*Math.sin(seed+seconds*1.6))*(.96+.55*glint);
      c.moveTo(a-r,b);c.lineTo(a+r,b);
      if(glint>.94){c.moveTo(a,b-1.5*r);c.lineTo(a,b+1.5*r);}
    }
  }
  c.strokeStyle='#c2efff';c.lineWidth=.7;c.stroke();
}

// Shared by WebGL and the Canvas fallback. Keep the observed waves visible,
// then paint the land and navigational graphics over the reflections.
export function drawNightWater(c:Pen,v:View,sky:Sky,wind:Weather,seconds:number){
  if(!sky.darkness)return;
  const {x,y,width,height}=v;
  c.save();
  const tint=c.createLinearGradient(x,y,x+width*.26,y+height);
  tint.addColorStop(0,'#100f38');tint.addColorStop(.38,'#0e2854');
  tint.addColorStop(.75,'#0b203e');tint.addColorStop(1,'#04112c');
  c.globalAlpha=.82*sky.darkness;
  c.fillStyle=tint;c.fillRect(x,y,width,height);
  c.globalAlpha=(wind.type==='storm'?.08:wind.type==='overcast'?.29:.55)*sky.darkness;
  stars(c,v,seconds);
  if(sky.period==='dawn'||sky.period==='dusk'){
    const setting=sky.period==='dusk';
    const wash=c.createLinearGradient(setting?x:x+width,y,setting?x+width*.55:x+width*.45,y+height);
    wash.addColorStop(0,setting?'#ff9f45':'#ffd09a');
    wash.addColorStop(.4,setting?'#d57462':'#d98f96');
    wash.addColorStop(1,setting?'#451e6d':'#5760ac');
    c.globalAlpha=(wind.type==='storm'?.39:.61)*Math.sin(sky.progress*Math.PI);
    c.fillStyle=wash;c.fillRect(x,y,width,height);
    c.globalAlpha=1;
    reflection(c,v,seconds,wind,sky,true);
  }
  c.globalAlpha=1;
  reflection(c,v,seconds,wind,sky,false);
  c.restore();
}

// A soft pool at the hull, with the much narrower, warmer core of the
// forward lamp. The dashed edge marks the actual outer limit of vision.
export function drawBowLight(c:Pen,s:Ship,sky:Sky,view:Path2D){
  c.save();
  const [x,y]=s.point;
  if(sky.darkness){
    c.save();c.translate(x,y);
    c.globalAlpha=sky.darkness*(sky.lit?.30:.21);
    halo(c,0,0,sky.radius*1.44,sky.lit?'#57eee3':'#40cede');
    if(sky.lamp){
      c.rotate(s.heading);
      c.globalAlpha=sky.darkness*.55;
      const beam=c.createRadialGradient(16,0,2,16,0,sight);
      beam.addColorStop(0,'#ffed99');beam.addColorStop(.34,'#ffdc7ba8');
      beam.addColorStop(.8,'#f8de8a44');beam.addColorStop(1,'#faedc200');
      c.fillStyle=beam;
      for(const width of [1,.82,.57]){
        c.beginPath();c.moveTo(14,0);
        c.arc(0,0,sight,-lampHalfAngle*width,lampHalfAngle*width);
        c.closePath();c.fill();c.globalAlpha*=.47;
      }
    }
    c.restore();
  }
  c.strokeStyle=sky.lit?'#acf9db9e':'#d9ead78f';
  c.setLineDash([2,6]);c.lineWidth=.9;c.stroke(view);c.restore();
}

export function navigationLight(c:Pen,x:number,y:number,darkness:number,color='#ffcf70',size=1){
  if(!darkness)return;
  c.save();c.globalAlpha*=darkness;
  c.translate(x,y);c.scale(size,size);
  halo(c,0,0,9,color);
  c.fillStyle='#fff9d9';c.beginPath();c.arc(0,0,1.6,0,tau);c.fill();c.restore();
}

export function drawLighthouse(c:Pen,x:number,y:number,darkness:number,seconds:number){
  c.save();c.translate(x,y);
  c.globalAlpha=darkness*.72;halo(c,0,0,58,'#ffc453');
  const beam=c.createRadialGradient(0,0,0,0,0,lightReach);
  beam.addColorStop(0,'#fff09b');beam.addColorStop(.45,'#ffdf8155');beam.addColorStop(1,'#ffdc7b00');
  c.rotate(seconds*.58+(x+y)%tau);c.fillStyle=beam;
  for(const side of [0,Math.PI]){
    c.beginPath();c.moveTo(0,0);c.arc(0,0,lightReach,side-.104,side+.104);c.closePath();c.fill();
  }
  c.restore();
}
