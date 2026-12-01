import { defineConfig } from '../frontend/node_modules/vite/dist/node/index.js'
import { fileURLToPath } from 'node:url'
export default defineConfig({
 root:fileURLToPath(new URL('..',import.meta.url)),
 envDir:fileURLToPath(new URL('..',import.meta.url)),
 server:{host:'localhost',port:5175,strictPort:true},
})
