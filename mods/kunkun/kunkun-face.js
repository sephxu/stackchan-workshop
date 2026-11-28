import {Container,Skin} from 'piu/MC';
import {Shape} from 'piu/shape';
import {Outline} from 'commodetto/outline';
import {kunkunFrame} from 'kunkun-geometry';
function outline(contour){
  const path=new Outline.FreeTypePath();
  for(const [op,...points] of contour){if(op==='M')path.beginSubpath(...points);else if(op==='L')path.lineTo(...points);else if(op==='C')path.cubicTo(...points);else if(op==='Z')path.endSubpath();}
  return Outline.fill(path);
}
export function createKunkunFace(onTap,onGaze=()=>{}){
  const skins={},skin=color=>skins[color]||(skins[color]=new Skin({fill:color}));
  const initial=kunkunFrame('idle',0,0).layers;
  const colors=initial.map(layer=>layer.color);
  const parts=initial.map(layer=>{const part=new Shape(null,{left:0,top:0,width:320,height:240,skin:skin(layer.color)});part.fillOutline=outline(layer.contour);return part;});
  const view=new Container(null,{left:0,top:0,width:320,height:240,active:true,skin:skin('#ffffff'),contents:parts,Behavior:class extends Behavior{
    get preservePositionOnSwap(){return false;}
    onTouchBegan(content,id,x,y,ticks){content.captureTouch(id,x,y,ticks);onGaze((x-160)/110,(y-132)/70,true);}
    onTouchMoved(_content,_id,x,y){onGaze((x-160)/110,(y-132)/70,true);}
    onTouchEnded(_content,_id,x,y){onGaze(0,0,false);if(x>=0&&x<320&&y>=0&&y<240)onTap();}
    onTouchCancelled(){onGaze(0,0,false);}
    onFaceUpdate(){}
  }});
  return {view,render(state,time,age,gaze){const {layers}=kunkunFrame(state,time,age,gaze);for(let i=0;i<layers.length;i++){if(colors[i]!==layers[i].color){parts[i].skin=skin(layers[i].color);colors[i]=layers[i].color;}parts[i].fillOutline=outline(layers[i].contour);}}};
}
