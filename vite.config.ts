import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { execSync } from 'node:child_process'

let build = 'dev'
try { build = execSync('git rev-parse --short HEAD').toString().trim() } catch { /* sin git */ }

// https://vite.dev/config/
export default defineConfig({
  base: './',
  define: { __BUILD__: JSON.stringify(build) },
  plugins: [react()],
})
