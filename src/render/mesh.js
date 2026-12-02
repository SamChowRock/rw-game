// Interleaved logical positions and premultiplied RGBA. All primitives become
// triangles here, preserving painter's order across fills, strokes and gradients.
const EPSILON = 1e-8;
const colors = new Map();
function rgba(css) {
  let result = colors.get(css);
  if (result) return result;
  let hex = css.slice(1);
  if (hex.length === 3) hex = [...hex].map(c => c + c).join('');
  if (hex.length === 6) hex += 'ff';
  if (!/^[\da-f]{8}$/i.test(hex)) throw new Error('Unsupported color: ' + css);
  const n = parseInt(hex, 16);
  result = [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].map(v => v / 255);
  colors.set(css, result);
  return result;
}
const same = (a, b) => Math.abs(a[0]-b[0]) + Math.abs(a[1]-b[1]) < EPSILON;
const cross = (a,b,c) => (b[0]-a[0])*(c[1]-a[1]) - (b[1]-a[1])*(c[0]-a[0]);
function clean(points, closed) {
  const path = points.filter((p,i) => i === 0 || !same(p,points[i-1]));
  if (closed && path.length > 1 && same(path[0],path.at(-1))) path.pop();
  return path;
}

// Ear clipping for simple outlines in either winding, retaining concave bays.
function triangulate(points) {
  const ring = clean(points,true);
  for (let i=ring.length-1; i>=0 && ring.length>2; i--) {
    if (Math.abs(cross(ring[(i+ring.length-1)%ring.length],ring[i],ring[(i+1)%ring.length])) < EPSILON)
      ring.splice(i,1);
  }
  const area2 = ring.reduce((sum,p,i) => {
    const q=ring[(i+1)%ring.length];
    return sum+p[0]*q[1]-p[1]*q[0];
  },0);
  if (Math.abs(area2)<EPSILON) return [];
  if (area2<0) ring.reverse();
  const triangles=[];
  while (ring.length>3) {
    const ear=ring.findIndex((b,i) => {
      const a=ring[(i+ring.length-1)%ring.length], c=ring[(i+1)%ring.length];
      return cross(a,b,c)>EPSILON && !ring.some(p => p!==a && p!==b && p!==c &&
        cross(a,b,p)>=-EPSILON && cross(b,c,p)>=-EPSILON && cross(c,a,p)>=-EPSILON);
    });
    if (ear<0) throw new Error('Cannot triangulate a non-simple harbor outline');
    triangles.push(ring[(ear+ring.length-1)%ring.length],ring[ear],ring[(ear+1)%ring.length]);
    ring.splice(ear,1);
  }
  return triangles.concat(ring);
}

// Advance the same dash cursor across all edges. A dash that straddles the
// closing seam is one joined stroke, so there are no artificial end caps.
function dashedPaths(path,pattern,closed) {
  if (pattern.length%2) pattern=pattern.concat(pattern);
  if (pattern.some(n=>n<0 || !Number.isFinite(n))) throw new RangeError('Invalid dash length');
  if (!pattern.some(n=>n>EPSILON)) return [{path,closed}];
  const pieces=[];
  let k=0, remaining=pattern[0], piece=[];
  for (let i=0;i<path.length-(closed?0:1);i++) {
    const a=path[i], b=path[(i+1)%path.length];
    const dx=b[0]-a[0], dy=b[1]-a[1], length=Math.hypot(dx,dy);
    let pos=0;
    while (pos<length-EPSILON) {
      while (remaining<=EPSILON) {
        if (piece.length) { pieces.push(piece); piece=[]; }
        k=(k+1)%pattern.length;
        remaining=pattern[k];
      }
      const end=Math.min(length,pos+remaining);
      if (!(k%2)) {
        if (!piece.length) piece.push([a[0]+dx*pos/length,a[1]+dy*pos/length]);
        piece.push([a[0]+dx*end/length,a[1]+dy*end/length]);
      }
      remaining-=end-pos;
      pos=end;
    }
  }
  if (piece.length) pieces.push(piece);
  const first=pieces[0], last=pieces.at(-1);
  if (closed && first && same(first[0],last.at(-1))) {
    if (first===last) return [{path:clean(first,true),closed:true}];
    pieces[0]=pieces.pop().concat(first.slice(1));
  }
  return pieces.map(points=>({path:points,closed:false}));
}

export class Mesh {
  constructor() {
    this.data=new Float32Array(1536);
    this.length=0;
    this.matrix=[1,0,0,1,0,0];
    this.stack=[];
    this.opacity=1;
  }
  save() { this.stack.push([this.matrix.slice(),this.opacity]); }
  restore() {
    if (this.stack.length) [this.matrix,this.opacity]=this.stack.pop();
  }
  translate(x,y) {
    const m=this.matrix;
    m[4]+=m[0]*x+m[2]*y;
    m[5]+=m[1]*x+m[3]*y;
  }
  rotate(angle) {
    const [a,b,c,d,e,f]=this.matrix, cs=Math.cos(angle), sn=Math.sin(angle);
    this.matrix=[a*cs+c*sn,b*cs+d*sn,c*cs-a*sn,d*cs-b*sn,e,f];
  }
  scale(x,y=x) {
    const m=this.matrix;
    m[0]*=x; m[1]*=x; m[2]*=y; m[3]*=y;
  }
  vertex([x,y],color) {
    if (this.length+6>this.data.length) {
      const larger=new Float32Array(this.data.length*2);
      larger.set(this.data);
      this.data=larger;
    }
    const m=this.matrix, a=color[3]*this.opacity, out=this.data;
    let i=this.length;
    out[i++]=m[0]*x+m[2]*y+m[4];
    out[i++]=m[1]*x+m[3]*y+m[5];
    out[i++]=color[0]*a; out[i++]=color[1]*a; out[i++]=color[2]*a; out[i++]=a;
    this.length=i;
  }
  triangleColors(points,colors) {
    for (let i=0;i<3;i++) this.vertex(points[i],rgba(colors[i]));
  }
  polygon(points,color) {
    const tint=rgba(color);
    for (const p of triangulate(points)) this.vertex(p,tint);
  }
  rect(x,y,w,h,color) {
    const a=[x,y],b=[x+w,y],c=[x+w,y+h],d=[x,y+h], tint=rgba(color);
    for (const p of [a,b,c,a,c,d]) this.vertex(p,tint);
  }
  line(points,color,width=1,dash=[],closed=false) {
    const base=clean(points,closed);
    if (base.length<2 || width<=0) return;
    const tint=rgba(color), half=width/2;
    for (const part of dashedPaths(base,dash,closed)) {
      const path=part.path, count=path.length, edges=part.closed?count:count-1;
      const normals=[];
      for (let i=0;i<edges;i++) {
        const a=path[i], b=path[(i+1)%count];
        const dx=b[0]-a[0], dy=b[1]-a[1], length=Math.hypot(dx,dy);
        normals.push([-dy/length,dx/length]);
      }
      // Coastline bands are opaque closed paths with round joins in the chart.
      // Overlapping segment interiors have identical colors. Filling only the
      // exterior arc avoids long miter spikes on narrow headlands.
      if (part.closed && tint[3] * this.opacity === 1) {
        for (let i=0;i<edges;i++) {
          const a=path[i], b=path[(i+1)%count], [nx,ny]=normals[i];
          const left=[a[0]+nx*half,a[1]+ny*half], right=[a[0]-nx*half,a[1]-ny*half];
          const endLeft=[b[0]+nx*half,b[1]+ny*half], endRight=[b[0]-nx*half,b[1]-ny*half];
          for (const p of [left,right,endLeft,endLeft,right,endRight]) this.vertex(p,tint);
          const [qx,qy]=normals[(i+1)%count];
          const turn=Math.atan2(nx*qy-ny*qx,nx*qx+ny*qy);
          const start=Math.atan2(ny,nx)+(turn>0 ? Math.PI : 0);
          const steps=Math.ceil(Math.abs(turn)*Math.sqrt(half/1.44));
          let prev=turn>0 ? endRight : endLeft;
          for (let j=1;j<=steps;j++) {
            const angle=start+turn*j/steps;
            const next=[b[0]+half*Math.cos(angle),b[1]+half*Math.sin(angle)];
            this.vertex(b,tint); this.vertex(prev,tint); this.vertex(next,tint);
            prev=next;
          }
        }
        continue;
      }
      // Adjacent quads use identical edge vertices at a join, including the seam.
      const sides=path.map(([x,y],i)=>{
        const prev=normals[(i+edges-1)%edges], next=normals[i%edges];
        let [nx,ny]=next;
        if (!part.closed && i===count-1) [nx,ny]=prev;
        else if (part.closed || i>0) {
          nx=prev[0]+next[0]; ny=prev[1]+next[1];
          const denominator=nx*next[0]+ny*next[1];
          if (denominator>EPSILON) {
            const k=Math.min(1/denominator,4/Math.hypot(nx,ny));
            nx*=k; ny*=k;
          } else [nx,ny]=next;
        }
        return [[x+nx*half,y+ny*half],[x-nx*half,y-ny*half]];
      });
      for (let i=0;i<edges;i++) {
        const [a,b]=sides[i],[c,d]=sides[(i+1)%count];
        for (const p of [a,b,c,c,b,d]) this.vertex(p,tint);
      }
    }
  }
  circle(x,y,r,color,filled=false,width=1.25,dash=[]) {
    if (r<=0) return;
    const n=Math.max(12,Math.ceil(Math.PI*Math.sqrt(r/0.18)));
    const points=Array.from({length:n},(_,i)=>{
      const a=2*Math.PI*i/n;
      return [x+r*Math.cos(a),y+r*Math.sin(a)];
    });
    if (!filled) { this.line(points,color,width,dash,true); return; }
    const tint=rgba(color), center=[x,y];
    for (let i=0;i<n;i++) {
      this.vertex(center,tint); this.vertex(points[i],tint); this.vertex(points[(i+1)%n],tint);
    }
  }
}
