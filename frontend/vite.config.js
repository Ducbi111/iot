import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Vite cấu hình React, cổng dev và proxy REST/WebSocket tới Backend.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:3000',
      '/socket.io': {
        target: 'http://localhost:3000',
        ws: true,
      },
    },
  },
})
