import test from 'node:test';
import assert from 'node:assert/strict';
import {parseModMetadata,parseTraceJson} from '../src/mod-controls.js';
test('MOD declaration maps buttons and explicitly opts into gaze and workshop states',()=>{
  const result=parseModMetadata('[stackchan-mod] '+JSON.stringify({version:1,name:'蓝莓',buttons:{a:'摸摸头',b:'轻晃一下',c:'打个盹'},gaze:'touch-v1',states:'workshop-v1'}));
  assert.equal(result.buttons.b,'轻晃一下');assert.equal(result.gaze,'touch-v1');assert.equal(result.states,'workshop-v1');
});
test('firmware trace framing handles nested and concatenated JSON without consuming the next event',()=>{
  const text='prefix[stackchan-mod] {"version":1,"buttons":{"a":"brace } and \\\" quote"},"gaze":"touch-v1"}[workshop] {"state":"happy"}';
  assert.equal(parseModMetadata(text).gaze,'touch-v1');
  assert.equal(parseTraceJson(text,'[workshop] ').state,'happy');
  assert.equal(parseTraceJson('[workshop] {"state":"idle"}[workshop] {"state":"sleepy"}','[workshop] ').state,'sleepy');
});
test('unknown archives do not claim gaze; custom labels and unbound buttons stay distinct',()=>{
  assert.equal(parseModMetadata('[studio-probe] ready'),null);
  assert.equal(parseModMetadata('[stackchan-mod] {"version":2,"buttons":{}}'),null);
  assert.equal(parseModMetadata('[stackchan-mod] broken'),null);
  const result=parseModMetadata('[stackchan-mod] {"version":1,"buttons":{"a":"变色","b":"","c":"bad\\nlabel"},"states":"workshop-v1","gaze":"camera"}');
  assert.deepEqual(result.buttons,{a:'变色'});assert.equal(result.states,null);assert.equal(result.gaze,null);
});
