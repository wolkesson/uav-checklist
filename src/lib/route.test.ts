import { describe, expect, it } from 'vitest'
import { formatHash, parseHash, type View } from './route'

describe('route', () => {
  it('round-trips views through the hash', () => {
    const views: View[] = [{ name: 'list' }, { name: 'import' }, { name: 'edit', id: 'a b/c' }, { name: 'run', id: 'x' }, { name: 'print', id: 'y' },
      { name: 'run', id: 'a/b', rev: 'draft' }, { name: 'print', id: 'x', rev: 3 }, { name: 'run', id: 'x', rev: 0 }]
    for (const v of views) expect(parseHash(formatHash(v))).toEqual(v)
  })
  it('falls back to the list for unknown hashes', () => {
    for (const h of ['', '#', '#/', '#/edit/', '#/import/x', '#/delete/x', '#/run/x/y', 'garbage']) expect(parseHash(h)).toEqual({ name: 'list' })
  })
})
