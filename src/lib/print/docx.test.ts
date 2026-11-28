import { describe, expect, it } from 'vitest'
import { buildDocx } from './docx'
import { parseFile } from '../io'
import sample from '../../../samples/quadcopter-basic.json'

describe('Word export', () => {
  it('builds a .docx (zip) for every paper size and column count', async () => {
    // The sample's SVG logo needs a browser to draw (tested in e2e); here it is left out.
    const [c] = parseFile(JSON.stringify(sample))
    for (const paper of ['A5', 'A4', 'Letter'] as const) {
      for (const columns of [1, 2] as const) {
        const blob = await buildDocx({ ...c, logo: undefined, print: { paper, columns } })
        const head = new Uint8Array(await blob.slice(0, 2).arrayBuffer())
        expect(String.fromCharCode(...head)).toBe('PK')
        expect(blob.size).toBeGreaterThan(3000)
      }
    }
  })
})
