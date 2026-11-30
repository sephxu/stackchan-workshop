import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { upstreamWeb, workspaceRoot } from '../scripts/paths.mjs';
import { installActivityMod, installWorkshopHost } from '../src/device-install.js';
import { ACTIVITY } from '../src/workshop-config.js';
const esptoolHelpers = await import(pathToFileURL(resolve(upstreamWeb,'editor/esptool-installer.mjs')));
const { installModToDevice } = esptoolHelpers;
const profile = JSON.parse(readFileSync(new URL('../public/downloads/activity/profile.json',import.meta.url)));
const archive = new Uint8Array(readFileSync(new URL('../public/downloads/owl/owl.xsa',import.meta.url)));
const originalHeader = new Uint8Array(readFileSync(resolve(workspaceRoot,'resources/activity/2026-11-25/app-header.bin')).subarray(0,256));
const hostManifest = JSON.parse(readFileSync(new URL('../public/downloads/host/2026-11-25/manifest.json',import.meta.url)));
const hostImages = Object.fromEntries(hostManifest.parts.map(p => [p.file, new Uint8Array(readFileSync(new URL('../public/downloads/host/2026-11-25/' + p.file, import.meta.url)))]));

function fake({ header=originalHeader, size=262144, chip='ESP32-S3', corrupt=false, failWrite=false }={}) {
  const calls=[],stages=[],table=new Uint8Array(3072).fill(255),view=new DataView(table.buffer);
  for(const [i,type,subtype,offset,length,label] of [[0,0,0,0x10000,0xa00000,'factory'],[1,0x40,1,0xb00000,size,'xs']]) {
    const p=i*32;view.setUint16(p,0x50aa,true);view.setUint8(p+2,type);view.setUint8(p+3,subtype);view.setUint32(p+4,offset,true);view.setUint32(p+8,length,true);
    table.fill(0,p+12,p+28);for(let j=0;j<label.length;j++)table[p+12+j]=label.charCodeAt(j);
  }
  let written;
  const loader={async main(){calls.push(['connect']);return chip;},async readFlash(address,length){
    calls.push(['read',address,length]);if(address===0x8000)return table;if(address===0x10000)return header;
    const bytes=written.slice();if(corrupt)bytes[20]^=1;return bytes;
  },async writeFlash(options){calls.push(['write',options]);if(failWrite)throw new Error('USB disconnected');written=Uint8Array.from(options.fileArray[0].data,c=>c.charCodeAt(0));},
  async resetToRunApp(){calls.push(['reset']);},transport:{async disconnect(){calls.push(['disconnect']);}}};
  return {calls,stages,loader,run(bytes=archive){return installActivityMod({archive:bytes,profile,port:{},loaderFactory:async()=>loader,installer:installModToDevice,onStage:s=>stages.push(s)});}};
}
test('official installer writes only live xs partition, verifies and waits for screen confirmation',async()=>{
  const f=fake(),result=await f.run();assert.equal(result.verified,true);
  const write=f.calls.find(x=>x[0]==='write')[1];assert.equal(write.fileArray[0].address,0xb00000);assert.equal(write.eraseAll,false);
  assert.deepEqual(f.stages.filter((x,i,a)=>x!==a[i-1]),['connecting','checking','writing','verifying','restarting','awaiting-screen']);
  assert.equal(f.calls.at(-1)[0],'disconnect');assert.ok(!f.stages.includes('ready'));
});
test('same SDK/Host API with a different Host build still installs with a non-blocking compatibility notice',async()=>{
  const header=originalHeader.slice();header[0xb0]^=1;
  const devices=[],prompts=[];
  const f=fake({header});
  const result=await installActivityMod({
    archive,profile,port:{},
    loaderFactory:async()=>f.loader,
    installer:installModToDevice,
    onStage:s=>f.stages.push(s),
    onDevice:d=>devices.push(d),
    onPrompt:m=>prompts.push(m),
  });
  assert.equal(result.verified,true);
  assert.equal(f.calls.filter(x=>x[0]==='write').length,1);
  assert.equal(devices[0].accepted.extendedHost,false);
  assert.ok(prompts.some(m=>m.includes('通用兼容 Host')));
  assert.equal(f.calls.at(-1)[0],'disconnect');
});
test('actual partition smaller than the preview file blocks writing',async()=>{
  const f=fake({size:archive.length-1});await assert.rejects(f.run());assert.ok(!f.calls.some(x=>x[0]==='write'));
  assert.equal(f.calls.at(-1)[0],'disconnect');
});
test('another chip is rejected before any MOD write',async()=>{
  const f=fake({chip:'ESP32'});await assert.rejects(f.run(),/ESP32-S3/);assert.ok(!f.calls.some(x=>x[0]==='write'));
});
test('a preview-compatible XS archive is not automatically an activity-compatible archive',async()=>{
  const bytes=archive.slice();bytes[17]=7;const f=fake();await assert.rejects(f.run(bytes),/XS 17.9.2/);
  assert.ok(!f.calls.some(x=>x[0]==='write'));
});
test('readback corruption never produces an installed or ready state',async()=>{
  const f=fake({corrupt:true});await assert.rejects(f.run());assert.ok(!f.stages.includes('awaiting-screen'));
  assert.ok(f.calls.some(x=>x[0]==='reset'));assert.equal(f.calls.at(-1)[0],'disconnect');
});
test('write failure releases the port and attempts restart without reporting success',async()=>{
  const f=fake({failWrite:true});await assert.rejects(f.run(),/USB disconnected/);
  assert.ok(!f.stages.includes('awaiting-screen'));assert.ok(f.calls.some(x=>x[0]==='reset'));assert.equal(f.calls.at(-1)[0],'disconnect');
});

function fakeHostLoader({ chip='ESP32-S3', corruptAppReadback=false }={}) {
  const calls=[], stages=[];
  const flash = new Map();
  const loader = {
    async main(){ calls.push(['connect']); return chip; },
    async readFlash(address, length){
      calls.push(['read', address, length]);
      const buf = flash.get(address);
      if (buf) {
        const slice = buf.subarray(0, length).slice();
        if (corruptAppReadback && address === 0x10000) slice[12] ^= 1;
        return slice;
      }
      return new Uint8Array(length).fill(0xff);
    },
    async writeFlash(options){
      calls.push(['write', { addresses: options.fileArray.map(f => f.address), eraseAll: options.eraseAll, compress: options.compress }]);
      options.fileArray.forEach((entry, idx) => {
        const bytes = Uint8Array.from(entry.data, c => c.charCodeAt(0));
        flash.set(entry.address, bytes);
        options.reportProgress?.(idx, bytes.length, bytes.length);
      });
    },
    async resetToRunApp(){ calls.push(['reset']); },
    transport: { async disconnect(){ calls.push(['disconnect']); } },
  };
  const tools = { ...esptoolHelpers, createEsptoolLoader: async () => loader };
  return { calls, stages, tools };
}

test('installWorkshopHost writes only bootloader, partition-table and factory app with eraseAll=false and verifies readback', async () => {
  const f = fakeHostLoader();
  const result = await installWorkshopHost({
    manifest: hostManifest,
    images: hostImages,
    port: {},
    tools: f.tools,
    onStage: s => f.stages.push(s),
  });
  assert.equal(result.verified, true);
  assert.equal(result.version, '10.1.0+stackchan.2');
  const writeCall = f.calls.find(c => c[0] === 'write')[1];
  assert.deepEqual(writeCall, { addresses: [0x0, 0x8000, 0x10000], eraseAll: false, compress: true });
  assert.deepEqual(f.stages.filter((x, i, a) => x !== a[i - 1]), ['verifying-bundle', 'connecting', 'checking', 'writing', 'verifying', 'restarting', 'host-ready']);
  assert.equal(f.calls.at(-1)[0], 'disconnect');
});

test('installWorkshopHost rejects corrupted SHA-256 image before connecting', async () => {
  const f = fakeHostLoader();
  const badImages = { ...hostImages, 'bootloader.bin': hostImages['bootloader.bin'].slice() };
  badImages['bootloader.bin'][0] ^= 1;
  await assert.rejects(
    installWorkshopHost({ manifest: hostManifest, images: badImages, port: {}, tools: f.tools }),
    /SHA-256/,
  );
  assert.equal(f.calls.length, 0);
});

test('installWorkshopHost rejects non-ESP32-S3 chip before writing', async () => {
  const f = fakeHostLoader({ chip: 'ESP32' });
  await assert.rejects(
    installWorkshopHost({ manifest: hostManifest, images: hostImages, port: {}, tools: f.tools }),
    /ESP32-S3/,
  );
  assert.ok(!f.calls.some(c => c[0] === 'write'));
  assert.ok(f.calls.some(c => c[0] === 'reset'));
  assert.equal(f.calls.at(-1)[0], 'disconnect');
});

test('installWorkshopHost rejects readback corruption and never reports ready', async () => {
  const f = fakeHostLoader({ corruptAppReadback: true });
  await assert.rejects(
    installWorkshopHost({ manifest: hostManifest, images: hostImages, port: {}, tools: f.tools, onStage: s => f.stages.push(s) }),
    /读回校验不一致/,
  );
  assert.ok(!f.stages.includes('host-ready'));
  assert.equal(f.calls.at(-1)[0], 'disconnect');
});
