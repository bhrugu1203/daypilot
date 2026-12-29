import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
/** Writes the offline helper (sw.js) with the exact list of files in this build. */
const offline = (): Plugin => ({
  name: 'daypilot-offline', apply: 'build', enforce: 'post',
  generateBundle(_, bundle) {
    const h = createHash('sha256'), files = ['/']
    for (const [name, f] of Object.entries(bundle)) { h.update(name).update(f.type === 'chunk' ? f.code : f.source); if (!name.endsWith('.html') && !name.endsWith('.map')) files.push('/' + name) }
    h.update(readFileSync('index.html'))
    for (const f of readdirSync('public')) if (!f.startsWith('_') && !f.startsWith('.')) { files.push('/' + f); h.update(readFileSync('public/' + f)) }
    const src = readFileSync('src/sw.js', 'utf8'); h.update(src)
    this.emitFile({ type: 'asset', fileName: 'sw.js', source: src.replace('__VERSION__', h.digest('hex').slice(0, 12)).replace("'__FILES__'", JSON.stringify(files)) })
  },
})
export default defineConfig({
  plugins: [react(), offline()],
  build: { target: 'safari16.4', sourcemap: false, chunkSizeWarningLimit: 900 },
  server: { proxy: { '/api': 'http://localhost:8787', '/cal': 'http://localhost:8787' } },
  test: { include: ['tests/**/*.test.ts'] },
} as import('vite').UserConfig)
