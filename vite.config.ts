/// <reference types="vitest/config" />
import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  // Dev: same-origin proxy so the refresh cookie works without CORS tricks.
  server: { port: 5174, proxy: { '/api': 'http://localhost:4100' } },
  test: { include: ['src/**/*.test.ts'] },
})
