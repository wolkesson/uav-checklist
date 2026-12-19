import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { SINGLE_FILE_CSP } from '../single-file'

/**
 * Gate (ADR 0007): the app never contacts the network. This test checks the source; the build is
 * checked by scripts/check-no-network.mjs and the running app by the e2e tests, which block and
 * report every request that leaves the app's own files.
 */
const ROOT = join(import.meta.dirname, '..')

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) return sourceFiles(p)
    return /\.(ts|svelte|css|html)$/.test(name) && !/\.test\.ts$/.test(name) ? [p] : []
  })
}
const APP_SOURCES = [...sourceFiles(join(ROOT, 'src')), join(ROOT, 'index.html'), join(ROOT, 'single-file.ts'), join(ROOT, 'vite.config.ts')]

// The only absolute URL the app may contain: the SVG namespace, an identifier that is never loaded.
const ALLOWED_URLS = new Set(['http://www.w3.org/2000/svg'])

const NETWORK_APIS: [RegExp, string][] = [
  [/\bfetch\s*\(/, 'fetch()'],
  [/\bXMLHttpRequest\b/, 'XMLHttpRequest'],
  [/\bWebSocket\b/, 'WebSocket'],
  [/\bWebTransport\b/, 'WebTransport'],
  [/\bEventSource\b/, 'EventSource'],
  [/\bsendBeacon\b/, 'navigator.sendBeacon'],
  [/\bRTCPeerConnection\b/, 'WebRTC'],
  [/\bimportScripts\b/, 'importScripts'],
  [/\bnew\s+(Shared)?Worker\s*\(/, 'Worker'],
  [/\bnavigator\.serviceWorker\b/, 'service worker (only the PWA plugin may register one)'],
  [/\bwindow\.open\s*\(/, 'window.open()'],
  [/\bimport\s*\(\s*["'`](https?:)?\/\//, 'import() of a URL'],
  [/\brel\s*=\s*["']?(preconnect|dns-prefetch|prefetch|prerender)/, 'resource hint'],
]

describe('no network access', () => {
  it.each(APP_SOURCES.map((f) => [f.slice(ROOT.length + 1), f]))('%s uses no network API', (_name, file) => {
    const code = readFileSync(file, 'utf8')
    const found = NETWORK_APIS.filter(([re]) => re.test(code)).map(([, what]) => what)
    expect(found).toEqual([])
  })

  it.each(APP_SOURCES.map((f) => [f.slice(ROOT.length + 1), f]))('%s contains no URL to another host', (_name, file) => {
    const urls = readFileSync(file, 'utf8').match(/(?:https?:)?\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)+[^\s'"`)<>]*/gi) ?? []
    expect(urls.filter((u) => !ALLOWED_URLS.has(u))).toEqual([])
  })

  /** A CSP's directives as a map: directive -> sources. */
  const parseCsp = (csp: string) => new Map(csp.split(';').map((d) => d.trim().split(/\s+/)).filter((d) => d[0]).map(([k, ...v]) => [k, v]))
  const LOCAL_SOURCES = new Set(["'self'", "'none'", "'unsafe-inline'", 'data:', 'blob:'])

  it('the hosted CSP (public/_headers) allows only the app’s own server, no other host', () => {
    const csp = /Content-Security-Policy:\s*(.+)/.exec(readFileSync(join(ROOT, 'public/_headers'), 'utf8'))?.[1] ?? ''
    const directives = parseCsp(csp)
    expect(directives.get('default-src')).toEqual(["'self'"])
    expect(directives.get('connect-src')).toEqual(["'self'"])
    for (const [name, sources] of directives) {
      if (name === 'frame-ancestors') continue
      expect(sources.filter((s) => !LOCAL_SOURCES.has(s)), name).toEqual([])
    }
  })

  it('the single file’s CSP forbids every connection', () => {
    const directives = parseCsp(SINGLE_FILE_CSP)
    expect(directives.get('default-src')).toEqual(["'none'"])
    expect(directives.get('connect-src')).toEqual(["'none'"])
    for (const [name, sources] of directives) expect(sources.filter((s) => !LOCAL_SOURCES.has(s)), name).toEqual([])
  })

  it('the hosting config has no server code (static files only)', () => {
    const wrangler = readFileSync(join(ROOT, 'wrangler.jsonc'), 'utf8')
    expect(wrangler).not.toMatch(/"main"\s*:/)
  })
})
