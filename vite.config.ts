import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { execSync } from 'node:child_process'

let build = 'dev'
try { build = execSync('git rev-parse --short HEAD').toString().trim() } catch { /* sin git */ }

// https://vite.dev/config/
export default defineConfig({
  base: './',
  define: { __BUILD__: JSON.stringify(build) },
  plugins: [
    react(),
    {
      // version.json permite a la app detectar que hay una versión más nueva publicada
      name: 'version-file',
      generateBundle() {
        this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ build }) })
      },
    },
  ],
})
