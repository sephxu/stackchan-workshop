import {readFileSync,writeFileSync,mkdirSync,cpSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {projectRoot,upstreamWeb} from './paths.mjs';

const packOnly = process.argv.includes('--pack');
const output = resolve(projectRoot,'public/downloads/grok');
mkdirSync(output,{recursive:true});

if (!packOnly) {
  const load = path => import(pathToFileURL(resolve(upstreamWeb,path)).href);
  const {buildModArchive,xsArchiveVersion} = await load('editor/mod-builder.mjs');
  const {default:createTools} = await load('editor/vendor/tools.js');
  const sources = {'mod.js':'mods/grok/mod.js','grok-face.js':'mods/grok/grok-face.js','grok-geometry.js':'mods/grok/grok-geometry.js','gaze-controller.js':'mods/shared/gaze-controller.js','workshop-state.js':'mods/shared/state-machine.js','mod-metadata.js':'mods/shared/mod-metadata.js'};
  const manifest = {modules:{'*':Object.keys(sources).map(path => './'+path.replace(/\.js$/,''))}};
  const sourceFiles = Object.entries(sources).map(([path,file]) => ({path,bytes:readFileSync(resolve(projectRoot,file))}));
  const archive = await buildModArchive(createTools,{name:'aimoyu-grok',modJs:sourceFiles[0].bytes.toString(),manifest,files:sourceFiles.slice(1),onLog:console.log});
  for (const source of sourceFiles) writeFileSync(resolve(output,source.path),source.bytes);
  writeFileSync(resolve(output,'grok.xsa'),archive);
  writeFileSync(resolve(output,'manifest.json'),JSON.stringify(manifest,null,2)+'\n');
  writeFileSync(resolve(output,'build-info.json'),JSON.stringify({name:'Grok Bot 黑色圆团适配',revision:'2026-11-25-workshop-cleanup-and-optional-imu-config',xs:xsArchiveVersion(archive),bytes:archive.length,sha256:createHash('sha256').update(archive).digest('hex'),states:['idle','happy','disturbed','sleepy'],idleMs:15000,gaze:{input:'Browser pointer via simulated touch; device touch drag',smoothingMs:85,projection:'Spherical yaw/pitch and reference-calibrated roll',disturbedTargetScale:.16,faceRecognitionIncluded:false},nativeHostRebuildRequired:false,hardwareValidated:false,reference:'User-provided 304x304 GIF; https://x.ai/news/designing-grok-bot',note:'Vector reconstruction, not an official Grok firmware or Grok service integration. Current cleanup/optional IMU configuration revision requires physical acceptance; no onboard face detection.'},null,2)+'\n');
  console.log('Built Grok MOD:',archive.length,'bytes, XS',xsArchiveVersion(archive).join('.'));
}

cpSync(resolve(projectRoot,'mods/grok/README.md'),resolve(output,'README.md'));
cpSync(resolve(projectRoot,'mods/grok/build.mjs'),resolve(output,'build.mjs'));
// Participant zip keeps the standalone downloader. scripts/upstream.mjs resolves
// ../vendor from the workshop scripts directory and must not be copied here.
cpSync(resolve(projectRoot,'mods/grok/upstream.mjs'),resolve(output,'upstream.mjs'));
cpSync(resolve(projectRoot,'mods/grok/preview.mjs'),resolve(output,'preview.mjs'));
cpSync(resolve(projectRoot,'mods/grok/host'),resolve(output,'host'),{recursive:true});
writeFileSync(resolve(output,'package.json'),JSON.stringify({
  type:'module',
  private:true,
  dependencies:{'playwright-core':'1.62.1'},
},null,2)+'\n');
cpSync(resolve(projectRoot,'public/runtime/provenance.json'),resolve(output,'provenance.json'));
cpSync(resolve(projectRoot,'public/runtime/LICENSE'),resolve(output,'UPSTREAM-LICENSE'));
execFileSync('python3',['-c', `
from pathlib import Path
import zipfile, sys
root = Path(sys.argv[1])
skip_dirs = {'node_modules', 'preview', '.xuenuo-cache', '.upstream-cache'}
skip_names = {'preview.png', 'preview-report.json', 'NOTES.md'}
out = root / 'grok-template.zip'
with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as archive:
    for path in sorted(root.rglob('*')):
        if not path.is_file() or path.suffix == '.zip':
            continue
        rel = path.relative_to(root)
        if any(part in skip_dirs or part.startswith('.') for part in rel.parts):
            continue
        if rel.name in skip_names:
            continue
        info = zipfile.ZipInfo(rel.as_posix(), date_time=(2026, 12, 1, 0, 0, 0))
        info.compress_type = zipfile.ZIP_DEFLATED
        info.external_attr = 0o644 << 16
        archive.writestr(info, path.read_bytes())
`, output], {stdio:'inherit'});
console.log(packOnly ? 'Packed Grok template without rebuilding the MOD.' : 'Packed Grok template.');
