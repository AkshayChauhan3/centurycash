import { defineConfig } from 'vitest/config'

// These need the local Firebase from ./start.sh.
export default defineConfig({
  test: { environment: 'node', include: ['server/**/*.test.ts', 'scripts/**/*.test.ts'], testTimeout: 60_000 },
})
