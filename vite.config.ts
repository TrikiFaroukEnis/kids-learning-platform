import { defineConfig } from 'vitest/config';
import preact from '@preact/preset-vite';
import { serviceWorker } from './tools/vite-plugin-sw.ts';

// `base: './'` keeps every URL relative so the build works at the root of a domain
// and under a GitHub Pages project path (https://<user>.github.io/<repo>/).
export default defineConfig({
  base: './',
  plugins: [preact(), serviceWorker()],
  // `checks.pluginTimings` only warns about slow plugin timings.
  // One chunk per language pack (≈ 1300–1700 words each): smaller files, cached separately.
  build: {
    target: 'es2022',
    assetsInlineLimit: 0,
    rolldownOptions: {
      checks: { pluginTimings: false },
      output: {
        codeSplitting: {
          groups: ['ar', 'en', 'fr', 'es'].map(lang => ({ name: `content-${lang}`, test: new RegExp(`src[\\\\/]content[\\\\/]${lang}[\\\\/]`) }))
        }
      }
    }
  },
  test: {
    environment: 'jsdom',
    include: ['tests/**/*.test.{ts,tsx}'],
    restoreMocks: true
  }
});
