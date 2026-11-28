import Timer from 'timer';
import Time from 'time';
import {createStateMachine} from 'workshop-state';
import {createKunkunFace} from 'kunkun-face';
import {createGazeController} from 'gaze-controller';
import {announceWorkshopMod} from 'mod-metadata';
let timer;
export function onLaunch(){return true;}
export function onClose(){if(timer!==undefined){Timer.clear(timer);timer=undefined;}}
export function onContextCreated(robot){
  announceWorkshopMod('困困鱼');
  const clock=()=>typeof Time.ticks==='number'?Time.ticks:Date.now(),started=clock(),now=()=>Math.max(0,clock()-started);
  const gaze=createGazeController();
  const machine=createStateMachine({idleMs:15000,onChange:record=>trace('[workshop] '+JSON.stringify({...record,character:'kunkun'})+'\n')});
  const send=event=>machine.send(event,now());
  const face=createKunkunFace(()=>send('tap'),(x,y,active)=>{gaze.setTarget(x,y,active);if(active)machine.activity(now());});
  robot.ui.setFace(face.view);robot.ui.setFaceMotionEnabled?.(false);robot.face.setColor('secondary',255,255,255);
  for(const [name,event] of [['a','pet'],['b','shake'],['c','sleep']]){const input=robot.input.button?.[name];if(input)input.onEvent=e=>{if(e.pressed)send(event);};}
  if(robot.input.touchPanel)robot.input.touchPanel.onEvent=e=>{if(['press','forwardSwipe','backwardSwipe'].includes(e.gesture))send('pet');};
  if(robot.input.imu){robot.input.imu.onEvent=e=>{if(e.motion==='shake')send('shake');};robot.input.imu.start?.();}
  // The deployed WASM Host throws in Piu when this multi-layer face is combined
  // with four extra drawer entries. Keep native touch/sensor and A/B/C inputs.
  let lastPose=-1000,lastTrace=-1000;
  timer=Timer.repeat(()=>{
    const time=now();machine.tick(time);const state=machine.state,age=time-machine.enteredAt,looking=gaze.sample(time);face.render(state,time,age,looking);
    if(time-lastPose>=450){lastPose=time;const y=state==='disturbed'?Math.sin(age/180)*.10:state==='idle'?looking.x*.04:0,p=state==='happy'?Math.sin(age/300)*.05:state==='sleepy'?.05:0;robot.motion.setPose({rotation:{y,p,r:0}},.4).catch(e=>trace('[workshop-motion] '+e+'\n'));}
    if(time-lastTrace>=100){lastTrace=time;trace('[workshop-tick] '+JSON.stringify({state,time,lastActivity:machine.lastActivity,gaze:looking})+'\n');}
  },80);
  send('reset');face.render('idle',0,0);
}
