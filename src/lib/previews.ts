/**
 * Hidden "available previews" list (tap the version label 10 times).
 * The app asks its own site (`api/previews`, the Worker in worker/index.ts, ADR 0005) for the
 * open pull requests; the Worker asks GitHub. So the app never contacts another host, and networks
 * that block github.com still get the list. Each Cloudflare preview address is derived from the
 * branch name (see CLAUDE.md). It runs only when asked for; offline, airgapped or in the offline
 * package (no Worker) it shows a message instead.
 */
import type { PullSummary } from './pulls'

export { REPO, type PullSummary } from './pulls'
export const PREVIEW_DOMAIN = 'henrik-wolkesson.workers.dev'
export const PRODUCTION_URL = `https://uav-checklist.${PREVIEW_DOMAIN}`
/** Relative, like every other path in the app. */
export const PREVIEWS_API = 'api/previews'

/** Cloudflare preview address for a branch: "/" and other characters become "-". */
export function previewUrl(branch: string): string {
  const label = branch.toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '')
  return `https://${label}-uav-checklist.${PREVIEW_DOMAIN}`
}

export interface Preview extends PullSummary { url: string }

export function toPreviews(pulls: PullSummary[]): Preview[] {
  return pulls.map((p) => ({ number: p.number, title: p.title, branch: p.branch, url: previewUrl(p.branch), prUrl: p.prUrl }))
}

export type PreviewResult = { ok: true; previews: Preview[] } | { ok: false; message: string }

const NOT_HERE = 'The list of previews is only available on the hosted version (it needs the internet).'

export async function fetchPreviews(fetcher: typeof fetch = fetch): Promise<PreviewResult> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { ok: false, message: 'No internet connection. The list of previews needs the internet.' }
  }
  try {
    const res = await fetcher(PREVIEWS_API, { headers: { Accept: 'application/json' } })
    if (res.status === 429) return { ok: false, message: 'GitHub limits how often this can be checked. Try again later.' }
    if (res.status === 502) return { ok: false, message: "The server couldn't get the list from GitHub. Try again later." }
    // The offline package and local servers have no Worker: 404, or the app page instead of JSON.
    if (!res.ok || !(res.headers.get('Content-Type') ?? '').includes('application/json')) return { ok: false, message: NOT_HERE }
    return { ok: true, previews: toPreviews((await res.json()) as PullSummary[]) }
  } catch {
    return { ok: false, message: "Can't reach the server. The list of previews needs an internet connection." }
  }
}
