import { defineConfig, loadEnv } from '../frontend/node_modules/vite/dist/node/index.js'
import { fileURLToPath } from 'node:url'
import { cpSync } from 'node:fs'
import { join } from 'node:path'
const root = fileURLToPath(new URL('..',import.meta.url))
const output = fileURLToPath(new URL('../dist/',import.meta.url))
export default defineConfig(({mode}) => {
  const env = loadEnv(mode,root,'MAPBOX_')
  const token = env.MAPBOX_ACCESS_TOKEN || env.MAPBOX_API || ''
  return {
    root, envDir:root,
    define:{'import.meta.env.MAPBOX_ACCESS_TOKEN':JSON.stringify(token.startsWith('pk.') ? token : '')},
    server:{host:'localhost',port:5176,strictPort:true,proxy:{'/api':'http://127.0.0.1:8001'}},
    build:{rollupOptions:{input:fileURLToPath(new URL('./index.html',import.meta.url))}},
    worker:{format:'es'},
    plugins:[{name:'copy-cloned-design-assets',closeBundle(){
      for(const folder of ['images','low-poly/assets'])
        cpSync(join(root,folder),join(output,folder),{recursive:true})
    }}],
  }
})
