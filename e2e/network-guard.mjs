// Gate (ADR 0007), at run time: every request that leaves the app's own files is blocked and
// recorded, and the test fails if there was one. Service worker requests are included.
// Chromium also gets a host resolver that resolves nothing but the local test server, so a
// request that got past the browser hooks still could not reach another host.

/** Launch options: no DNS for anything but 127.0.0.1 / localhost. */
export const NO_DNS_ARGS = ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost']

/**
 * Blocks and records requests in `ctx` whose URL `isAllowed` rejects. Returns the live list of
 * blocked URLs; check it at the end of the test.
 */
export async function guardNetwork(ctx, isAllowed) {
  const blocked = []
  const note = (url) => { if (!blocked.includes(url)) blocked.push(url) }
  ctx.on('request', (r) => { if (!isAllowed(r.url())) note(r.url()) })
  await ctx.route((url) => !isAllowed(url.href), (route) => { note(route.request().url()); return route.abort('blockedbyclient') })
  return blocked
}

/** data: and blob: URLs never leave the browser. */
export const isInBrowser = (url) => url.startsWith('data:') || url.startsWith('blob:')
