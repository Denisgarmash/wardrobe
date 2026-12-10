import { defineConfig, devices } from '@playwright/test'

const PORT = 4173

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  reporter: 'list',
  use: {
    baseURL: `http://localhost:${PORT}/wardrobe/`,
    ...devices['Pixel 7'],
    locale: 'uk-UA',
  },
  // The tests run against the production build, service worker included.
  webServer: {
    command: `npm run build && npm run preview -- --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}/wardrobe/`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
})
