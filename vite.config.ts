import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    // Must match VITE_SPOTIFY_REDIRECT_URI; fail instead of silently moving ports.
    port: 5173,
    strictPort: true,
    watch: {
      // `npm run build` (vite-react-ssg) writes an SSR bundle to
      // .vite-react-ssg-temp/ in the project root and rewrites dist/;
      // without this, a build run alongside `npm run dev` disrupts it.
      ignored: ['**/.vite-react-ssg-temp/**', '**/dist/**'],
    },
  },
  ssr: {
    noExternal: ['styled-components'],
  },
})
