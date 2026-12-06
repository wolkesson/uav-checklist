import { beforeEach, describe, expect, it } from 'vitest'
import worker from './index.ts'
import { CACHE_MS, clearCache, previews, type Env } from './previews.ts'

const pull = { number: 7, title: 'Thing', html_url: 'https://github.com/x/pull/7', head: { ref: 'feat/thing' }, user: { login: 'someone' }, body: 'long text' }
const github = (status: number, body: unknown = [pull], headers: Record<string, string> = {}) => {
  const calls: { url: string; headers: Record<string, string> }[] = []
  const f = (async (url: string, init: { headers: Record<string, string> }) => {
    calls.push({ url, headers: init.headers })
    return new Response(JSON.stringify(body), { status, headers })
  }) as unknown as typeof fetch
  return { f, calls }
}

beforeEach(clearCache)

describe('worker /api/previews', () => {
  it('asks GitHub for open pull requests and passes on only what the list shows', async () => {
    const { f, calls } = github(200)
    const res = await previews({}, f, 0)
    expect(res.status).toBe(200)
    expect(res.headers.get('Content-Type')).toContain('application/json')
    expect(await res.json()).toEqual([{ number: 7, title: 'Thing', branch: 'feat/thing', prUrl: 'https://github.com/x/pull/7' }])
    expect(calls[0].url).toBe('https://api.github.com/repos/wolkesson/uav-checklist/pulls?state=open&per_page=50')
    expect(calls[0].headers['User-Agent']).toBeTruthy()
    expect(calls[0].headers.Authorization).toBeUndefined()
  })
  it('uses the token secret when there is one', async () => {
    const { f, calls } = github(200)
    await previews({ GITHUB_TOKEN: 't0ken' }, f, 0)
    expect(calls[0].headers.Authorization).toBe('Bearer t0ken')
  })
  it('keeps the answer for a while', async () => {
    const { f, calls } = github(200)
    await previews({}, f, 0)
    await previews({}, f, CACHE_MS - 1)
    expect(calls).toHaveLength(1)
    await previews({}, f, CACHE_MS)
    expect(calls).toHaveLength(2)
  })
  it('reports rate limits and errors without caching them', async () => {
    expect((await previews({}, github(403, {}, { 'x-ratelimit-remaining': '0' }).f, 0)).status).toBe(429)
    expect((await previews({}, github(429).f, 0)).status).toBe(429)
    expect((await previews({}, github(403).f, 0)).status).toBe(502)
    expect((await previews({}, github(500).f, 0)).status).toBe(502)
    const down = (async () => { throw new TypeError('network') }) as unknown as typeof fetch
    expect((await previews({}, down, 0)).status).toBe(502)
    expect((await previews({}, github(200).f, 0)).status).toBe(200)
  })
  it('sends everything else to the static files', async () => {
    let served = ''
    const env: Env = { ASSETS: { fetch: async (r: Request) => { served = r.url; return new Response('page') } } }
    expect(await (await worker.fetch(new Request('https://x.dev/index.html'), env)).text()).toBe('page')
    expect(served).toBe('https://x.dev/index.html')
    expect((await worker.fetch(new Request('https://x.dev/api/other'), env)).status).toBe(404)
    expect((await worker.fetch(new Request('https://x.dev/api/previews', { method: 'POST' }), env)).status).toBe(405)
  })
})
