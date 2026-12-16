import { button, el, write } from '../world/dom.ts';

const periods={low:1150,critical:760};
type Level=keyof typeof periods;
const muteKey='fog-harbor-heartbeat-muted';

// One looping cycle, with a low thump followed by a softer, higher reply.
// The quiet tail is part of the buffer so no timers run between beats.
function heartbeat(audio:AudioContext,period:number){
  const rate=audio.sampleRate;
  const buffer=audio.createBuffer(1,Math.round(period*rate/1000),rate);
  const samples=buffer.getChannelData(0);
  for(const [offset,hz,volume] of [[.045,65,.24],[.255,83,.16]]){
    const start=Math.round(offset*samples.length);
    for(let i=0;i<rate*.16;i++){
      const t=i/rate;
      const phase=2*Math.PI*(hz*t-95*t*t);
      const envelope=Math.sin(Math.PI*t/.16)*Math.exp(-29*t);
      samples[start+i]+=volume*envelope*(Math.sin(phase)+.32*Math.sin(2*phase)+.12*Math.sin(3*phase));
    }
  }
  const source=audio.createBufferSource();
  source.buffer=buffer;source.loop=true;
  source.connect(audio.destination);
  source.start();
  return source;
}

export function createSupplyWarning(scene:HTMLElement,storage?:Storage){
  const panel=el('supply-warning'),pulse=el('supply-pulse'),sound=button('supply-sound');
  const heart=panel.querySelector('svg')!;
  let level:Level|undefined,muted=false;
  let audio:AudioContext|undefined,loop:AudioBufferSourceNode|undefined;
  try{muted=storage?.getItem(muteKey)==='true';}catch{ /* Use the session preference. */ }
  sound.hidden=typeof AudioContext==='undefined';

  function syncBeat(){
    if(level){
      for(const node of [pulse,heart]){
        for(const animation of node.getAnimations())animation.currentTime=0;
      }
    }
    sound.setAttribute('aria-pressed',String(!muted));
    write('supply-sound',muted?'心跳音 关':'心跳音 开');
    loop?.stop();loop?.disconnect();loop=undefined;
    if(!level||muted||sound.hidden){
      void audio?.suspend().catch(()=>{});
      return;
    }
    try{
      audio??=new AudioContext();
      void audio.resume().catch(()=>{});
      loop=heartbeat(audio,periods[level]);
    }catch{
      // The warning and the countdown also work without an audio device.
      sound.hidden=true;
    }
  }
  sound.onclick=()=>{
    muted=!muted;
    try{storage?.setItem(muteKey,String(muted));}catch{ /* Keep this setting in memory. */ }
    syncBeat();
  };

  function clear(){
    if(!level)return;
    level=undefined;
    panel.hidden=pulse.hidden=true;
    delete scene.dataset.supplyWarning;
    scene.style.removeProperty('--beat-period');
    syncBeat();
  }
  function show(supplies:number,seconds:number,help:string){
    write('supply-time','约 '+Math.ceil(seconds)+' 秒');
    write('supply-help',help);
    const next=supplies<=3?'critical':'low';
    if(level===next)return;
    level=next;
    scene.dataset.supplyWarning=level;
    scene.style.setProperty('--beat-period',periods[level]+'ms');
    write('supply-level',level==='critical'?'补给告急':'补给偏低');
    panel.hidden=pulse.hidden=false;
    syncBeat();
  }
  return {show,clear};
}
