/**
 * GET /api/previews for the Worker (index.ts, ADR 0005): the open pull requests, asked from GitHub
 * here on the server. Kept apart from index.ts because the Workers runtime treats every named
 * export of the entry module as an entry point.
 */
import { REPO, type PullSummary } from '../src/lib/pulls.ts'

export interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> }
  GITHUB_TOKEN?: string
}

const PULLS_URL = `https://api.github.com/repos/${REPO}/pulls?state=open&per_page=50`
export const CACHE_MS = 2 * 60 * 1000

interface GitHubPull { number: number; title: string; html_url: string; head: { ref: string } }

let cached: { at: number; body: string } | null = null
/** For tests. */
export function clearCache() { cached = null }

const json = (body: string, status = 200, maxAge = 0) => new Response(body, {
  status,
  headers: {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': maxAge ? `public, max-age=${maxAge}` : 'no-store',
    'X-Content-Type-Options': 'nosniff',
  },
})

export async function previews(env: Pick<Env, 'GITHUB_TOKEN'>, fetcher: typeof fetch = fetch, now = Date.now()): Promise<Response> {
  if (cached && now - cached.at < CACHE_MS) return json(cached.body, 200, 60)
  let res: Response
  try {
    res = await fetcher(PULLS_URL, { headers: {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'uav-checklist-previews',
      ...(env.GITHUB_TOKEN ? { Authorization: `Bearer ${env.GITHUB_TOKEN}` } : {}),
    } })
  } catch {
    return json(JSON.stringify({ error: 'unreachable' }), 502)
  }
  // GitHub's rate limit: 429, or 403 with no requests left. Any other 403 is an error.
  if (res.status === 429 || (res.status === 403 && res.headers.get('x-ratelimit-remaining') === '0')) {
    return json(JSON.stringify({ error: 'rate-limited' }), 429)
  }
  if (!res.ok) return json(JSON.stringify({ error: 'github', status: res.status }), 502)
  // Only what the list shows: nothing else from GitHub is passed on.
  const list: PullSummary[] = ((await res.json()) as GitHubPull[])
    .map((p) => ({ number: p.number, title: p.title, branch: p.head.ref, prUrl: p.html_url }))
  cached = { at: now, body: JSON.stringify(list) }
  return json(cached.body, 200, 60)
}
