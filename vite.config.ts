import { readFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig } from 'vitest/config'

const version = (name: string): string => JSON.parse(readFileSync(`node_modules/${name}/package.json`, 'utf8')).version
// Names the caches of the background-removal engine and model, so an upgrade does not leave the old ones behind.
const bgVersion = `${version('@imgly/background-removal')}-${version('onnxruntime-web')}`

export default defineConfig({
  define: { __BG_VERSION__: JSON.stringify(bgVersion) },
  base: '/wardrobe/',
  plugins: [
    react(),
    VitePWA({
      // "prompt" without a prompt: a new version waits until the app is closed and takes over on the
      // next launch, so the page never reloads under a half-filled form.
      registerType: 'prompt',
      injectRegister: 'auto',
      includeAssets: ['icons/icon.svg', 'icons/apple-touch-icon.png'],
      manifest: {
        name: 'Гардероб',
        short_name: 'Гардероб',
        description: 'Усі твої речі в одному місці: що є і де лежить.',
        lang: 'uk',
        display: 'standalone',
        start_url: '/wardrobe/',
        scope: '/wardrobe/',
        theme_color: '#ff7a1a',
        background_color: '#ecebe8',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Take control of the page on the very first visit, so the model downloaded in that session is
        // cached. Without skipWaiting this does not affect updates: a new version still waits for a restart.
        clientsClaim: true,
        // The app shell is cached up front. The background-removal engine (tens of megabytes) is not:
        // it is cached the first time it is used, after the user agreed to the download.
        globPatterns: ['**/*.{html,css,js,svg,png,webmanifest}'],
        globIgnores: ['**/ort*', '**/worker-*'],
        runtimeCaching: [
          {
            urlPattern: ({ url, sameOrigin }) => sameOrigin && /\/assets\/(ort|worker-)/.test(url.pathname),
            handler: 'CacheFirst',
            options: { cacheName: `bg-engine-${bgVersion}` },
          },
          {
            urlPattern: ({ url }) => url.hostname === 'staticimgly.com',
            handler: 'CacheFirst',
            options: { cacheName: `bg-model-${bgVersion}`, cacheableResponse: { statuses: [0, 200] } },
          },
        ],
      },
    }),
  ],
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    restoreMocks: true,
  },
})
