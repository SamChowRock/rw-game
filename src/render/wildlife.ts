import type { PassageEvent, Species } from '../world/passage-events.ts';
import type { Point, Ship } from '../world/types.ts';

type Pen=CanvasRenderingContext2D;
const ink='#203643',ivory='#fff3d4',pearl='#d2eddf',gold='#f8c55e',coral='#f47c50';

// Both the logbook and the open sea draw in the same small coordinate system.
// Paths are static. Only the fins, wings and other moving parts change pose.
const paths=new Map<string,Path2D>();
function path(shape:string){
  let p=paths.get(shape);
  if(!p){p=new Path2D(shape);paths.set(shape,p);}
  return p;
}
function fill(c:Pen,shape:string,color:string){
  c.fillStyle=color;c.fill(path(shape));
}
function line(c:Pen,shape:string,color:string,width=1){
  c.strokeStyle=color;c.lineWidth=width;c.stroke(path(shape));
}
function oval(c:Pen,x:number,y:number,rx:number,ry:number,color:string){
  c.beginPath();c.ellipse(x,y,rx,ry,0,0,2*Math.PI);c.fillStyle=color;c.fill();
}
function eye(c:Pen,x:number,y:number,iris=ivory){
  oval(c,x,y,1.7,1.7,iris);oval(c,x+.2,y,1.1,1.1,ink);oval(c,x+.5,y-.4,.32,.32,'white');
}
function mirror(c:Pen,draw:()=>void){
  c.save();draw();c.scale(-1,1);draw();c.restore();
}

function school(c:Pen,t:number,kind:'shoal'|'flyingFish'|'anchovy'|'herring'){
  const big=kind==='herring',slim=kind==='anchovy';
  for(const [x,y] of [[-12,-2],[1,-8],[-4,6],[13,1],[10,9]]){
    c.save();c.translate(x+Math.sin(t*2+y)*1.5,y);c.rotate(kind==='flyingFish'?-.3:.1);
    c.scale(slim?1.45:1,big?1.6:slim?0.7:1.1);
    fill(c,'M-4 0Q1-4 6 0Q1 4-4 0L-7 2L-6 0L-7-2Z',big?'#8addfb':pearl);
    fill(c,'M-4 0Q1-4 6 0Q2-1-4 0',slim?'#2ba9a2':big?'#5982d3':'#76baba');
    if(kind==='flyingFish')fill(c,'M2 0L-4-6Q-1-6 2-1Z','#adcef3');
    oval(c,3,-.2,.45,.45,ink);c.restore();
  }
}

function fish(c:Pen,wave:number,back:string,belly:string,fins:string,iris=ivory){
  c.save();c.translate(-11,0);c.rotate(wave*.2);
  fill(c,'M2 0Q-1-4-7-7L-5 0L-7 7Q-2 5 2 0',fins);c.restore();
  fill(c,'M-8-3L-6-8L-1-5L3-9L7-4M-1 4L-5 9L3 6',fins);
  fill(c,'M-12-1C-3-3 4-13 17 0Q7 12-12 1Z',back);
  fill(c,'M-12 1C3 1 4 5 17 0Q7 12-12 1',belly);
  line(c,'M7-2Q6 1 8 4',ink+'88',.7);
  fill(c,'M5 0Q-2 1-4 4Q2 5 5 0',fins);
  eye(c,11,-1.6,iris);
}

function wings(c:Pen,w:number,feathers:string,tips:string){
  mirror(c,()=>{
    c.save();c.rotate(w*.18);
    fill(c,'M0-3L9-8L21-5L13-2L15-1L3 2Z',feathers);
    fill(c,'M12-7L22-5L14-2L16-1L9 0L14-4Z',tips);
    c.restore();
  });
}
function waterbird(c:Pen,w:number,head:string,breast:string,wing:string){
  fill(c,'M-14-2L-8 0Q1-4 4-2Q2-12 10-10Q14-9 12-5L11 0Q12 12-9 6Z',breast);
  fill(c,'M3-5C1-13 16-13 12-4Q8-8 3-5',head);
  c.save();c.translate(2,2);c.rotate(w*.12);
  fill(c,'M0 0Q-4-5-15-3Q-10 7 0 0',wing);
  line(c,'M-12-1L-7 1M-9-2L-3 0',ivory+'80',.7);c.restore();
}

function cetacean(c:Pen,w:number,back:string,belly:string){
  c.save();c.translate(-12,2);c.rotate(w*.32);
  fill(c,'M1 2Q-5-5-8-3L-5 2L-9 6Q-3 7 1 2',back);c.restore();
  fill(c,'M-14 3C-1-10 14-10 17-1Q15 9-14 5Z',back);
  fill(c,'M-13 5Q-5 6 17-1Q15 9-13 5',belly);
  fill(c,'M6 2L-2 10Q-3 6 2 1Z',back);eye(c,11,0);
}
function jelly(c:Pen,w:number,lion:boolean){
  const color=lion?'#ed7152':gold;
  for(let i=-3;i<=3;i++){
    c.save();c.translate(i*(lion?2.8:2),0);c.rotate(-.15*w-.06*i);
    line(c,i%2?'M0-2C3 3-2 5 1 13':'M0-2C-4 3 3 5 0 10',i%2?color:ivory,lion?1:1.8);c.restore();
  }
  c.scale(lion?1.2:.9,1+w*.1);
  fill(c,'M-11-1C-11-15 11-15 11-1Q6 4 0 0Q-5 4-11-1',color);
  line(c,'M-8-4Q-6-9 0-9M-10-1Q-6-3-1-1Q5-3 10-1',ivory,1.25);
}
function whiskers(c:Pen){
  mirror(c,()=>{
    oval(c,2,1,3.3,2.6,'#e7d6b6');
    line(c,'M3 1L9 0M3 2L8 3M3 3L7 5',ivory,.55);
  });
  oval(c,0,0,1.7,1.25,ink);
}

const animals:Record<Species,(c:Pen,wave:number,seconds:number)=>void>={
  kingfisher(c,w){
    c.save();c.rotate(w*.12);
    fill(c,'M-5 0Q-4-10 7-14L5-10L9-12L6-7L9-8L3 1','#267baf');
    line(c,'M-3-3Q-1-9 5-12M0-3L5-8','#51d9d4',1.1);c.restore();
    fill(c,'M-8-3L-20-6L-17-2L-19-1L-8 1','#38bfea');
    fill(c,'M-14-3Q-6-6 3-3C12-6 14 6 7 7Q-5 9-14-3','#0a91ad');
    fill(c,'M-12-1Q-5 1 2 0L8 6Q-3 10-12-1','#ff9236');
    fill(c,'M-1 1L2-3L6 2L10 5Q7 9 3 6Z',ivory);
    c.save();c.translate(-2,1);c.rotate(.09*w);
    fill(c,'M2 1Q1-10-16-14L-12-9L-17-11L-12-6L-16-7Q-8 1 2 1','#154777');
    fill(c,'M2 1Q1-9-14-13L-6-6L-11-7Q-6-1 2 1','#1eb6c7');
    line(c,'M-2-2L-7-4M-3-5L-9-10M-6-2L-11-4','#8ff4e7',.95);c.restore();
    fill(c,'M0-3C3-8 13-4 12 4L9 6L3 3Z','#136788');
    fill(c,'M3 0Q8 1 10 5L5 4Z',coral);
    line(c,'M2-3L5-4M7-3.5L9-2.5','#5be5ee',1.3);
    fill(c,'M10 2L21 13L8 6Z',ink);
    line(c,'M9 6L19 11.7','#fbb165',.9);eye(c,8,1);
  },
  fireflySquid(c,w,t){
    c.rotate(.26+w*.06);
    const fins='M-18 0Q-14-3-8-10Q-4-8-6 0Q-4 8-8 10Q-14 3-18 0';
    const mantle='M-18 0Q-4-10 5-4V4Q-4 10-18 0';
    line(c,mantle,'#4acaff30',9);
    fill(c,fins,'#6675d5');line(c,fins,'#83edff',.9);
    for(const side of [-1,1]){
      c.save();c.translate(6,0);c.scale(1,side);c.rotate(.12*Math.sin(2*t+side));
      line(c,'M0 1C4 2 8 0 12 2M0 3C5 3 5 8 10 6','#afafff',1.25);
      line(c,'M1 2C6 2 9 7 15 4','#6ff8ff',.95);
      oval(c,15,4,1.1,.7,'#c6ffff');c.restore();
    }
    fill(c,mantle,'#303177');line(c,mantle,'#62ceff',1.1);
    fill(c,'M-15 0Q-4-5 3-3Q-1 1-15 0','#6161be');
    oval(c,5,0,4.2,4.8,'#7271c7');
    for(const side of [-1,1]){
      oval(c,6,side*2.7,2.45,2.45,'#58edff');eye(c,6,side*2.7,'#d8ffff');
      for(let i=0;i<5;i++){
        const x=i*3-12,y=side*(1+Math.sin(i*.62)*2),pulse=Math.sin(3*t-i);
        oval(c,x,y,2+pulse*.4,1.8,'#15defc55');
        oval(c,x,y,.84+pulse*.18,.75,'#bbffff');
      }
    }
  },
  harpSeal(c,w){
    c.save();c.translate(-12,3);c.rotate(w*.23);
    fill(c,'M3 0Q-5-6-10-3Q-9 0-5 1Q-9 4-8 8Q-1 7 3 0','#92acc4');
    line(c,'M-8-2L-3 0M-6 6L-2 2',pearl,.9);c.restore();
    fill(c,'M-14 3C-5-8 3-3 9-8Q16-14 19-5Q20 1 10 3Q-1 11-14 5Z','#b5cbd7');
    fill(c,'M-12 5Q0 6 9 0L18-4Q20 1 10 3Q-1 11-12 5',ivory);
    fill(c,'M-13 4Q-5-4 6-5Q-3-1-5 2Q-2 4 4 2Q-2 7-13 4','#273647');
    line(c,'M-8 0Q-3-5 6-5','#e2faff',1.2);
    c.save();c.translate(6,2);c.rotate(w*.19);
    fill(c,'M1 0Q1 7-8 10Q-6 4-3 1','#7292ab');
    line(c,'M-6 8L-2 4','#d5e7ef',.8);c.restore();
    fill(c,'M9-5Q11-12 17-8Q22-3 15 0Q11 0 9-5','#37485e');
    eye(c,13,-5.5);oval(c,17,-2.5,3.5,2.2,'#e2e5db');oval(c,19,-4,1.45,1,ink);
    line(c,'M16-3L11-2M16-2L12 0M17-2L15 1',ivory,.6);
  },
  polarJelly(c,w,t){
    c.rotate(.13+.05*w);
    for(let i=-2;i<=2;i++){
      c.save();c.translate(i*4,-1);c.rotate(.19*Math.sin(2*t+i)-i*.08);
      const ribbon=i%2?'M0 0C5 5-5 9 0 14':'M0 0C-5 5 5 7 0 12';
      line(c,ribbon,i%2?'#bb8fff55':'#41ffcd40',3.6);
      line(c,ribbon,i%2?'#d6abff':'#69fadb',i%2?1.7:.85);c.restore();
    }
    c.scale(1-.055*w,1+.075*w);
    const bell='M-13-1C-12-16 12-16 13-1Q10 2 7 0Q4 3 0 0Q-4 3-7 0Q-10 2-13-1';
    line(c,bell,'#58ffd72b',6);line(c,bell,'#74ffe240',3.2);
    const veil=c.createLinearGradient(-11,-7,10,-3);
    veil.addColorStop(0,'#3fefbcbf');veil.addColorStop(.48,'#4fcdf4da');veil.addColorStop(1,'#a485ffe6');
    c.fillStyle=veil;c.fill(path(bell));
    line(c,bell,'#a7ffe4',1);
    line(c,'M-10-6Q-7-11 0-11M-7-2Q-6-9 0-11Q6-9 7-2','#dcfff4',1.05);
    line(c,'M-12-1Q0-6 12-1','#636ac8',1.9);
    for(let i=-4;i<=4;i++)oval(c,2.6*i,.12*i*i-3.4,.72+.2*Math.sin(3*t+i),.75,'#cdfff5');
  },
  whale(c,w){
    line(c,'M-6 4C-24 5-17 13 0 12C17 13 24 5 6 4',pearl,1.3);
    c.rotate(.08*w);
    fill(c,'M0 7Q-3 0-10-1Q-17-3-19-11Q-6-10 0-4Q8-10 19-11Q17-3 10-1Q3 0 0 7','#93b1cd');
    line(c,'M-16-9Q-6-8 0-3Q8-8 16-9',pearl,1.4);
  },
  porpoise(c,w){
    c.scale(.92,1.15);cetacean(c,w,'#9fb8bd',pearl);
    line(c,'M-9-1Q4-10 12-4',pearl,1.2);
  },
  dolphin(c,w){
    c.rotate(-.16);
    fill(c,'M-6-3L-10-9Q-4-10 0-5M11-2L21-1L20 1L12 1','#70b6d8');
    cetacean(c,w,'#70b6d8',pearl);
    line(c,'M-12 4Q0-6 4-2Q5 0 2 0','#355b86',1.5);
  },
  orca(c,w){
    fill(c,'M-5-4L-4-14Q0-12 3-4',ink);cetacean(c,w,ink,ivory);
    fill(c,'M-10 2L-6-2L-1-2L-5-1ZM5-2Q8-6 10-4Q10-2 5-2',ivory);
    line(c,'M-11 0L-6-4L-4-5L-4-13','#8ca8b8',.8);
  },
  beluga(c,w){
    oval(c,10,-3,6,5,ivory);cetacean(c,w,ivory,'#b1d7e8');
    line(c,'M13 1L16 1','#5b7688',.8);
  },
  narwhal(c,w){
    c.rotate(-.24);c.scale(.82,.9);c.translate(-5,0);
    fill(c,'M13-3L34-3L13 0',ivory);cetacean(c,w,'#b1b9cb',pearl);
    line(c,'M18-3l-1 2M22-3l-1 1M26-3l-1 1','#af8f6e');
    for(const x of [-5,-2,1,4,7])oval(c,x,-2+Math.sin(x),1.15,1.15,'#526a89');
  },
  seals(c,w){
    for(const side of [-1,1]){
      c.save();c.translate(9*side,side*(3+w));c.scale(.78,.78);
      line(c,'M-10 5Q0 12 10 5',pearl,1.7);
      oval(c,0,-1,8,7,'#9fbab8');eye(c,-4,-2);eye(c,4,-2);whiskers(c);c.restore();
    }
  },
  walrus(c,w){
    oval(c,0,5,14,6,'#865748');oval(c,0,-1,11,10,'#bc8263');
    c.rotate(w*.07);
    mirror(c,()=>{
      eye(c,5,-4);
      fill(c,'M3 1L7 1Q9 9 4 13Q6 8 3 1',ivory);
    });
    whiskers(c);
  },
  seaOtter(c,w){
    c.rotate(-.32);
    line(c,'M-7 1Q-16 7-20 0','#c18b59',3);
    oval(c,-2,1,12,6,'#965c40');
    oval(c,10,-1,7,7,'#e7b475');
    c.save();c.translate(10,-1);c.scale(.77,.77);
    for(const x of [-1,1]){oval(c,7*x,-7,2.6,2.6,'#a56948');eye(c,4*x,-2);}
    whiskers(c);c.restore();
    c.translate(0,w);fill(c,'M0 1C-14-10 8-11 0 1',ivory);
    line(c,'M0 1L-4-6M0 1V-6',coral,.8);oval(c,0,1,3,1.5,'#c18b59');
  },
  turtles(c,w){
    for(const side of [-1,1]){
      c.save();c.scale(1,side);c.rotate(.19*w);
      fill(c,'M6 3Q8 10-2 12L1 5M-5 3Q-9 11-11 8L-8 3','#c8d894');c.restore();
    }
    oval(c,11,0,4,3,'#add28e');eye(c,12,-1);
    oval(c,0,0,10,7.5,'#d4df96');oval(c,0,0,9,6.5,'#689467');
    line(c,'M-5-2L0-5L5-2V2L0 5L-5 2ZM0-5V-7M0 5V7M5-2L8-4M5 2L8 4M-5-2L-8-4M-5 2L-8 4','#b9d293');
  },
  hammerhead(c,w){
    c.save();c.translate(-11,0);c.rotate(w*.23);fill(c,'M1 0L-9-4L-6 0L-9 4Z','#83afc0');c.restore();
    fill(c,'M-13 0L1-3L-4-10L7-3L11-3L12-9H16V9H12L11 3L7 3L-4 10L1 3Z','#9cc2d1');
    eye(c,14,8);eye(c,14,-8);line(c,'M-10 0H7',pearl);
  },
  whaleShark(c,w){
    c.save();c.translate(-11,0);c.rotate(.15*w);fill(c,'M1 0L-9-9L-5 0L-8 6Z','#8cb8c5');c.restore();
    fill(c,'M-13 0Q16-14 17-5V5Q16 14-13 0','#7091af');
    fill(c,'M5-4L-3-12L-2-4M5 4L-3 12L-2 4','#93b0be');
    for(let i=-3;i<=3;i++)for(let j=0;j<4;j++)oval(c,i*2.85+2,(j-1.5)*(1.9+i*.25),.65,.65,ivory);
    line(c,'M17-4V4',pearl,1.5);
  },
  manta(c,w){
    line(c,'M0 4L-2 13',pearl);mirror(c,()=>{
      c.save();c.scale(1,1+w*.18);fill(c,'M0-7Q12-7 19-12L11 2L0 8',ink);
      fill(c,'M0 3L10 0L15-6L11 2L0 8',ivory);
      line(c,'M2-6L4-10M6-7L14-9',pearl,1.4);c.restore();
    });
  },
  ray(c,w){
    c.rotate(w*.13);line(c,'M-5 2Q-15 1-19 10',gold,1.2);
    fill(c,'M-10 0Q-6-8 3-11L14 0L3 11Q-6 9-10 0','#d4b277');
    for(let i=0;i<12;i++)oval(c,1+6*Math.cos(i*2),6*Math.sin(i*1.3),1.1,1.1,'#347cb6');
    eye(c,9,-2);eye(c,9,2);
  },
  terns(c,w){
    c.rotate(.21);wings(c,w,pearl,'#80a6ba');
    fill(c,'M0-7Q5-5 2 5L5 12L0 8L-5 12L-2 5Q-5-5 0-7',ivory);
    oval(c,0,-5,2.3,2,ink);fill(c,'M-1-6L0-11L1-6Z',coral);
  },
  puffins(c,w){
    waterbird(c,w,ink,ivory,ink);
    fill(c,'M10-9Q17-10 18-4L10-3Z',coral);
    line(c,'M13-8L13-4',gold,1.5);eye(c,8,-6,coral);
    line(c,'M-8 6L-13 7M-6 7L-10 9',gold,2);
  },
  egrets(c,w){
    line(c,'M-3 1L-19 7M-5 1L-20 5','#f3aa5b',1.3);
    fill(c,'M-11 3Q-3-4 7-1Q12 4-11 3',pearl);
    line(c,'M5 1C17-4 2-5 12-9',ivory,3.3);
    fill(c,'M13-10L22-9L13-8Z',gold);eye(c,12,-9);
    c.rotate(.3*w);fill(c,'M2 1Q-4-14-17-10L-9-6L-12-6L-5 0Z',ivory);
  },
  albatross(c,w){
    c.rotate(.1*w);c.scale(1.06,.82);wings(c,.3*w,ink,ivory);
    fill(c,'M0-8Q5-5 2 6L5 11H-5L-2 6Q-5-5 0-8',ivory);
    line(c,'M0-7L0-11L1-10',gold,2);
    line(c,'M-13-4L-6-1M6-1L13-4','#98b0b8',1.4);
  },
  sandpiper(c,w){
    c.save();c.rotate(w*.35);line(c,'M0 2L2 7L0 11L3 11M-3 3L-4 9L-7 12L-4 12',gold,1.35);c.restore();
    fill(c,'M-15-6L-7-5Q0-9 5-8C11-14 14-6 10-4Q6 12-15-6','#d2a977');
    fill(c,'M-10-2Q0 2 6-6L11-5Q5 10-10-2',ivory);
    line(c,'M11-7L20-6',ink,1.4);eye(c,9,-8);line(c,'M-8-4L0-3','#805841',2);
  },
  cormorant(c,w){
    line(c,'M-14 10L15 8','#d5a369',3);line(c,'M-2 5V9M2 5V9',gold,1.3);
    wings(c,w,ink,'#7e959b');oval(c,0,1,4,6,'#314658');
    line(c,'M0 0Q-1-10 2-10L5-10',ink,4);
    fill(c,'M4-11L12-10L11-8L5-8Z',gold);eye(c,3,-10);
    line(c,'M-3-3Q-2 2 1 4','#99c9c1');
  },
  grebe(c,w){
    waterbird(c,w,ink,'#d07a47','#4f5261');
    fill(c,'M9-9L1-14L3-10L0-10L6-6M11-7L18-6L11-5',ink);eye(c,9,-7);
    oval(c,-4,-3,3,2.8,ivory);eye(c,-3,-3);line(c,'M-6-4L-6-2',ink);
  },
  auk(c,w){
    c.rotate(.3);waterbird(c,w,ink,ivory,ink);
    fill(c,'M9-9L17-7Q19-4 15-3L10-4Z',ink);
    line(c,'M13-8L14-4M5-6H10',ivory,.9);eye(c,8,-7);
  },
  eider(c,w){
    waterbird(c,w,ink,ivory,'#344763');
    fill(c,'M10-8L18-4L10-3Z',gold);
    line(c,'M5-5L4-2','#8cb479',3);eye(c,8,-7);
  },
  pelican(c,w){
    c.translate(-3,1);waterbird(c,w,ivory,ivory,'#abc5bd');
    fill(c,'M10-7L24-5Q15 6 10-3Z',gold);
    line(c,'M11-5H23',coral,1.5);eye(c,8,-7);
  },
  shoal(c,w,t){school(c,t,'shoal');},
  flyingFish(c,w,t){school(c,t,'flyingFish');},
  anchovy(c,w,t){school(c,t,'anchovy');},
  herring(c,w,t){school(c,t,'herring');},
  mullet(c,w){
    c.scale(1,.85);fish(c,w,'#8ec4b0',pearl,'#82a88c',gold);
    line(c,'M-9 0L6-2M-8 1H3M-5 3L4 4','#547873',.7);
  },
  mackerel(c,w){
    fish(c,w,'#54b3c4',ivory,'#467da3');
    line(c,'M-6-2l1 1-1 1M-3-3l1 1-1 1M0-4l1 2-1 1M3-5l1 2-1 2M6-6l-1 2 1 2','#23536c',1.4);
  },
  seaBass(c,w){
    fill(c,'M-7-2L-5-9L-3-6L-1-11L1-6L3-11L5-6L7-9L9-4',gold);
    fish(c,w,'#bdb387','#ffe3b8','#d39865');
    for(const [x,y] of [[-5,0],[-2,-2],[1,-3],[4,-4],[5,-1],[-8,0],[2,0]])oval(c,x,y,.8,.7,'#735847');
  },
  cod(c,w){
    c.scale(1,1.2);fish(c,w,'#96a79d',pearl,'#829081');
    line(c,'M-10 0Q1-2 6-1M14 2Q15 7 18 5',ivory,1.15);
    line(c,'M-4-1L-2-3M1-3L3-5M6-3L7-4','#60746b',1.5);
  },
  clownfish(c,w){
    c.scale(.88,1.22);fish(c,w,coral,'#ffb455',ink);
    const bands='M-7-2v4M0-5Q-3 0 1 4M8-4Q5 0 9 4';
    line(c,bands,ink,4.2);line(c,bands,ivory,2.8);
  },
  parrotfish(c,w){
    c.scale(.95,1.25);fish(c,w,'#34c79d','#a5de95','#4295aa');
    line(c,'M-9-1Q4 2 7-4M6 2L9 3','#ffae8b',1.1);
    fill(c,'M13-4Q19-3 16 1L14 0L13 3L12 1Z',ivory);
  },
  lanternfish(c,w){
    fish(c,w,'#325583','#819eba','#668fc8',gold);
    for(let i=0;i<6;i++){
      oval(c,5-i*2.4,1.7-i*.3,.8,.8,'#fdff9e');
      oval(c,6-i*2.4,-1.4,.52,.52,pearl);
    }
    line(c,'M-9-2Q4-10 12-4','#95caef',.8);
  },
  tuna(c,w){
    c.save();c.translate(-12,0);c.rotate(w*.16);
    fill(c,'M-7-10Q4 0-7 10L-4 0Z',gold);c.restore();
    fill(c,'M-6-4L-3-9L0-5L0-12L5-4M-7 3L-10 6L-3 5L-4 10L3 4','#4f80ae');
    fill(c,'M-14-1Q2-13 18 0Q2 13-14 1Z',pearl);
    fill(c,'M-14-1Q2-13 18 0Q9-2-14 1','#568ed1');
    fill(c,'M7 0L-3 5L1 1Z',ink);eye(c,11,-1);
    line(c,'M-10-2l-1-1M-8-3l-1-1M-6-4l-1-1',gold,1.4);
  },
  puffer(c,w){
    c.save();c.translate(-10,0);c.rotate(w*.3);fill(c,'M0-1L-7-5V5L0 1Z',gold);c.restore();
    oval(c,0,0,12,10,'#ffca65');
    for(let i=0;i<15;i++){
      c.save();c.rotate(i*Math.PI*2/15);fill(c,'M-1-9L0-13L1-9',ivory);c.restore();
    }
    fill(c,'M-12 0Q-4 6 12 0C10 13-10 13-12 0',ivory);eye(c,7,-2);
    for(const [x,y] of [[-6,-4],[-3,-1],[0,-6],[3,-3]])oval(c,x,y,1,1,'#a16b42');
    oval(c,12,1,1.3,1.3,coral);
  },
  butterflyfish(c,w){
    c.rotate(w*.09);fill(c,'M-9-3L-16-5V5L-9 3Q2 16 14 2L18 1L16-1L13-1Q4-12-10-12Z',gold);
    line(c,'M-3-7Q5-3 0 6M2-5Q8-2 4 6',ivory,1.4);
    line(c,'M8-5L11 3',ink,3);
    oval(c,-5,-3,4.1,4.1,ivory);oval(c,-5,-3,3,3,ink);eye(c,10,-1);
  },
  sunfish(c,w){
    c.rotate(w*.13);fill(c,'M-7-5L-8-14Q-3-13 0-7M-7 5L-8 14Q-3 13 0 7','#8ba9c8');
    fill(c,'M-10-6Q9-13 13 0Q10 12-10 6L-12 3L-11 0L-12-3Z','#a0c6cc');
    fill(c,'M-9 5Q10 5 13 0Q10 12-10 6M-4 2L3 0L-4-2',pearl);
    line(c,'M-7-6L-7 6','#699ca9');eye(c,7,-2);
  },
  pipefish(c,w){
    c.rotate(.2*w);
    fill(c,'M-22 4Q-3 5-7 0Q-6 5 3-2L-1-6L5-4Q9-9 13-5L20-6L20-4L13-3Q-4 8-22 4','#a4d688');
    line(c,'M-16 4Q-4 5 8-4','#48867c');eye(c,10,-5);
  },
  ribbonfish(c,w){
    c.rotate(w*.15-.18);
    const ribbon='M-18 7C0 15 2-16 17-6';
    line(c,ribbon,'#718fb8',6);line(c,ribbon,pearl,3);line(c,ribbon,'#ffffff',1);
    fill(c,'M-17 5L-22 4L-17 10M13-6L21-3L16-8',pearl);eye(c,15,-6);
  },
  oarfish(c,w){
    c.rotate(w*.1);c.scale(.93,.93);
    line(c,'M-21 8C0 9-6-15 16-6','#f55f56',7);
    line(c,'M-21 9C0 10-6-14 16-5',pearl,5);
    line(c,'M-15 8L-9 6M-6 4L0-2M2-4L5-6','#849595',1.5);
    line(c,'M14-8Q10-15 0-14M14-9L12-14M16-7V-12',coral,1.4);eye(c,15,-6);
  },
  blueCrab(c,w){
    mirror(c,()=>{
      line(c,'M7 1L13 0L17 4M6 3L11 4L14 8M5 5L10 9','#96cde3',1.5);
      oval(c,10,9,3,2,'#79ade4');
      c.save();c.rotate(w*.14);
      fill(c,'M5 1L11-4Q10-9 15-11L14-7L19-10Q20-2 5 1','#63aff9');
      line(c,'M11-4L14-7','#bee4ff',1.2);c.restore();
    });
    fill(c,'M-12-1Q0-12 12-1L7 5L0 7L-7 5Z','#92b99a');
    line(c,'M-7 3Q0 7 7 3',ivory);eye(c,-5,-5);eye(c,5,-5);
  },
  horseshoe(c,w){
    c.rotate(w*.1-.12);
    fill(c,'M-20 0L-8-1L-2-8L2-6L6 0L2 6L-2 8L-8 1Z','#a78662');
    fill(c,'M-5-11C22-12 22 12-5 11Q3 0-5-11','#bb996b');
    line(c,'M-2-10C18-10 18 10-2 10M1-5Q13 0 1 5M-6-1L4 0L-6 1','#f2cd93');
    oval(c,6,-6,1,1,ink);oval(c,6,6,1,1,ink);
  },
  prawn(c,w){
    c.rotate(-.16);
    line(c,'M10-2Q22-8 14-10M10-2Q21-4 21 3M5 0L1 6L9 10M1 0L-4 5L0 9M-3 0L-9 5L-5 9',ivory,.85);
    c.save();c.rotate(.12*w);fill(c,'M-12 3L-16 10L-11 8L-8 10L-10 4',coral);c.restore();
    fill(c,'M-12 5Q-15-12 14-3L6 2Q-5-1-10 5',pearl);
    line(c,'M-10 1L-7 3M-7-3L-4 1M-3-4L-1 0M2-5L3 0',coral,1.3);eye(c,8,-2);
  },
  starfish(c,w){
    c.rotate(.12+w*.1);
    for(let i=0;i<5;i++){
      c.rotate(Math.PI*2/5);
      fill(c,'M-5-2Q-1-10 0-14Q3-5 5-2L0 3Z',coral);
      for(let j=0;j<3;j++)oval(c,0,-4-j*2.8,1-j*.15,1-j*.15,ivory);
    }
    oval(c,0,0,2.4,2.4,gold);
  },
  seahorse(c,w){
    line(c,'M2 7C7 14 14 11 10 5Q8 2 5 6Q4 9 8 8','#91b577',1.3);
    line(c,'M-4 4C-8 13 1 15 2 10Q2 7-1 9',gold,2.3);
    c.rotate(.12*w);
    fill(c,'M-5 8L-8 5L-7 1L-11-2L-6-4L-10-8L-5-8L-7-13L-1-10L1-14L4-10Q8-10 7-6L12-4L11-2L2-4Q-1-4 1 0Q5 6-5 8',gold);
    line(c,'M-7 0L-3 1M-7 3L-3 4M-5-3L-5-7','#bc653c',1.4);eye(c,4,-7);
  },
  seaSlug(c,w){
    c.rotate(w*.09);
    fill(c,'M-16 4Q-12-1-8 0Q-1-6 5-3Q14-7 17 4Q14 8 6 6Q5 9-2 6Q-7 8-16 4',coral);
    fill(c,'M-12 3Q-10 1-7 2Q1-5 6-1Q12-4 15 4L6 4Q3 7-1 4Q-6 6-12 3','#acb6ee');
    line(c,'M10-1L9-6M13 0L15-5M-6 2L-10-5M-6 2L-6-9M-5 2L-2-6',gold,2);
    for(let x=0;x<9;x+=3)oval(c,x,2,.7,.7,ink);
  },
  seaHare(c,w){
    c.rotate(w*.14);
    fill(c,'M-14 6Q-10-9 3-2Q10-8 14 4Q8 12-14 6','#c39edb');
    line(c,'M6-2L3-10M10-1L13-9','#dfa9dc',3);
    fill(c,'M-11 4L-15-7Q-5 4 1-8Q5 8-11 4','#9559aa');
    line(c,'M-15-7Q-5 4 1-8','#fdc9fb',1.4);eye(c,10,1);
  },
  seaAngel(c,w){
    mirror(c,()=>{
      c.save();c.rotate(w*.38);
      fill(c,'M0-2Q10-9 16-4Q8 1 7 5L0 2','#afddeb');
      line(c,'M3-3L12-5M4 0L7-2',ivory,.85);c.restore();
    });
    fill(c,'M-4-12L0-8L4-12L3-6Q9 0 0 13Q-9 0-3-6Z','#c5f4e9');
    oval(c,0,-1.5,2.5,4.5,coral);oval(c,0,9,1,2,gold);
  },
  nautilus(c,w){
    c.rotate(w*.15);
    line(c,'M5 3Q15 2 19 9M5 4L13 10M6 6L10 12M6 2L17 3',ivory,1.3);
    oval(c,-3,-1,12,11,ivory);
    c.save();c.translate(-3,-1);
    for(let i=0;i<9;i++){c.rotate(-.64);fill(c,'M11 0Q5-1 5-4L11-3','#b46440');}
    c.restore();
    line(c,'M8 3C-1 18-17 0-5-6C3-9 6 4-3 3Q-8 1-4-2','#ae5a38',1.7);eye(c,6,4);
  },
  squid(c,w){
    c.rotate(.38+w*.08);
    fill(c,'M-19 0L-7-9L-5 0L-7 9Z',coral);
    line(c,'M4-2L17-6M6-1Q17 2 20-4M4 2L18 5M5 3L13 8','#ffb49b',1.25);
    fill(c,'M-19 0Q-2-8 7-3L7 3Q-4 8-19 0','#ffb3a3');
    line(c,'M-11 0L-2-2',ivory,1.25);eye(c,5,-1.3);
  },
  cuttlefish(c,w){
    c.rotate(w*.13);
    oval(c,-14,3,7,5,ink);oval(c,-16,-3,4,4,ink);
    line(c,'M7-3L15-5L19-4M7-1L18-2M7 2L15 5L20 4M7 3L14 7','#f2c696',2);
    oval(c,-1,0,12,8,'#ebc59f');oval(c,-1,0,11,6,'#b06848');
    line(c,'M-8-3L-6 0L-8 3M-4-5L-1 0L-4 5M1-5L3 0L1 5',ivory,1.3);eye(c,7,-1);
  },
  octopus(c,w){
    mirror(c,()=>{
      c.save();c.rotate(w*.17);
      line(c,'M2 2Q16 4 17-2M3 3C10 3 11 12 16 6M3 2Q3 10 10 11M1 2Q4 9 1 12',coral,2.5);
      c.restore();
    });
    oval(c,0,-4,8,9,'#ef8067');oval(c,-2,-10,2,1,'#ffbea8');eye(c,-4,-2);eye(c,4,-2);
  },
  moonJelly(c,w){
    const r=11+w*.8;oval(c,0,0,r,r,pearl);oval(c,0,0,r-1.5,r-1.5,'#badddf');
    for(let i=0;i<4;i++){
      c.rotate(Math.PI/2);
      line(c,'M-1-2C-8-5 1-10 2-6Q3-3 1-2','#866cba',1.5);
    }
  },
  combJelly(c,w){
    c.rotate(w*.15+.4);oval(c,0,0,10,12,'#90d1df90');
    const bands=['#e8a9ef','#8ef0fc','#d5fdb1',gold,coral];
    for(let i=0;i<bands.length;i++){
      if(i===2)line(c,'M0-11V11',bands[i],1.1);
      else{
        c.save();c.scale((i-2)*.45,1);line(c,'M0-11Q21 0 0 11',bands[i],1.8);c.restore();
      }
    }
  },
  lionJelly(c,w){jelly(c,w,true);},
  jellyfish(c,w){jelly(c,w,false);},
  sailfish(c,w){
    c.save();c.translate(-13,4);c.rotate(.21*w);
    fill(c,'M2 0Q-2-6-9-9Q-4-3-4 0Q-4 3-7 8Q-1 5 2 0','#27558e');
    line(c,'M-8-8Q-2-5 1 0Q-1 5-6 7',gold,1.3);c.restore();
    // The tall sail flexes along its base, independently of the forked tail.
    c.save();c.scale(1,1+.06*w);
    const sail='M-12 3L-14-4Q-12-4-12-7Q-9-6-9-10Q-6-9-5-12Q-2-10 0-13Q4-10 5 0Z';
    fill(c,sail,'#2466ac');line(c,sail,gold,1.2);
    fill(c,'M-12-6L-7 2L-9 2ZM-9-9L-3 1H-5ZM-5-11L0 0H-2ZM0-12L3 0H1Z',gold);
    c.restore();
    fill(c,'M-15 4Q-2-5 10 0L22-2L11 1Q6 9-15 5Z','#58b9da');
    fill(c,'M-14 5Q-6 3 10 1Q5 8-14 5','#e1f4ef');
    line(c,'M-13 4Q-2-4 10 0L22-2','#9eddf6',.85);
    line(c,'M-8 3L-9 2M-5 2L-6 1M-2 1L-3 0M6 0Q4 2 6 4','#225085',1);
    fill(c,'M4 2Q-1 3-7 10Q0 8 4 2M-6 5L-11 8L-9 5','#27558e');
    line(c,'M3 3L-5 9',gold,.85);eye(c,7.7,.7,gold);
  },
  hatchetfish(c,w,t){
    c.save();c.translate(-12,-1);c.rotate(.19*w);
    fill(c,'M1 0L-7-6L-6 0L-8 6Q-2 5 1 0','#7cabdb');
    line(c,'M-7-6L0 0L-7 5','#aaeaf3');c.restore();
    fill(c,'M-7-3L-10-11L-5-8L-4-11L1-4M-10 1L-10 6L-3 4','#85b4de');
    fill(c,'M-14-2L1-7Q9-10 16-7L14 2Q10 11-2 10L-5 2L-14 0Z','#abbfe1');
    fill(c,'M-13-1L0-5L-3 0L7-4L3 4L13 0Q10 7-1 8L-3 1Z','#e5f4f4');
    fill(c,'M-9-2L2-8L10-9L5-5M6 0L-4 4L1 0Z','#5275ac');
    line(c,'M13-4L16-7M7-1Q5 1 7 4','#345577',1.2);
    oval(c,9,-5,4.1,4.7,ink);oval(c,9,-5.5,3.3,3.4,'#8bf5ed');
    oval(c,9.2,-6.4,2.5,2.3,'#132e50');oval(c,10,-7.2,.86,.86,'white');
    line(c,'M-3 8Q7 11 13 3','#315382',3.3);
    for(const [x,y] of [[-2,8.3],[1,8.6],[4,8.4],[7,7.6],[9.7,6.2],[12,4.1]]){
      const pulse=Math.sin(t*3-x*.5);
      oval(c,x,y,2.1+.5*pulse,2.5+.6*pulse,'#52fcff54');
      oval(c,x,y,1+.17*pulse,1.1+.17*pulse,'#ecfffa');
    }
  },
  seaKite(c,w){
    c.save();c.translate(0,5);c.rotate(.12*w);
    line(c,'M0-2C0 10 10 9 16 4','#b0e8fa',.95);c.restore();
    mirror(c,()=>{
      c.save();c.rotate(.1*w);c.scale(1+.05*w,1);
      fill(c,'M0-10Q7-10 21-3Q16-2 11 3L2 7L0 5Z','#2962a1');
      fill(c,'M1-10Q7-10 21-3Q10-6 3-6Z','#5dbed9');
      line(c,'M2 7L11 3Q16-2 21-3','#a6f1ed',1.25);
      for(const [x,y,r] of [[4,-5,.9],[7,-6,.65],[10,-5,1],[14,-4,.7],[6,-2,1.1],[9,-1,.7],[12,-2,.85],[5,2,.8],[8,3,.6]])
        oval(c,x,y,r,r,'#fffceb');
      c.restore();
    });
    fill(c,'M0-13Q4-13 4-8L2 4L0 8L-2 4L-4-8Q-4-13 0-13','#376da5');
    line(c,'M-3-11Q0-14 3-11M0-6V3','#77cfdd',1.4);
    mirror(c,()=>{eye(c,3,-8,'#a8f4f5');oval(c,2,-3,.7,.7,ivory);});
  },
  starShrimp(c,w,t){
    c.save();c.translate(9,-4);c.rotate(w*.12);
    line(c,'M0 0C10-2 17-12 3-9M0 1Q14 0 11 10','#ffe8a2',.85);c.restore();
    line(c,'M7-2L11 2L8 6M3-2L7 3L4 7M0-2L3 3L0 6M-4-1L-2 3L-5 5','#ffca74',1);
    c.save();c.translate(-10,8);c.rotate(.2*w);
    fill(c,'M-1 0Q2-2 8-1L5 2L8 5Q2 6-1 0','#ff8956');
    line(c,'M0 0L6 2','#fff1a2');c.restore();
    const shell='M15-7L10-3Q6 1-3-1Q-12 0-9 9Q-18 6-14-4Q-9-14 7-8L10-9L10-7Z';
    line(c,shell,'#ff993f3d',3);fill(c,shell,'#ff8844c9');line(c,shell,'#ffc95f',1.1);
    line(c,'M1-9Q-2-5 0-1M-5-10Q-7-5-4-1M-11-7Q-11-3-7 0M-14-3Q-13 0-9 2M-14 3L-9 5','#ffecaa',1.1);
    eye(c,8,-4.8,gold);
    for(const [x,y] of [[-12,2],[-8,-5],[-2,-6],[4,-4],[14,4],[-16,-9]]){
      const r=1+.28*Math.sin(t*3+x);
      oval(c,x,y,r*2.4,r*2.4,'#ffdc4d55');
      c.save();c.translate(x,y);c.scale(r,r);
      fill(c,'M0-2L.5-.5L1.8 0L.5 .5L0 2L-.5 .5L-1.8 0L-.5-.5Z','#ffffdc');c.restore();
    }
  },
};

export function drawWildlife(c:Pen,kind:Species,seconds:number,wave:number){
  animals[kind](c,wave,seconds);
}

// Keep the dive in the renderer. The notebook and lookout always use the
// encounter's original coordinates, even when the boat passes right over it.
export function createSwimmingWildlife(){
  const diveStart=76,submerged=38,clearance=28;
  const sides=new WeakMap<PassageEvent,Point>();
  // Tint the whole animal at once so its eyes, fins and body stay opaque
  // relative to each other. Reuse the same small surface for every species.
  const layer=document.createElement('canvas');
  layer.width=224;layer.height=160;
  const sprite=layer.getContext('2d')!;
  sprite.setTransform(4,0,0,4,112,80);
  sprite.lineJoin=sprite.lineCap='round';
  return function(c:Pen,event:PassageEvent & {kind:Species},s:Ship,gap:number,seconds:number):Point{
    const {kind,point:[x,y]}=event,wave=Math.sin(seconds*2+x);
    if(gap>=diveStart){
      sides.delete(event);
      c.save();c.translate(x,y+wave*1.3);drawWildlife(c,kind,seconds,wave);c.restore();
      return event.point;
    }
    // Pick the nearer side of the course just once. Small helm corrections
    // mustn't flip a submerged animal from port to starboard.
    const dx=x-s.point[0],dy=y-s.point[1];
    let side=sides.get(event);
    if(!side){
      const v=s.voyage.velocity;
      const course=v&&Math.hypot(...v)>.1?Math.atan2(v[1],v[0]):s.heading;
      const nx=-Math.sin(course),ny=Math.cos(course);
      side=dx*nx+dy*ny<0?[-nx,-ny]:[nx,ny];
      sides.set(event,side);
    }
    const t=Math.min(1,(diveStart-gap)/(diveStart-submerged)),depth=t*t*(3-2*t);
    const lateral=dx*side[0]+dy*side[1];
    // If the ship turns into the escape path, rotate that path just enough
    // to keep the silhouette clear. Allow 6 units of drift at the center
    // so a straight pass doesn't swing the animal around the bow.
    const drift=6;
    if(lateral < -drift){
      const turn=dx*side[1]-dy*side[0]<0?-1:1;
      const angle=Math.atan2(dy,dx)+turn*Math.acos(-drift/gap);
      side=[Math.cos(angle),Math.sin(angle)];
      sides.set(event,side);
    }
    const slip=depth*Math.max(0,clearance-Math.max(0,lateral));
    const center:Point=[x+side[0]*slip,y+side[1]*slip];
    sprite.clearRect(-28,-20,56,40);
    sprite.save();drawWildlife(sprite,kind,seconds,wave);sprite.restore();
    sprite.save();sprite.globalCompositeOperation='source-atop';
    sprite.globalAlpha=.48*depth;sprite.fillStyle='#2695aa';sprite.fillRect(-28,-20,56,40);sprite.restore();
    c.save();c.translate(...center);
    c.save();c.translate(0,wave*(1.3-depth));
    c.scale(1-.2*depth,1-.28*depth);
    c.globalAlpha*=1-.32*depth;c.drawImage(layer,-28,-20,56,40);c.restore();
    // Broken ripples cross the silhouette, with small bubbles on the surface.
    c.globalAlpha*=depth;
    const swell=Math.sin(seconds*3+x+y);
    c.save();c.scale(1+.09*swell,1+.12*swell);
    line(c,'M-20 0Q-17-6-4-6M11-5Q17-4 20-1M16 4Q7 8-8 6M-16 4L-19 2','#c6f5e9aa',.85);
    c.restore();
    line(c,'M-10 0Q-4-1 1 0T10 0','#b6efe481',.8);
    oval(c,7,-8-wave,1,1,pearl);oval(c,10,-11-swell,.65,.65,pearl);
    c.restore();
    return center;
  };
}
