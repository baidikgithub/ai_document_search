import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ mode }) => {
  // Load frontend/.env (plus .env.[mode] and real environment variables).
  // The '' prefix makes non-VITE_ variables like BACKEND_URL available here;
  // only VITE_* variables are ever exposed to browser code.
  const env = loadEnv(mode, process.cwd(), '')

  // The dev server forwards every /api request to the FastAPI backend,
  // so the browser only talks to one origin (no CORS problems, works from any host/IP).
  const BACKEND_URL = env.BACKEND_URL || 'http://127.0.0.1:8000'
  const PORT = Number(env.PORT) || 5173
  const proxy = { '/api': { target: BACKEND_URL, changeOrigin: true } }

  return {
    plugins: [react()],
    server: { port: PORT, proxy },
    preview: { port: 4173, proxy },
  }
})
