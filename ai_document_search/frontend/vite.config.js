import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// The dev server forwards every /api request to the FastAPI backend,
// so the browser only talks to one origin (no CORS problems, works from any host/IP).
const BACKEND_URL = process.env.BACKEND_URL || 'http://127.0.0.1:8000'

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: { '/api': { target: BACKEND_URL, changeOrigin: true } },
  },
  preview: {
    port: 4173,
    proxy: { '/api': { target: BACKEND_URL, changeOrigin: true } },
  },
})
