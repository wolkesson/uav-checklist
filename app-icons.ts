import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import type { Plugin } from 'vite'

/**
 * PNG app icons generated from public/favicon.svg at build time (and served by the dev server).
 * iOS ignores SVG icons for the home screen and needs a PNG apple-touch-icon; Android and desktop
 * installs prefer PNG too. PNGs are never committed (.gitignore blocks images), so they are made here.
 *
 * - apple-touch-icon.png (180 px) and icon-maskable-512.png: full-bleed square (iOS and Android
 *   round the corners themselves; transparent corners would turn black).
 * - icon-192.png, icon-512.png: the icon as drawn, rounded corners included.
 */
export const APP_ICONS: { file: string; size: number; fullBleed: boolean }[] = [
  { file: 'apple-touch-icon.png', size: 180, fullBleed: true },
  { file: 'icon-192.png', size: 192, fullBleed: false },
  { file: 'icon-512.png', size: 512, fullBleed: false },
  { file: 'icon-maskable-512.png', size: 512, fullBleed: true },
]

export function appIcons(svgPath = 'public/favicon.svg'): Plugin {
  let pngs: Promise<Map<string, Uint8Array>> | undefined
  const render = () => (pngs ??= (async () => {
    const { initWasm, Resvg } = await import('@resvg/resvg-wasm')
    const require = createRequire(import.meta.url)
    await initWasm(readFileSync(require.resolve('@resvg/resvg-wasm/index_bg.wasm')))
    const svg = readFileSync(svgPath, 'utf8')
    const out = new Map<string, Uint8Array>()
    for (const icon of APP_ICONS) {
      // Full bleed: the background tile without its rounded corners.
      const src = icon.fullBleed ? svg.replace(/(<rect width="512" height="512") rx="\d+"/, '$1') : svg
      const png = new Resvg(src, { fitTo: { mode: 'width', value: icon.size }, font: { loadSystemFonts: false } }).render().asPng()
      out.set(icon.file, png)
    }
    return out
  })())

  return {
    name: 'app-icons',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const name = req.url?.split('?')[0].split('/').pop() ?? ''
        const png = APP_ICONS.some((i) => i.file === name) ? (await render()).get(name) : undefined
        if (!png) return next()
        res.setHeader('Content-Type', 'image/png')
        res.end(png)
      })
    },
    async generateBundle() {
      for (const [fileName, source] of await render()) this.emitFile({ type: 'asset', fileName, source })
    },
  }
}
