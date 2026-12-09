import { describe, expect, it } from 'vitest'
import { fetchPreviews, previewUrl } from './previews'

const reply = (status: number, body: unknown, type = 'application/json; charset=utf-8') =>
  new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers: { 'Content-Type': type } })
const response = (status: number, body: unknown, type?: string) => (async () => reply(status, body, type)) as unknown as typeof fetch

describe('previews', () => {
  it('derives the preview address from the branch name', () => {
    expect(previewUrl('feat/list-icons')).toBe('https://feat-list-icons-uav-checklist.henrik-wolkesson.workers.dev')
    expect(previewUrl('Fix/Logo_Upload')).toBe('https://fix-logo-upload-uav-checklist.henrik-wolkesson.workers.dev')
  })
  it('asks its own site and lists open pull requests with their previews', async () => {
    let asked = ''
    const f = (async (url: string) => { asked = url; return reply(200, [{ number: 22, title: 'Version', branch: 'feat/version-tag', prUrl: 'https://github.com/x/pull/22' }]) }) as unknown as typeof fetch
    const r = await fetchPreviews(f)
    expect(asked).toBe('api/previews')
    expect(r).toEqual({ ok: true, previews: [{ number: 22, title: 'Version', branch: 'feat/version-tag',
      url: 'https://feat-version-tag-uav-checklist.henrik-wolkesson.workers.dev', prUrl: 'https://github.com/x/pull/22' }] })
  })
  it('explains rate limits, GitHub errors, no Worker and no connection', async () => {
    expect(await fetchPreviews(response(429, {}))).toMatchObject({ ok: false, message: expect.stringContaining('limits') })
    expect(await fetchPreviews(response(502, {}))).toMatchObject({ ok: false, message: expect.stringContaining("couldn't get the list") })
    expect(await fetchPreviews(response(404, 'Not found', 'text/plain'))).toMatchObject({ ok: false, message: expect.stringContaining('hosted version') })
    // A local server that answers every path with the app page.
    expect(await fetchPreviews(response(200, '<!doctype html>', 'text/html'))).toMatchObject({ ok: false, message: expect.stringContaining('hosted version') })
    const offline = (async () => { throw new TypeError('Failed to fetch') }) as unknown as typeof fetch
    expect(await fetchPreviews(offline)).toMatchObject({ ok: false, message: expect.stringContaining("Can't reach the server") })
  })
})
