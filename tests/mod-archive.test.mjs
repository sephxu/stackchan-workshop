import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {inspectModArchive} from '../src/mod-archive.js';
const good=new Uint8Array(readFileSync(new URL('../public/downloads/grok/grok.xsa',import.meta.url)));
test('recognizes real compiled archives; does not equate format with execution',()=>{
  const result=inspectModArchive('grok.xsa',good);
  assert.equal(result.version.join('.'),'17.9.2');assert.equal(result.size,good.length);
  assert.equal(result.executed,false);
});
test('rejects renamed files, truncated archives and incompatible XS versions',()=>{
  assert.throws(()=>inspectModArchive('picture.gif',good),/\.xsa/);
  assert.throws(()=>inspectModArchive('bad.xsa',new Uint8Array(32)),/归档/);
  assert.throws(()=>inspectModArchive('cut.xsa',good.slice(0,-1)),/长度/);
  const wrong=good.slice();wrong[16]=18;assert.throws(()=>inspectModArchive('new.xsa',wrong),/XS/);
  const broken=good.slice();new DataView(broken.buffer).setUint32(8,0,false);assert.throws(()=>inspectModArchive('bad.xsa',broken),/结构/);
  assert.throws(()=>inspectModArchive('large.xsa',good,{maxBytes:20}),/超过/);
});
