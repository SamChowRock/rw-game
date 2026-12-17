import { button } from '../world/dom.ts';
import { activeSeaMonster, recentSurfacing } from '../world/sea-monster.ts';
import type { Ship } from '../world/types.ts';

const muteKey='fog-harbor-whale-muted';

// A falling call and a shorter rising answer. A delayed, softer copy trails
// each note. All voices follow the same continuous phase curve to avoid clicks.
function voice(audio:AudioContext,answer:boolean){
  const rate=audio.sampleRate,duration=answer?1.18:1.72,echo=Math.round(.21*rate);
  const buffer=audio.createBuffer(1,Math.ceil(rate*duration)+echo,rate);
  const wave=buffer.getChannelData(0);
  const tau=2*Math.PI;
  let phase=0;
  for(let i=0;i<wave.length-echo;i++){
    const t=i/rate,p=t/duration;
    const glide=.5-.5*Math.cos(p*Math.PI);
    const pitch=answer?197+121*glide:267-117*glide;
    const hz=pitch+24*Math.sin(tau*p)+4*Math.sin(4.6*tau*t);
    phase+=tau*hz/rate;
    const envelope=.105*Math.sin(Math.PI*p)**2;
    const sample=envelope*(Math.sin(phase)+.26*Math.sin(phase*2)+.1*Math.sin(phase*3));
    wave[i]+=sample;
    wave[i+echo]+=.21*sample;
  }
  return buffer;
}

export function createWhaleSong(storage?:Storage){
  const sound=button('whale-sound');
  let audio:AudioContext|undefined,playing:AudioBufferSourceNode|undefined;
  let muted=false,heard:object|undefined;
  try{muted=storage?.getItem(muteKey)==='true';}catch{ /* Session only. */ }
  sound.hidden=typeof AudioContext!=='function';
  sound.setAttribute('aria-label','鲸歌音');
  function stop(){
    if(!playing)return;
    playing.onended=null;
    playing.stop();
    playing.disconnect();
    playing=undefined;
    void audio?.suspend().catch(()=>{});
  }
  function sync(){
    sound.setAttribute('aria-pressed',String(!muted));
    sound.textContent=muted?'鲸歌音 关':'鲸歌音 开';
    if(muted)stop();
  }
  sound.onclick=()=>{
    muted=!muted;
    try{storage?.setItem(muteKey,String(muted));}catch{ /* Session only. */ }
    sync();
  };
  sync();

  return (s?:Ship)=>{
    const event=s&&(activeSeaMonster(s)??recentSurfacing(s));
    if(event?.kind!=='whale'){stop();return;}
    // Keep the identity through pauses so resuming never replays a cue.
    if(event===heard)return;
    heard=event;
    if(muted||sound.hidden)return;
    stop();
    try{
      audio??=new AudioContext();
      const source=audio.createBufferSource();
      source.buffer=voice(audio,'at' in event);
      source.connect(audio.destination);
      source.onended=()=>{
        source.disconnect();playing=undefined;
        void audio?.suspend().catch(()=>{});
      };
      source.start();
      playing=source;
      void audio.resume().catch(()=>{
        if(playing===source){stop();sound.hidden=true;}
      });
    }catch{
      // The whale, its guidance and the chart reward also work without audio.
      sound.hidden=true;
    }
  };
}
