import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: './tests/e2e',
  use: { baseURL: process.env.RUDIA_E2E_URL ?? process.env.FIDELIA_E2E_URL },
  projects: [{ name: 'Caisse mobile', use: { ...devices['Pixel 7'] } }],
})
