import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// The gnubg engine service runs separately (see engine/README.md);
// in development Vite forwards /engine/* to it.
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/engine': {
        target: process.env.ENGINE_URL ?? 'http://localhost:8765',
        rewrite: (p) => p.replace(/^\/engine/, ''),
      },
    },
  },
})
