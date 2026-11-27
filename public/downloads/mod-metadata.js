// Workshop-specific UI contract; not a requirement of the upstream Host.
export function announceWorkshopMod(name){
  trace('[stackchan-mod] '+JSON.stringify({version:1,name,buttons:{a:'摸摸头',b:'轻晃一下',c:'打个盹'},states:'workshop-v1',gaze:'touch-v1'})+'\n');
}
