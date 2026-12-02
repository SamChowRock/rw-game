import { worldSize, type survey, type Point } from '../game/waters.ts';

export type View = {x:number; y:number; width:number; height:number};
const clamp=(x:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,x));

// Longitude always follows the voyage clock. Only the cross-course framing
// follows the hull, so the distant bank stays off screen in open water.
export function courseCamera(track:ReturnType<typeof survey>) {
  return (progress:number,aspect:number,ship=track.position(progress),previous?:View):View=>{
    const center=track.position(progress);
    const height=Math.min(worldSize.height,worldSize.width/aspect,Math.max(460,335/aspect));
    const width=height*aspect;
    const focusY=previous ? previous.y+previous.height/2 : center[1];
    return {x:clamp(center[0]-.42*width,0,worldSize.width-width),
      y:clamp(clamp(focusY,ship[1]-height*.22,ship[1]+height*.22)-height*.5,0,worldSize.height-height),width,height};
  };
}

// Project a chart drag onto the actual cross-section, including asymmetric banks.
export function helmAt(point:Point, center:Point, port:Point, starboard:Point) {
  const dx=starboard[0]-port[0], dy=starboard[1]-port[1], span=Math.hypot(dx,dy);
  if (span<1) return null;
  const offset=((point[0]-center[0])*dx+(point[1]-center[1])*dy)/span;
  const bank=offset<0 ? port : starboard;
  const distance=Math.hypot(bank[0]-center[0],bank[1]-center[1]);
  return distance<.5 ? 0 : clamp(offset/distance,-1,1);
}
