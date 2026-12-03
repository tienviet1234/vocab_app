/// <reference types="vitest/config" />
import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  // Dev: same-origin proxy so the refresh cookie works without CORS tricks.
  server: { port: 5174, proxy: { '/api': process.env.VITE_API_PROXY_TARGET ?? 'http://localhost:4100' } },
  // `vite preview` (used by npm run e2e to test the real build) proxies the same way.
  preview: { proxy: { '/api': process.env.VITE_API_PROXY_TARGET ?? 'http://localhost:4100' } },
  test: { include: ['src/**/*.test.ts'] },
})
