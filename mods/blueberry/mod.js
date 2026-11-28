import Timer from 'timer';
import Time from 'time';
import {createStateMachine} from 'workshop-state';
import {createGazeController} from 'gaze-controller';
import {createBlueberryFace} from 'blueberry-face';
import {announceWorkshopMod} from 'mod-metadata';
let timer;
export function onLaunch(){return true;}
export function onClose(){if(timer!==undefined){Timer.clear(timer);timer=undefined;}}
export function onContextCreated(robot){
  announceWorkshopMod('蓝莓');
  const clock=()=>typeof Time.ticks==='number'?Time.ticks:Date.now(),started=clock(),now=()=>Math.max(0,clock()-started);
  const gaze=createGazeController(),machine=createStateMachine({onChange:record=>trace('[workshop] '+JSON.stringify({...record,character:'blueberry'})+'\n')});
  const send=event=>machine.send(event,now());
  const face=createBlueberryFace(()=>send('tap'),(x,y,active)=>{gaze.setTarget(x,y,active);if(active)machine.activity(now());});
  robot.ui.setFace(face.view);robot.ui.setFaceMotionEnabled?.(false);robot.face.setColor('secondary',255,255,255);
  for(const [name,event]of[['a','pet'],['b','shake'],['c','sleep']]){const input=robot.input.button?.[name];if(input)input.onEvent=e=>{if(e.pressed)send(event);};}
  if(robot.input.touchPanel)robot.input.touchPanel.onEvent=e=>{if(['press','forwardSwipe','backwardSwipe'].includes(e.gesture))send('pet');};
  if(robot.input.imu){robot.input.imu.onEvent=e=>{if(e.motion==='shake')send('shake');};robot.input.imu.start?.();}
  let lastTrace=-1000;
  timer=Timer.repeat(()=>{const time=now();machine.tick(time);const looking=gaze.sample(time);face.render(machine.state,time,time-machine.enteredAt,looking);if(time-lastTrace>=100){lastTrace=time;trace('[workshop-tick] '+JSON.stringify({state:machine.state,time,lastActivity:machine.lastActivity,gaze:looking})+'\n');}},50);
  send('reset');face.render('idle',0,0);
}
