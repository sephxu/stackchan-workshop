import {Container,Skin} from 'piu/MC';
import {Shape} from 'piu/shape';
import {Outline} from 'commodetto/outline';
import {grokFrame,eyeContour} from 'grok-geometry';
const skins={idle:new Skin({fill:'#3455dd'}),happy:new Skin({fill:'#8755cc'}),disturbed:new Skin({fill:'#d67d78'}),sleepy:new Skin({fill:'#7b8cb7'})},white=new Skin({fill:'#ffffff'});
function outline(contour){const path=new Outline.FreeTypePath();for(const [op,...p]of contour){if(op==='M')path.beginSubpath(...p);else if(op==='L')path.lineTo(...p);else if(op==='C')path.cubicTo(...p);else path.endSubpath();}return Outline.fill(path);}
export function createBlueberryFace(onTap,onGaze){
  const parts=[skins.idle,white,white,white].map(skin=>new Shape(null,{left:0,top:0,width:320,height:240,skin}));
  const view=new Container(null,{left:0,top:0,width:320,height:240,active:true,skin:white,contents:parts,Behavior:class extends Behavior{
    get preservePositionOnSwap(){return false;}
    onTouchBegan(content,id,x,y,ticks){content.captureTouch(id,x,y,ticks);onGaze((x-160)/110,(y-132)/70,true);}
    onTouchMoved(_content,_id,x,y){onGaze((x-160)/110,(y-132)/70,true);}
    onTouchEnded(_content,_id,x,y){onGaze(0,0,false);if(x>=0&&x<320&&y>=0&&y<240)onTap();}
    onTouchCancelled(){onGaze(0,0,false);}
    onFaceUpdate(){}
  }});
  let previous='idle';
  return {view,render(state,time,age,gaze){
    const frame=grokFrame(state,time,age,gaze);
    const mouth=state==='happy'?[['M',141,158],['C',151,169,169,169,179,158],['C',174,182,146,182,141,158],['Z']]:state==='disturbed'?[['M',146,170],['C',153,156,167,156,174,170],['L',169,171],['C',164,164,156,164,151,171],['Z']]:state==='sleepy'?[['M',163,165],['C',163,174,157,174,157,165],['C',157,160,163,160,163,165],['Z']]:[['M',151,164],['C',156,169,164,169,169,164],['C',166,175,154,175,151,164],['Z']];
    if(previous!==state){parts[0].skin=skins[state]||skins.idle;previous=state;}
    const contours=[frame.body,...frame.eyes.map(eyeContour),mouth];for(let i=0;i<parts.length;i++)parts[i].fillOutline=outline(contours[i]);
  }};
}
