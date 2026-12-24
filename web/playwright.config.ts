import { defineConfig } from '@playwright/test'
import { ADMIN } from './e2e/admin.ts'


// A separate local Firebase, API and web server, so these tests never touch your own data.
const api = {
  GOOGLE_CLOUD_PROJECT: 'demo-hisab-e2e',
  FIRESTORE_EMULATOR_HOST: '127.0.0.1:8180',
  FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9199',
  ADMIN_USERNAME: ADMIN.username,
  ADMIN_PASSWORD: ADMIN.password,
  NO_GCE_CHECK: 'true',
}

export default defineConfig({
  testDir: 'e2e',
  workers: 1,
  timeout: 45_000,
  use: {
    baseURL: 'http://localhost:5174',
    channel: 'chrome',
    locale: 'en-IN',
    timezoneId: 'Asia/Kolkata',
    screenshot: 'only-on-failure',
  },
  webServer: [
    {
      command: 'firebase emulators:start --config firebase.e2e.json --project demo-hisab-e2e',
      cwd: '..',
      url: 'http://127.0.0.1:8180',
      gracefulShutdown: { signal: 'SIGTERM', timeout: 10_000 },
    },
    {
      // The API needs Firebase at its start, so wait for it.
      command:
        'until curl -s -o /dev/null 127.0.0.1:8180 && curl -s -o /dev/null 127.0.0.1:9199; do sleep 0.3; done; exec uv run python -m uvicorn app.main:app --port 8100',
      cwd: '../api',
      url: 'http://127.0.0.1:8100/api/health',
      env: api,
    },
    {
      command: 'npx vite build --logLevel warn && npx vite preview --port 5174 --strictPort',
      url: 'http://localhost:5174',
      env: { API_URL: 'http://127.0.0.1:8100', AUTH_URL: 'http://127.0.0.1:9199' },
    },
  ],
})
