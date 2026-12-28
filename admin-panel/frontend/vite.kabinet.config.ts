import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'node:path'

// The cabinet of division heads and managers (INK-861) is built on its own, after the admin: into dist/kabinet with its own
// assets, so nothing of it gets into the bundles of the admin that the release checks read one by one.
export default defineConfig({
  root: path.resolve(import.meta.dirname, 'kabinet'),
  base: '/kabinet/',
  publicDir: false,
  plugins: [react()],
  css: { postcss: {} },
  build: { outDir: path.resolve(import.meta.dirname, 'dist/kabinet'), emptyOutDir: true },
  resolve: { alias: { '@': path.resolve(import.meta.dirname, './src') } },
  server: { port: 5174 },
})
