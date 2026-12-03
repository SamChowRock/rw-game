import type { Difficulty } from './game.ts';

export const conditions={
  clear:{name:'晴天',wind:'微风',force:.08,windSpeed:[2,10]},
  overcast:{name:'阴天',wind:'强风',force:.53,windSpeed:[11,20]},
  storm:{name:'暴雨',wind:'烈风',force:1,windSpeed:[28,28]}
} as const;
export type Weather=keyof typeof conditions;
// Cumulative thresholds at each independent weather roll.
const weights:Record<Difficulty,readonly [number,number]>={easy:[.73,.97],normal:[.50,.83],hard:[.25,.65]};
export function rollWeather(difficulty:Difficulty,roll:number):Weather {
  const [clear,overcast]=weights[difficulty];
  return roll<clear?'clear':roll<overcast?'overcast':'storm';
}
type Front={from:number; until:number; type:Weather};
const forecasts=new Map<string,Front[]>();
export function weatherAt(seed:number,level:number,reach:number,difficulty:Difficulty,f:number):Front {
  const key=[seed,level,reach,difficulty].join('/');
  let fronts=forecasts.get(key);
  if (!fronts) {
    let random=(seed ^ Math.imul(level,0x9e3779b1) ^ Math.imul(reach+1,0x85ebca77))>>>0;
    function draw() {
      random=(random+0x6d2b79f5)>>>0;
      let n=Math.imul(random^random>>>15,1|random);
      n^=n+Math.imul(n^n>>>7,61|n);
      return ((n^n>>>14)>>>0)/4294967296;
    }
    fronts=[];
    let until=0;
    while (until<1) {
      const from=until;
      until+=.16+.15*draw();
      fronts.push({from,until:Math.min(1,until),type:rollWeather(difficulty,draw())});
    }
    if (forecasts.size>=128) forecasts.delete(forecasts.keys().next().value!);
    forecasts.set(key,fronts);
  }
  return fronts.find(front=>front.until>f+1e-10) ?? fronts[fronts.length-1];
}
export function voyageSeed() {
  return crypto.getRandomValues(new Uint32Array(1))[0] || 1;
}
