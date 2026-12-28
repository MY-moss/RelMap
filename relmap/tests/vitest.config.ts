import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    setupFiles: ['tests/setup.ts'],
    include: ['tests/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      thresholds: {
        lines: 3,
        functions: 1,
        branches: 3,
        statements: 3,
        'electron/ipc/credential*.ts': { lines: 90, functions: 100, branches: 65 },
        'electron/ipc/byok-vault.ts': { lines: 90, functions: 100, branches: 70 },
        'src/shared/sentry-consent.ts': { lines: 90, functions: 100, branches: 80 },
      },
      include: ['src/**/*.{ts,tsx}', 'electron/ipc/credential*.ts', 'electron/ipc/byok-vault.ts', 'electron/ipc/private-file.ts'],
      exclude: ['src/**/*.d.ts', 'src/**/*.test.ts', 'src/main/db/backup.ts', 'src/main/db/index.ts', 'src/main/db/drizzle/**', 'src/main/db/repositories/!(person|groups|tags).repo.ts', 'src/main/plugin/**'],
    },
  },
})
