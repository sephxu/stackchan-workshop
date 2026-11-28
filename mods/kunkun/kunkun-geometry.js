// Original sleepy mint fish; shared verbatim by Piu MOD and SVG design preview.
const K=.55228475;
function ellipse(cx,cy,rx,ry){return [['M',cx+rx,cy],['C',cx+rx,cy+ry*K,cx+rx*K,cy+ry,cx,cy+ry],['C',cx-rx*K,cy+ry,cx-rx,cy+ry*K,cx-rx,cy],['C',cx-rx,cy-ry*K,cx-rx*K,cy-ry,cx,cy-ry],['C',cx+rx*K,cy-ry,cx+rx,cy-ry*K,cx+rx,cy],['Z']];}
function move(contour,{cx=177,cy=141,sx=1,sy=1,angle=0,dx=0,dy=0}={}){
  const cos=Math.cos(angle),sin=Math.sin(angle);
  return contour.map(([op,...xy])=>{const out=[op];for(let i=0;i<xy.length;i+=2){const x=(xy[i]-cx)*sx,y=(xy[i+1]-cy)*sy;out.push(Math.round((cx+dx+x*cos-y*sin)*100)/100,Math.round((cy+dy+x*sin+y*cos)*100)/100);}return out;});
}
function eye(kind,cx,cy,side,open){
  let shape;
  if(kind==='happy')shape=[['M',-11,4],['C',-8,-10,8,-10,11,4],['C',10,8,6,8,5,3],['C',2,-2,-2,-2,-5,3],['C',-6,8,-10,8,-11,4],['Z']];
  else if(kind==='disturbed')shape=[['M',-11,-5],['L',11,1],['C',11,10,-10,11,-11,2],['Z']];
  else if(kind==='sleepy')shape=[['M',-10,1],['C',-5,5,5,5,10,1],['L',10,4],['C',5,9,-5,9,-10,4],['Z']];
  else shape=[['M',-10,-3],['C',-4,-4,4,-2,10,0],['L',10,4],['C',8,13,-8,13,-10,4],['Z']];
  return shape.map(([op,...xy])=>[op,...xy.map((value,i)=>Math.round((i%2===0?cx+value*side:cy+value*open)*100)/100)]);
}
const TAIL=[['M',112,126],['C',92,125,70,109,56,105],['C',50,102,49,109,53,118],['L',63,141],['L',53,164],['C',49,173,52,178,59,174],['C',79,165,96,156,112,154],['Z']];
const DORSAL=[['M',137,99],['C',132,84,135,73,147,69],['C',159,67,166,84,181,94],['Z']];
const LOWER=[['M',163,186],['C',155,200,161,213,169,215],['C',182,214,191,200,193,189],['Z']];
const FIN=[['M',150,151],['C',132,145,125,157,140,175],['C',143,164,148,158,157,157],['Z']];
export function kunkunFrame(state,time,age,gaze={x:0,y:0}){
  const sleeping=state==='sleepy',happy=state==='happy',disturbed=state==='disturbed';
  const gx=sleeping?0:Math.max(-1,Math.min(1,gaze.x||0))*(disturbed?.15:1),gy=sleeping?0:Math.max(-1,Math.min(1,gaze.y||0))*(disturbed?.15:1);
  const dy=happy?-Math.max(0,Math.sin(age/190))*4:sleeping?2+Math.sin(time/1200):Math.sin(time/1250)*1.3;
  const pose={dy,sx:disturbed?1.025:1,sy:disturbed?1.035:1,dx:disturbed?Math.sin(age/100)*1.3*Math.exp(-age/1000):0};
  const ink='#244c42',body=happy?'#b5e3bd':sleeping?'#add8d4':'#9fd9c3',fin='#69b99e';
  const layers=[],add=(id,color,contour)=>layers.push({id,color,contour:move(contour,pose)});
  const tail=move(TAIL,{cx:108,cy:141,angle:Math.sin(time/(happy?120:disturbed?85:800))*(happy?.12:disturbed?.09:.035)});
  add('dorsal-outline',ink,DORSAL);add('dorsal',fin,move(DORSAL,{cx:153,cy:85,sx:.78,sy:.78}));
  add('tail-outline',ink,tail);add('tail',fin,move(tail,{cx:83,cy:141,sx:.87,sy:.87}));
  add('lower-outline',ink,LOWER);add('lower',fin,move(LOWER,{cx:176,cy:200,sx:.75,sy:.75}));
  add('body-outline',ink,ellipse(177,141,81,56));add('body',body,ellipse(177,141,78,53));
  add('belly','#d9efe0',ellipse(192,159,50,29));
  const sideFin=move(FIN,{cx:150,cy:154,angle:happy?Math.sin(age/100)*.16:sleeping?.06:0});
  add('fin-outline',ink,sideFin);add('fin',fin,move(sideFin,{cx:142,cy:158,sx:.72,sy:.72}));
  add('cheek-left','#eeaf9e',ellipse(157,145,7,3.8));add('cheek-right','#eeaf9e',ellipse(227,145,7,3.8));
  const phase=time%4800,blink=state==='idle'&&phase>4550?Math.max(.15,Math.abs(phase-4675)/125):1;
  add('eye-left',ink,eye(state,172+gx*3,125+gy*2,1,blink));add('eye-right',ink,eye(state,211+gx*3,125+gy*2,-1,blink));
  const mouth=happy?[['M',179,153],['C',179,167,199,167,199,153],['C',192,157,185,157,179,153],['Z']]:disturbed?[['M',180,160],['C',184,149,194,149,199,160],['L',195,161],['C',190,155,186,155,183,161],['Z']]:sleeping?ellipse(190,157,3,4.5):ellipse(190,156,5,2.2);
  add('mouth',ink,mouth);
  const radius=sleeping?6+Math.sin(time/900)*.5:happy?3:disturbed?2:4;
  add('bubble-outline','#6b9c89',ellipse(258,82,radius,radius));add('bubble','#ffffff',ellipse(258,82,Math.max(.8,radius-1.5),Math.max(.8,radius-1.5)));
  return {layers};
}
