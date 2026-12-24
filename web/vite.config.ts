import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

const firebase = process.env.AUTH_URL ?? 'http://127.0.0.1:9099'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      '/api': process.env.API_URL ?? 'http://127.0.0.1:8000',
      // Local Firebase login through the same address, so a phone on Wi-Fi works too.
      '/identitytoolkit.googleapis.com': firebase,
      '/securetoken.googleapis.com': firebase,
      '/emulator': firebase,
    },
  },
  test: { environment: 'jsdom', globals: true, include: ['src/**/*.test.{ts,tsx}'] },
})
