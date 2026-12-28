#!/usr/bin/env node
// Gate: the built app must contain no code that can reach the network (ADR 0005).
// Scans what users get: dist/ (hosted app and offline zip) and dist-single/uav-checklist.html.
// Run after `npm run build` and `npm run build:single` (npm run e2e and CI do; the release script too).
//
// - No network APIs anywhere: fetch, XMLHttpRequest, WebSocket, EventSource, sendBeacon, WebRTC,
//   workers, importScripts, dynamic import of a URL. The one exception is the service worker of the
//   hosted app and the zip (sw.js, workbox-*.js, registerSW.js): it caches the app's own files from
//   the same server, so it may use fetch and register itself, but holds no absolute URLs.
// - No absolute URLs where a browser would load them: src/href/action/srcset in HTML, url() and
//   @import in CSS, <link rel=preconnect/prefetch/...>. Libraries keep URLs in error messages and
//   XML namespaces (Word export); those are plain strings, never loaded, so they are not flagged.
// - The single file has no service worker and its CSP forbids all connections.
import { readdirSync, readFileSync, existsSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const SW_FILES = /^dist\/(sw\.js|registerSW\.js|workbox-[\w-]+\.js)$/
// URLs that only appear in the service worker library's console messages (never loaded).
const SW_MESSAGE_URLS = ['https://bit.ly/wb-precache']

const NETWORK_APIS = [
  [/\bfetch\s*\(/, 'fetch()'],
  [/\bXMLHttpRequest\b/, 'XMLHttpRequest'],
  [/\bWebSocket\b/, 'WebSocket'],
  [/\bWebTransport\b/, 'WebTransport'],
  [/\bEventSource\b/, 'EventSource'],
  [/\bsendBeacon\b/, 'navigator.sendBeacon'],
  [/\bRTCPeerConnection\b/, 'WebRTC'],
  [/\bimportScripts\s*\(/, 'importScripts()'],
  [/\bnew\s+(Shared)?Worker\s*\(/, 'Worker'],
  [/\bserviceWorker\b/, 'service worker'],
  [/\bimport\s*\(\s*["'`](https?:)?\/\//, 'import() of a URL'],
]
const ABSOLUTE_URL = /(?:https?:)?\/\/[a-z0-9.-]+\.[a-z]{2,}/i
const HTML_LOADS = [
  [/\b(?:src|href|action|formaction|poster|data|srcset)\s*=\s*["']?\s*(?:https?:)?\/\/[^"'\s>]+/gi, 'absolute URL in an HTML attribute'],
  [/<link[^>]+rel\s*=\s*["']?(?:preconnect|dns-prefetch|prefetch|preload|modulepreload|prerender)[^>]*>/gi, 'resource hint'],
  [/<meta[^>]+http-equiv\s*=\s*["']?refresh[^>]*>/gi, 'meta refresh'],
]
const CSS_LOADS = [
  [/url\(\s*["']?\s*(?:https?:)?\/\/[^)]*\)/gi, 'absolute url() in CSS'],
  [/@import\s+(?:url\()?\s*["']?(?:https?:)?\/\//gi, '@import of a URL'],
]

const problems = []
const report = (file, what, sample = '') => problems.push(`${file}: ${what}${sample ? `  [${sample.slice(0, 120)}]` : ''}`)

function files(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name)
    return statSync(p).isDirectory() ? files(p) : [p]
  })
}

/** Inline <script> and <style> bodies of an HTML file, and the markup without them. */
function splitHtml(html) {
  const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1])
  const styles = [...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1])
  const markup = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
  return { scripts, styles, markup }
}

function checkJs(file, code) {
  const sw = SW_FILES.test(file)
  for (const [re, name] of NETWORK_APIS) {
    if (sw && (name === 'fetch()' || name === 'service worker' || name === 'importScripts()')) continue
    const m = re.exec(code)
    if (m) report(file, `uses ${name}`, code.slice(Math.max(0, m.index - 40), m.index + 60))
  }
  if (sw) {
    const rest = SW_MESSAGE_URLS.reduce((c, url) => c.replaceAll(url, ''), code)
    const m = ABSOLUTE_URL.exec(rest)
    if (m) report(file, 'service worker contains an absolute URL', m[0])
  }
}
function checkPatterns(file, text, patterns) {
  for (const [re, name] of patterns) for (const m of text.matchAll(re)) report(file, name, m[0])
}

const targets = ['dist', 'dist-single']
for (const t of targets) if (!existsSync(join(ROOT, t))) {
  console.error(`check-no-network: ${t}/ is missing; run npm run build and npm run build:single first`)
  process.exit(1)
}
let count = 0
for (const abs of targets.flatMap((t) => files(join(ROOT, t)))) {
  const file = relative(ROOT, abs).split('\\').join('/')
  const ext = file.split('.').pop()
  if (!['js', 'mjs', 'html', 'css', 'webmanifest', 'json', 'svg'].includes(ext)) continue
  count++
  const text = readFileSync(abs, 'utf8')
  if (ext === 'js' || ext === 'mjs') checkJs(file, text)
  else if (ext === 'css') checkPatterns(file, text, CSS_LOADS)
  else if (ext === 'html') {
    const { scripts, styles, markup } = splitHtml(text)
    scripts.forEach((s) => checkJs(file, s))
    styles.forEach((s) => checkPatterns(file, s, CSS_LOADS))
    checkPatterns(file, markup, HTML_LOADS)
  } else if (ABSOLUTE_URL.test(text) && ext !== 'svg') report(file, 'absolute URL', ABSOLUTE_URL.exec(text)[0])
}

const single = readFileSync(join(ROOT, 'dist-single/uav-checklist.html'), 'utf8')
const csp = /<meta[^>]+http-equiv="Content-Security-Policy"[^>]+content="([^"]+)"/.exec(single)?.[1] ?? ''
if (!/default-src 'none'/.test(csp) || !/connect-src 'none'/.test(csp)) report('dist-single/uav-checklist.html', `CSP must forbid connections, got: ${csp || 'none'}`)

if (problems.length) {
  console.error(`check-no-network: FAILED, network access found in the build:\n  ${problems.join('\n  ')}`)
  process.exit(1)
}
console.log(`check-no-network passed (${count} files in dist/ and dist-single/: no network APIs outside the service worker, no absolute URLs that load)`)
