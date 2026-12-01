import { defineConfig, loadEnv } from '../frontend/node_modules/vite/dist/node/index.js'
import { fileURLToPath } from 'node:url'
const root = fileURLToPath(new URL('..',import.meta.url))
export default defineConfig(({mode}) => {
  const env = loadEnv(mode,root,'MAPBOX_')
  const token = env.MAPBOX_ACCESS_TOKEN || ''
  return {
    root, envDir:root,
    define:{'import.meta.env.MAPBOX_ACCESS_TOKEN':JSON.stringify(token.startsWith('pk.') ? token : '')},
    server:{host:'localhost',port:5176,strictPort:true,proxy:{'/api':'http://127.0.0.1:8001'}},
  }
})
