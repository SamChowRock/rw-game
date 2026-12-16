const paintInterval=1000/30;

export function createFrameClock(start:number){
  let previous=start,nextPaint=start;
  return {
    // A pointer event can advance to performance.now() just before an older frame timestamp arrives.
    advance(now:number){
      if(now<=previous)return 0;
      const dt=now-previous;
      previous=now;
      return dt;
    },
    paintDue(now:number){
      // Keep the cadence across rounded 33.3 ms timestamps. Skip missed paints after a long pause.
      const late=now+.5-nextPaint;
      if(late<0)return false;
      nextPaint+=(Math.floor(late/paintInterval)+1)*paintInterval;
      return true;
    },
  };
}
