// Workshop-specific UI contract; not a requirement of the upstream Host.
export function announceWorkshopMod(name) {
  const payload = {
    version: 1,
    name,
    buttons: { a: '摸摸头', b: '轻晃一下', c: '打个盹' },
    states: 'workshop-v1',
    gaze: 'touch-v1',
  };
  trace('[stackchan-mod] ' + JSON.stringify(payload) + '\n');
}
