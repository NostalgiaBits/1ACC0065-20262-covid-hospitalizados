import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// en desarrollo, /api y /ws se redirigen a la API en Go (en Docker lo hace el servidor ui)
const api = process.env.API_URL ?? 'http://localhost:8080'

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': { target: api, rewrite: (p) => p.replace(/^\/api/, '') },
      '/ws': { target: api.replace(/^http/, 'ws'), ws: true },
    },
  },
})
