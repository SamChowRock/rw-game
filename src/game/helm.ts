// Screen bearings increase clockwise from east. Inputs set a target, with a
// bounded turn rate and water resistance when the helm is released.
export const maxYawRate=Math.PI*.4;
const responseSeconds=.18;
export const wrapBearing=(angle:number)=>Math.atan2(Math.sin(angle),Math.cos(angle));

export function turnHull(angle:number,yaw:number,target:number|null,ms:number) {
  const gap=target===null ? 0 : wrapBearing(target-angle);
  const wanted=Math.max(-maxYawRate,Math.min(maxYawRate,3*gap));
  const seconds=ms/1000;
  const response=-Math.expm1(-seconds/responseSeconds);
  const rotation=wanted*seconds+(yaw-wanted)*responseSeconds*response;
  const rate=yaw+(wanted-yaw)*response;
  if (target!==null && (Math.abs(gap)<1e-9 || gap*(gap-rotation)<0 || Math.abs(gap)<.0001 && Math.abs(rate)<.002))
    return {angle:target,yaw:0};
  return {angle:wrapBearing(angle+rotation),yaw:Math.abs(rate)<1e-7 ? 0 : rate};
}
