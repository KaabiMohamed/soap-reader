import { resolve } from 'path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

/**
 * Standalone web build of the renderer for the portable server mode.
 * Same React app as Electron; window.api is supplied by web-api.ts.
 */
export default defineConfig({
  root: resolve(__dirname, 'src/renderer'),
  base: './',
  plugins: [react()],
  build: {
    outDir: resolve(__dirname, 'dist-web/public'),
    emptyOutDir: true,
    chunkSizeWarningLimit: 2000
  }
})
