import test from 'node:test';
import assert from 'node:assert/strict';
import {makeDiyPrompt,DIY_DEFAULTS,DIY_SOURCES} from '../src/diy-guide.js';
test('DIY downloads use complete versioned GitHub URLs with checksums and an automatic download step',()=>{
  const result=makeDiyPrompt({template:'owl'});
  assert.match(result,/https:\/\/github\.com\/sephxu\/stackchan-workshop\/releases\/download\/templates-2026\.12\.01\/owl-template\.zip/);
  assert.match(result,/https:\/\/raw\.githubusercontent\.com\/sephxu\/stackchan-workshop\/templates-2026\.12\.01\/resources\/templates\/2026-12-01\/owl-template\.zip/);
  assert.ok(result.includes('67443a70042f7202f3437a6201e863f541287767ed9f8ef506861cfcd969aada'));
  assert.ok(result.includes('主动下载'));assert.ok(result.includes('SHA-256'));
  assert.ok(!result.includes('这是相对活动页'));
});
test('Grok with onboard follow includes the owl source dependency without changing the selected character',()=>{
  const combined=makeDiyPrompt({template:'grok',onboardFollow:true});
  assert.ok(combined.includes('起点：Grok Bot'));
  assert.ok(combined.includes('/grok-template.zip'));
  assert.ok(combined.includes('/owl-template.zip'));
  const manual=makeDiyPrompt({template:'grok',onboardFollow:false});
  assert.ok(!manual.includes('/owl-template.zip'));
});
test('Agent brief includes user choices, source project, compatibility and real verification',()=>{
  const result=makeDiyPrompt({...DIY_DEFAULTS,idea:'一只会眨眼的蓝色猫',references:'./my-cat.gif'});
  for(const text of ['蓝色猫','./my-cat.gif','.xsa','manifest.json','onContextCreated','WASM','源码','17.9.2','256 KiB','活动扩展 Host','[stackchan-mod]','touch-v1','A=pet'])assert.ok(result.includes(text),text);
  for(const source of DIY_SOURCES)assert.ok(result.includes(source.url));
  assert.doesNotMatch(result,/\/Users\/|\/home\/|127\.0\.0\.1|localhost|npm run build:grok/);
});
test('four states and gaze are optional; unknown hardware stays unknown',()=>{
  const result=makeDiyPrompt({...DIY_DEFAULTS,environment:'other',fourStates:false,followGaze:false,deviceModel:'',hostVersion:''});
  assert.ok(result.includes('四状态不是平台硬性格式'));assert.ok(result.includes('不要求眼神跟随'));
  assert.ok(result.includes('具体主控未确认'));assert.ok(!result.includes('沿用四状态模板：'));
  assert.ok(!result.includes('gaze:"touch-v1"'));assert.ok(!result.includes('states:"workshop-v1"'));
});

test('onboard template preserves constraints without claiming modified Grok is device accepted',()=>{
  const owl=makeDiyPrompt({template:'owl',onboardFollow:true});
  for(const text of ['起点：略懂鸮','不对称','face-detector','camera.capture','TouchPanel','ACK','256 KiB','水平±20°','舵机EEPROM','不保存','实机待验收','begin/poll','copyPixels','短触'])assert.ok(owl.includes(text),text);
  assert.ok(!owl.includes('黑色正圆团'));
  const grok=makeDiyPrompt({template:'grok',onboardFollow:true});
  assert.ok(grok.includes('该组合需独立验收'));
  const manual=makeDiyPrompt({onboardFollow:false});assert.ok(!manual.includes('【板载人脸跟随】'));
});

test('Grok prompt requires the local preview loop before submission',()=>{
  const grok=makeDiyPrompt({template:'grok'});
  assert.match(grok,/node build\.mjs && node preview\.mjs/);
  assert.match(grok,/preview\.png/);
  assert.match(grok,/playwright-core/);
  assert.match(grok,/Safari/);
  assert.match(grok,/待机、开心、被打扰、犯困、向左看、向右看/);
  const owl=makeDiyPrompt({template:'owl',onboardFollow:true});
  assert.equal(owl.includes('node preview.mjs'),false);
});
