import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [
    tailwindcss(),
    react(),
  ],
  // The finance document reader loads these lazily (only when a file is picked).
  // Pre-bundle them at dev-server start: otherwise Vite discovers them on the
  // first upload, re-optimizes, and that first import fails with a 504
  // ("Outdated Optimize Dep") — shown as "Couldn't read figures from …".
  optimizeDeps: {
    include: ['xlsx', 'pdfjs-dist', 'jszip', 'tesseract.js'],
  },
  server: {
    proxy: {
      // App backend (profile-photo endpoint) — not a Zoho API call.
      '/api': {
        target: 'https://launchpad-iota-ten.vercel.app',
        changeOrigin: true,
        secure: true,
      },
      // No Zoho proxies — all Zoho CRM / portal API calls go direct from the
      // browser using the user's own OAuth token. The app origin must be added
      // to Zoho's allowed/trusted domains (CORS) for the browser to permit them.
    },
  },
})
