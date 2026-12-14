import {copyFileSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
process.chdir(fileURLToPath(new URL('.',import.meta.url)))
mkdirSync('vendor',{recursive:true})
for(const [src,dest] of Object.entries({
  'three/build/three.module.min.js':'three.module.min.js',
  'three/build/three.core.min.js':'three.core.min.js',
  'three/LICENSE':'three-LICENSE.txt',
  'web-ifc/web-ifc-api.js':'web-ifc-api.js',
  'web-ifc/web-ifc.wasm':'web-ifc.wasm',
  'web-ifc/LICENSE.md':'web-ifc-LICENSE.md',
  '@mlc-ai/web-llm/lib/index.js':'webllm.js',
  '@mlc-ai/web-llm/LICENSE':'webllm-LICENSE.txt'
})) copyFileSync('node_modules/'+src,'vendor/'+dest)
const controls=readFileSync('node_modules/three/examples/jsm/controls/OrbitControls.js','utf8')
writeFileSync('vendor/OrbitControls.js',controls.replace("from 'three'","from './three.module.min.js'"))
