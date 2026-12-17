import { daylight } from '../world/daylight.ts';
import { inletReady, inletSignal, inletVisible, localReport } from '../world/inlet-rescue.ts';
import type { Point, World } from '../world/types.ts';
import { navigationLight } from './night-sea.ts';

type Pen=CanvasRenderingContext2D;
const ink='#113c43',blue='#7aeaff',gold='#ffce75',white='#fff7d9';

export function drawInletPin(c:Pen,[x,y]:Point,radius:number,survivor:boolean){
  c.save();c.translate(x,y);
  c.strokeStyle=survivor?'#9c431b':'#0f607d';c.lineWidth=1.5;
  if(radius>6){
    c.beginPath();c.arc(0,0,radius,0,Math.PI*2);c.fillStyle='#58c8dd25';c.fill();
    c.setLineDash([4,3]);c.stroke();c.setLineDash([]);
  }
  c.rotate(Math.PI/4);c.fillStyle='#fffde9';c.fillRect(-4,-4,8,8);c.strokeRect(-4,-4,8,8);
  c.fillStyle=survivor?'#e56232':'#1686aa';c.fillRect(-2,-2,4,4);
  c.restore();
}

function buoy(c:Pen,dark:number){
  c.fillStyle='#167daf';c.strokeStyle=ink;c.lineWidth=1;
  c.beginPath();c.moveTo(-7,0);c.lineTo(-3,-10);c.lineTo(3,-10);c.lineTo(7,0);c.closePath();c.fill();c.stroke();
  c.fillStyle=white;c.fillRect(-4.6,-6,9.2,3);
  c.fillStyle='#2b7589';c.beginPath();c.roundRect(-9,-1,18,5,2);c.fill();c.stroke();
  c.fillStyle=blue;c.fillRect(-7,0,14,1);
  c.fillStyle=white;c.beginPath();c.arc(0,-12,2.4,0,Math.PI*2);c.fill();c.stroke();
  navigationLight(c,0,-12,dark,blue,1.55);
}

function raft(c:Pen,dark:number,t:number){
  c.strokeStyle='#553e25';c.lineWidth=1;
  for(let i=0;i<3;i++){
    c.fillStyle=i===1?'#bd7840':'#e8ae63';c.beginPath();c.roundRect(-13+i%2,-4+i*4,26,4,1.5);c.fill();c.stroke();
  }
  c.fillStyle='#7b492b';for(const x of [-10,9])c.fillRect(x,-4,1.5,12);
  c.fillRect(-9,-23,1.8,25);
  const wave=Math.sin(t*4)*1.4;
  c.fillStyle='#eb4d36';c.beginPath();c.moveTo(-8,-22);c.lineTo(7,-21+wave);c.lineTo(2,-18+wave);
  c.lineTo(6,-15+wave);c.lineTo(-8,-14);c.closePath();c.fill();c.stroke();
  c.fillStyle=white;c.fillRect(-6,-21,2,6);
  // A wave from the survivor and a storm lamp tied to the corner of the raft.
  c.strokeStyle=ink;c.lineWidth=2.8;
  c.beginPath();c.moveTo(2,-3);c.lineTo(6,-6);c.lineTo(7+2*Math.sin(t*4),-11);c.stroke();
  c.fillStyle='#e86e3c';c.lineWidth=1;c.beginPath();c.roundRect(-3,-6,6,9,2);c.fill();c.stroke();
  c.fillStyle='#ffcc90';c.beginPath();c.arc(0,-8,3,0,Math.PI*2);c.fill();c.stroke();
  c.fillStyle=white;c.fillRect(-3,-12,6,2);
  c.fillStyle=gold;c.fillRect(8,-4,4,5);c.strokeRect(8,-4,4,5);
  navigationLight(c,10,-2,dark,gold,1.8);
}

export function drawInletRescue(c:Pen,w:World,scale:number,seconds:number){
  const s=w.ship,signal=inletSignal(w),survivor=signal?.kind==='survivor';
  const point=signal?.point??(!s.inlet?localReport(w)?.marks[0].point:undefined);
  if(!point||!survivor&&!inletVisible(w,point))return;
  const color=survivor?gold:blue,sky=daylight(w);
  c.save();c.translate(...point);
  c.lineJoin='round';c.lineCap='round';
  c.beginPath();c.ellipse(0,3,16,8,0,0,Math.PI*2);c.fillStyle='#06263780';c.fill();
  const pulse=Math.sin(seconds*2);
  c.strokeStyle=color;c.lineWidth=1;
  for(const start of [.2,Math.PI+.2]){
    c.beginPath();c.ellipse(0,3,20+pulse,13+pulse,0,start,start+2.7);c.stroke();
  }
  c.translate(0,pulse);
  if(survivor)raft(c,sky.darkness,seconds);else buoy(c,sky.darkness);
  const caption=signal?(signal.label+(inletReady(w)?' · E':'')):'岛后搜救 · J';
  c.translate(0,s.point[1]<point[1]?24:-32);c.scale(1/scale,1/scale);
  c.font='bold 13px system-ui, sans-serif';c.textAlign='center';c.textBaseline='middle';
  const width=c.measureText(caption).width+20;
  c.fillStyle=ink;c.strokeStyle=color;c.beginPath();c.roundRect(-width/2,-11,width,22,6);c.fill();c.stroke();
  c.fillStyle=color;c.fillText(caption,0,0);
  c.restore();
}
