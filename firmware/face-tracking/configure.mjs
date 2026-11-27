import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const upstream = resolve(process.argv[2]);
const destination = resolve(process.argv[3]);
await readFile(resolve(upstream, 'firmware/host/app/manifest_m5stackchan_cores3.json'));
const here = dirname(fileURLToPath(import.meta.url));
if (process.argv.includes('--retail-3v3-boot')) {
  // IDF 6.1 always loads its own bootloader subproject; stage its supported
  // project-local bootloader_components hook through the upstream prepare step.
  const helper = resolve(upstream,'firmware/scripts/lib/idf-dependencies.mjs');
  let source = await readFile(helper,'utf8');
  const marker = '  // workshop retail camera boot hook';
  if (!source.includes(marker)) {
    const anchor = "  const manifestPath = path.join(mainDirectory, 'idf_component.yml')";
    if (!source.includes(anchor)) throw new Error('Unexpected pinned upstream prepare helper');
    const hook = resolve(here,'bootloader-voltage');
    source = source.replace(anchor, anchor + '\n' + marker + '\n' +
      "  if (platformName === 'm5stackchan_cores3') {\n" +
      "    const destination = path.join(mainDirectory, '..', 'bootloader_components', 'stackchan_flash_voltage')\n" +
      "    mkdirSync(path.dirname(destination), { recursive: true })\n" +
      '    linkComponent(' + JSON.stringify(hook) + ", destination)\n  }\n");
    await writeFile(helper,source);
  }
}
const configOverride = resolve(dirname(destination), 'owl-sdkconfig-override.json');
const manifest = {
  build: { C_FLAGS: '$(if $(filter %.cpp,$<),-std=gnu++20,)' },
  include: [resolve(upstream, 'firmware/host/app/manifest_m5stackchan_cores3.json'), configOverride],
  modules: { 'face-detector': [resolve(here, 'face-detector')] },
  dependencies: [
    { name: 'human_face_detect', version: '==0.5.2', includes: ['.'] },
    { name: 'esp-dl', version: '~3.3.14', includes: [
      'dl', 'dl/tool/include', 'dl/tensor/include', 'dl/base', 'dl/math/include',
      'dl/model/include', 'dl/module/include', 'fbs_loader/include',
      'vision/detect', 'vision/image', 'vision/image/isa',
    ] },
  ],
  esp32Config: {
    CONFIG_FLASH_HUMAN_FACE_DETECT_MSRMNP_S8_V1: 'y',
    CONFIG_HUMAN_FACE_DETECT_MODEL_IN_FLASH_RODATA: 'y',
    CONFIG_ESP_MAIN_TASK_STACK_SIZE: '16384',
  },
};
await mkdir(dirname(destination), { recursive: true });
// The board include overwrites the wrapper's environment variable. Apply the
// wrapper-generated retail-board configuration last, including descriptor and PSRAM.
await writeFile(configOverride, JSON.stringify({build:{SDKCONFIGPATH:
  resolve(upstream,'firmware/dist/generated/sdkconfig/m5stackchan_cores3')}}));
await writeFile(destination, JSON.stringify(manifest, null, 2) + '\n');
console.log(destination);
