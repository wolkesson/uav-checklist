/**
 * Cloudflare Worker for the hosted app (ADR 0005). Static files are served by Cloudflare's asset
 * server as before; only /api/* reaches this code (`run_worker_first` in wrangler.jsonc).
 *
 * GET /api/previews: the open pull requests, asked from GitHub here on the server, so the app
 * itself only talks to its own site (networks that block github.com still get the list).
 * The answer is kept for a short while to stay well under GitHub's rate limit. An optional
 * GITHUB_TOKEN secret (read-only, public repo) raises that limit.
 *
 * The offline package has no Worker: there the request fails and the app shows a message.
 */
import { previews, type Env } from './previews.ts'

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url)
    if (pathname === '/api/previews') {
      return request.method === 'GET' ? previews(env) : new Response('Method not allowed', { status: 405, headers: { Allow: 'GET' } })
    }
    if (pathname.startsWith('/api/')) return new Response('Not found', { status: 404 })
    return env.ASSETS.fetch(request)
  },
}
