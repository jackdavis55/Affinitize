import { defineConfig, devices } from '@playwright/test'

const baseURL = process.env.AFFINITIZE_TEST_URL ?? 'http://127.0.0.1:4173'
export default defineConfig({
  testDir: './tests',
  use: { baseURL, trace: 'retain-on-failure', ...devices['Desktop Chrome'] },
  webServer: process.env.AFFINITIZE_TEST_URL ? undefined : {
    command: 'npm run dev -- --host 127.0.0.1 --port 4173 --strictPort',
    url: baseURL,
    reuseExistingServer: false,
  },
})
