import { defineConfig } from '@playwright/test';

const PORT = 4174;

// Proxies are picked up from HTTP(S)_PROXY: local test traffic must never go through them.
process.env.NO_PROXY = [process.env.NO_PROXY, 'localhost', '127.0.0.1', '::1'].filter(Boolean).join(',');

// End-to-end tests on the production build, served under a sub-path like GitHub Pages.
// Uses the installed browser from PLAYWRIGHT_CHANNEL (Microsoft Edge by default), so no browser download is needed.
export default defineConfig({
  testDir: './e2e',
  timeout: 90_000,
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${PORT}/brightnest/`,
    channel: process.env.PLAYWRIGHT_CHANNEL ?? 'msedge',
    locale: 'fr-FR',
    viewport: { width: 420, height: 860 },
    trace: 'retain-on-failure'
  },
  webServer: {
    // --bypass-lock: allowed next to a developer's own `vite preview`, this server uses its own port and only reads dist/.
    command: `npx vite preview --port ${PORT} --strictPort --base /brightnest/ --bypass-lock`,
    url: `http://localhost:${PORT}/brightnest/`,
    reuseExistingServer: false,
    timeout: 60_000
  }
});
