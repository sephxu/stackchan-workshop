const clamp=value=>Math.max(-1,Math.min(1,Number.isFinite(value)?value:0));
export function createGazeController({settleMs=85}={}){
  let x=0,y=0,targetX=0,targetY=0,active=false,lastTime;
  return {
    setTarget(nextX,nextY,isActive=true){targetX=clamp(nextX);targetY=clamp(nextY);active=isActive;},
    sample(time){
      const dt=lastTime===undefined?50:Math.max(0,Math.min(150,time-lastTime));lastTime=time;
      const alpha=1-Math.exp(-dt/settleMs);
      x+=(targetX-x)*alpha;y+=(targetY-y)*alpha;
      if(Math.abs(targetX-x)<.0005)x=targetX;if(Math.abs(targetY-y)<.0005)y=targetY;
      return {x,y,active};
    },
  };
}
