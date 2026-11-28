import {defineConfig} from 'vite';
import {resolve} from 'node:path';
import {projectRoot,workspaceRoot,upstreamWeb} from './scripts/paths.mjs';
export default defineConfig({
  base:'./',
  resolve:{alias:{'stackchan-simulator':resolve(upstreamWeb,'src/services/simulator/simulator-engine.mjs'),
    'stackchan-storage':resolve(upstreamWeb,'simulator/mod-storage.mjs')}},
  define:{'import.meta.env.VITE_WASM_BUILD_ID':JSON.stringify('aimoyu-v1')},
  server:{fs:{allow:[workspaceRoot]},host:'127.0.0.1',port:4176,strictPort:true},
  build:{outDir:resolve(projectRoot,'dist'),chunkSizeWarningLimit:800,rollupOptions:{input:{main:resolve(projectRoot,'index.html'),diy:resolve(projectRoot,'diy.html'),shell:resolve(projectRoot,'shell.html')}}},
});
