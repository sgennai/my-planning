import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// Navigation 2.2 preview (VITE_PREVIEW): its own name and icon, so an installed preview can't be mistaken for
// ROUTINE. A build without the flag is unchanged.
const PREVIEW = !!process.env.VITE_PREVIEW
const previewHtml = {
  name: 'preview-identity',
  transformIndexHtml(html: string) {
    if (!PREVIEW) return html
    return html
      .replace('<title>My Planning</title>', '<title>ROUTINE · Glass Preview</title>')
      .replace('content="My Planning"', 'content="Glass Preview"')
      .replace('/apple-touch-icon.png?v=2', '/preview-touch-icon.png?v=1')
      .replace('/favicon-64.png', '/preview-favicon.png')
      .replace('<meta charset="UTF-8" />', '<meta charset="UTF-8" />\n  <meta name="robots" content="noindex, nofollow" />')
  },
}

// The V3 Coaching pilot's local build (PILOT_LOCAL, pilot/build.mjs): it asks for nothing outside this
// computer, not the typefaces (the system's stand in) nor Google's sign-in script, and its title says what it
// is. A build without the variable is unchanged.
const PILOT_LOCAL = !!process.env.PILOT_LOCAL
const pilotHtml = {
  name: 'pilot-local',
  transformIndexHtml(html: string) {
    if (!PILOT_LOCAL) return html
    return html
      .replace(/\s*<link rel="preconnect" href="https:\/\/fonts\.[^"]+"[^>]*\/>/g, '')
      .replace(/\s*<link rel="stylesheet" href="https:\/\/fonts\.googleapis\.com[^>]*\/>/, '')
      .replace(/\s*<script src="https:\/\/accounts\.google\.com[^>]*><\/script>/, '')
      .replace('<title>My Planning</title>', '<title>My Planning · V3 pilot (local)</title>')
      .replace('<meta charset="UTF-8" />', '<meta charset="UTF-8" />\n  <meta name="robots" content="noindex, nofollow" />')
  },
}

// https://vite.dev/config/
export default defineConfig({
  base: '/',
  plugins: [
    react(),
    previewHtml,
    pilotHtml,
    VitePWA({
      registerType: 'autoUpdate',
      workbox: {
        // /api is the server's (the Intelligence feeds): never answered with
        // the app shell, never cached here. The app keeps its own copy.
        // The pilot's local build also leaves its own pages (the Simulation) to the server.
        navigateFallbackDenylist: [/^\/api\//, ...(PILOT_LOCAL ? [/^\/__pilot\//] : [])],
        // The photographs are deliberately *not* precached — 4.4 MB on an
        // iPad 7th gen would make the first install crawl, and a tile whose
        // image fails simply draws its plate instead. They are cached the
        // first time they are shown, so the dashboard keeps its photography
        // when the wifi drops.
        runtimeCaching: [
          {
            urlPattern: /\/routine\/[^/]+\.webp$/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'routine-photos',
              expiration: { maxEntries: 140, maxAgeSeconds: 60 * 60 * 24 * 120 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          // The typefaces, kept for a launch without a network: their stylesheet answered from here at once and
          // refreshed behind (index.html no longer waits for it), the font files kept once fetched. Both come with
          // CORS, and only readable answers are kept: an opaque one can't serve a CORS request for the same address.
          {
            urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/,
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'routine-fonts-css',
              expiration: { maxEntries: 4 },
              cacheableResponse: { statuses: [200] },
            },
          },
          {
            urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'routine-fonts',
              expiration: { maxEntries: 30, maxAgeSeconds: 60 * 60 * 24 * 365 },
              cacheableResponse: { statuses: [200] },
            },
          },
        ],
      },
      includeAssets: ['favicon.svg', 'favicon-64.png', 'icon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: PREVIEW ? 'ROUTINE Glass Preview' : 'My Planning',
        short_name: PREVIEW ? 'Glass Preview' : 'My Planning',
        description: 'Daily routine and portfolio dashboard',
        // Opens as a standalone app from the iPad Home Screen.
        display: 'standalone',
        // The dashboard reads in both orientations, so neither is locked.
        orientation: 'any',
        start_url: '/',
        scope: '/',
        background_color: '#F5F6F8',
        theme_color: '#F5F6F8',
        icons: PREVIEW ? [
          { src: 'preview-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'preview-512.png', sizes: '512x512', type: 'image/png' },
        ] : [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          // Android adaptive icons crop to a circle; the artwork has enough
          // padding inside its rounded square to survive the mask.
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ]
      }
    })
  ],
  // Local development only: /api goes to `wrangler pages dev` on 8788, which
  // runs functions/ with the key from .dev.vars. Start it with the throwaway
  // login dev/dev (see CLAUDE.md, "Intelligence"); this passes that login on.
  server: {
    proxy: {
      '/api': { target: 'http://localhost:8788', headers: { Authorization: `Basic ${btoa('dev:dev')}` } },
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/setupTests.ts'],
    globals: true,
    // The suite describes the app as it is with V3 off (the way back by configuration); V3's own parts are
    // tested by their components and modules, and the V3 build by the browser checks (pilot/checks).
    env: { VITE_V3: 'false' },
  }
})
