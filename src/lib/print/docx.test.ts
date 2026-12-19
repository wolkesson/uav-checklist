import { describe, expect, it } from 'vitest'
import { unzipSync, strFromU8 } from 'fflate'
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

  it('frames GUI buttons and makes menu items bold', async () => {
    const c = { id: 'g', title: 'GUI', revision: 1, updatedAt: '', sections: [{ id: 's', title: 'Land', items: [
      { id: 'i', kind: 'check' as const, text: 'Press [Land] or go to [Mode > RTL]', expected: '' }] }] }
    const xml = strFromU8(unzipSync(new Uint8Array(await (await buildDocx(c)).arrayBuffer()))['word/document.xml'])
    const run = (t: string) => xml.split('<w:r>').find((r) => r.includes(`>${t}<`)) ?? ''
    expect(run('\u00A0Land\u00A0')).toContain('<w:bdr')
    expect(run('Mode')).toContain('<w:b/>')
    expect(run('Mode')).not.toContain('<w:bdr')
    expect(xml).toContain(' › ')
  })
})
