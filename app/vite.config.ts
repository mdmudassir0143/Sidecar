import { defineConfig } from 'vite'
import { resolve } from 'node:path'

export default defineConfig({
  server: { host: true, port: 5173 },
  build: {
    target: 'esnext',
    rollupOptions: { input: { main: resolve(__dirname, 'index.html'), story: resolve(__dirname, 'story.html') } },
  },
})
