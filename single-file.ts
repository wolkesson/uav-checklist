import { readFileSync, renameSync } from 'node:fs'
import type { Plugin } from 'vite'

/**
 * Extras for the single-file build (`npm run build:single`, vite-plugin-singlefile does the inlining):
 *
 * - Fonts: only the Latin and Latin Extended files are inlined (the same ones the offline service
 *   worker keeps); other scripts fall back to system fonts. Saves about 300 kB.
 * - public/favicon.svg (tab icon and the app header) becomes a data: URL; there is no public folder.
 * - index.html: the home screen icon dropped, and a Content-Security-Policy
 *   added as a meta tag. There is no server to send headers, so this replaces public/_headers:
 *   everything is inline and nothing may be fetched from the network.
 * - The file is written as dist-single/uav-checklist.html.
 */
export const SINGLE_FILE_CSP = [
  "default-src 'none'",
  "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline'",
  'img-src data: blob:',
  'font-src data:',
  "connect-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ')

const KEEP_FONT = /-latin(-ext)?-wght-/

export function singleFile(version: string, outDir = 'dist-single'): Plugin {
  const icon = () => `data:image/svg+xml;base64,${readFileSync('public/favicon.svg').toString('base64')}`
  return {
    name: 'uav-single-file',
    apply: 'build',
    enforce: 'pre', // filter the fonts before Vite inlines their files
    transform(code, id) {
      if (id.endsWith('.svelte') && code.includes('"./favicon.svg"')) return code.replaceAll('"./favicon.svg"', `"${icon()}"`)
      if (!/@fontsource-variable[\\/].*\.css$/.test(id)) return
      return code.replace(/(\/\*[^*]*\*\/\s*)?@font-face\s*\{[^}]*\}/g, (face) => {
        const url = /url\(([^)]+)\)/.exec(face)?.[1] ?? ''
        return KEEP_FONT.test(url) ? face : ''
      })
    },
    transformIndexHtml(html) {
      return html
        .replace(/<meta charset="UTF-8" \/>/, `$&\n    <meta http-equiv="Content-Security-Policy" content="${SINGLE_FILE_CSP}" />`)
        .replace('href="./favicon.svg"', `href="${icon()}"`)
        .replace(/\s*<!--[^>]*-->\s*<link rel="apple-touch-icon"[^>]*>/, '')
        .replace('<title>UAV Checklist</title>', `<title>UAV Checklist</title>\n    <meta name="generator" content="uav-checklist ${version} single file" />`)
    },
    closeBundle() {
      renameSync(`${outDir}/index.html`, `${outDir}/uav-checklist.html`)
    },
  }
}
