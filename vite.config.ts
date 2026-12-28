import { svelte } from '@sveltejs/vite-plugin-svelte'
import { defineConfig } from 'vitest/config'
import { VitePWA } from 'vite-plugin-pwa'
import { viteSingleFile } from 'vite-plugin-singlefile'
import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { appIcons } from './app-icons.ts'
import { singleFile } from './single-file.ts'

/**
 * Build info shown faded in the corner of the app. Cloudflare's build system sets
 * WORKERS_CI_BRANCH / WORKERS_CI_COMMIT_SHA; elsewhere we ask git, and fall back to nothing.
 */
function git(cmd: string): string {
  try { return execSync(`git ${cmd}`, { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim() } catch { return '' }
}
const version = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version as string
const branch = process.env.WORKERS_CI_BRANCH || git('branch --show-current')
const commit = (process.env.WORKERS_CI_COMMIT_SHA || git('rev-parse HEAD')).slice(0, 7)

const define = {
  __APP_VERSION__: JSON.stringify(version),
  __APP_BRANCH__: JSON.stringify(branch),
  __APP_COMMIT__: JSON.stringify(commit),
}

// base: './' keeps every asset path relative, so the same build works on
// Cloudflare Pages, in a sub-folder, or from a local server in an airgapped network.
export default defineConfig(({ mode }) => mode === 'single' ? {
  // `npm run build:single`: one HTML file with everything inlined, opened straight from disk
  // (file://) on a machine with no Node or Python. No service worker or app install there.
  base: './',
  define,
  publicDir: false,
  build: { outDir: 'dist-single', assetsInlineLimit: () => true, modulePreload: { polyfill: false } },
  plugins: [svelte(), singleFile(version), viteSingleFile({ removeViteModuleLoader: true })],
} : {
  base: './',
  define,
  // Never inline fonts as data: URLs: the CSP (public/_headers) only allows fonts from 'self'.
  // No modulepreload polyfill: it was the only network call in the app bundle, and all supported browsers
  // preload modules themselves (scripts/check-no-network.mjs and src/no-network.test.ts are the gate).
  build: { assetsInlineLimit: (file) => (file.endsWith('.woff2') ? false : undefined), modulePreload: { polyfill: false } },
  server: { host: process.env.CODESPACES || process.env.REMOTE_CONTAINERS ? true : 'localhost' },
  plugins: [
    svelte(),
    appIcons(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg'],
      manifest: {
        name: 'UAV Checklist',
        short_name: 'UAV Checklist',
        description: 'Write and run checklists for UAV flights. Works offline.',
        theme_color: '#24221f',
        background_color: '#f7f6f2',
        display: 'standalone',
        start_url: '.',
        scope: '.',
        icons: [
          { src: 'favicon.svg', sizes: 'any', type: 'image/svg+xml' },
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      // Fonts: only the Latin and Latin Extended files are kept for offline use (they cover the
      // languages the app is used in); other scripts load when online, else fall back to system fonts.
      workbox: { globPatterns: ['**/*.{js,css,html,svg,json}', '*.png', '**/*-latin-*.woff2', '**/*-latin-ext-*.woff2'] },
    }),
  ],
  // jsdom: importing a checklist with an SVG logo (the sample has one) needs the browser's XML parser.
  test: { include: ['src/**/*.test.ts'], environment: 'jsdom' },
})
