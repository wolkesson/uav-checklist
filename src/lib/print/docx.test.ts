import { describe, expect, it } from 'vitest'
import { unzipSync, strFromU8 } from 'fflate'
import { buildDocx } from './docx'
import { parseFile } from '../io'
import sample from '../../../samples/quadcopter-basic.json'

describe('Word export', () => {
  it('builds a .docx (zip) for every paper size and column count', async () => {
    const [c] = parseFile(JSON.stringify(sample)).checklists
    for (const paper of ['A5', 'A4', 'Letter'] as const) {
      for (const columns of [1, 2] as const) {
        const blob = await buildDocx({ ...c, print: { paper, columns } })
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

  it('gives symbols that Arial lacks (the hourglass) a symbol font, and keeps arrows and ² in Arial', async () => {
    const c = { id: 'h', title: 'Symbols', revision: 1, updatedAt: '', sections: [{ id: 's', title: 'Wait', items: [
      { id: 'i', kind: 'check' as const, text: 'Wait \u231B\uFE0E 30 s \u2191\u2193\u2190\u2192 m\u00B2', expected: '\u231B' }] }] }
    const xml = strFromU8(unzipSync(new Uint8Array(await (await buildDocx(c)).arrayBuffer()))['word/document.xml'])
    const runs = xml.split('<w:r>').slice(1)
    const hourglass = runs.filter((r) => r.includes('\u231B'))
    expect(hourglass).toHaveLength(2)
    for (const r of hourglass) expect(r).toContain('w:ascii="Segoe UI Symbol"')
    const text = runs.find((r) => r.includes('30 s'))!
    expect(text).toContain('w:ascii="Arial"')
    expect(text).toContain('\u2191\u2193\u2190\u2192 m\u00B2')
  })
})
