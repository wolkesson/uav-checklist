import { describe, expect, it, vi } from 'vitest'
import { PDFDocument, PDFPage } from 'pdf-lib'
import { buildPdf } from './pdf'
import { parseFile } from '../io'
import { newId, type Checklist, type PrintableChecklist } from '../model'
import sample from '../../../samples/quadcopter-basic.json'
import { SYMBOLS } from '../format'

// 2x1 px PNG, generated, so no real logo is ever needed in the repo.
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAAEUlEQVR4nGP4z8DwnwEIGAEAHPAD/dK8i6IAAAAASUVORK5CYII='

const item = (text: string, extra: object = {}) => ({ id: newId(), kind: 'check' as const, text, expected: 'CHECK', ...extra })

describe('PDF export', () => {
  it('builds a PDF for every paper size and column count', async () => {
    const [c] = parseFile(JSON.stringify(sample)).checklists
    for (const paper of ['A5', 'A4', 'Letter'] as const) {
      for (const columns of [1, 2] as const) {
        const bytes = await buildPdf({ ...c, print: { paper, columns } })
        expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-')
        expect((await PDFDocument.load(bytes)).getPageCount()).toBeGreaterThan(0)
      }
    }
  })

  it('handles every item type, box style, formatting, logo and unsupported characters', async () => {
    const c: Checklist = {
      id: 'x', title: '**Test** 1^st^ — ≥ ✓', revision: 3, revisionDate: '2026-11-27', updatedAt: '',
      effectivity: 'Effectivity: Rädda, Larma, Släck', print: { paper: 'A5', columns: 2 },
      sections: [
        { id: 's1', title: 'Normal', items: [item('Parent'), item('Bullet one', { indent: 1 }), item('*Italic* critical', { type: 'critical' }), item('Press [Land], then [Maps > Elevation Database > Download] and [Delete]', { expected: '[OK]' })] },
        { id: 's2', title: '1^st^ flight', style: 'info', items: [item('A long description that has to wrap over several lines in a narrow column', { expected: 'A LONG EXPECTED VALUE TOO' })] },
        { id: 's3', title: 'Crash', style: 'emergency', items: [item('On abort', { type: 'abort', expected: 'LAND' })] },
      ],
    }
    const bytes = await buildPdf(c, PNG)
    const doc = await PDFDocument.load(bytes)
    expect(doc.getPageCount()).toBe(1)
    expect(doc.getTitle()).toBe('Test 1st — ≥ ✓')
  })

  it('paginates a long checklist onto several pages', async () => {
    const items = Array.from({ length: 150 }, (_, i) => item(`Item ${i}`))
    const c: Checklist = { id: 'y', title: 'Long', revision: 1, updatedAt: '', sections: [{ id: 's', title: 'All', items }] }
    expect((await PDFDocument.load(await buildPdf(c, PNG))).getPageCount()).toBeGreaterThan(1)
  })

  /** What is drawn as text, piece by piece, and the number of shapes. */
  async function drawn(c: Partial<PrintableChecklist>) {
    const text = vi.spyOn(PDFPage.prototype, 'drawText')
    const shape = vi.spyOn(PDFPage.prototype, 'drawSvgPath')
    try {
      const bytes = await buildPdf({ id: 'z', title: 'T', revision: 7, revisionDate: '2026-02-03', updatedAt: '', sections: [], ...c })
      return { bytes, shapes: shape.mock.calls.length, text: text.mock.calls.map(([t, o]) => ({ t, x: o!.x!, size: o!.size!, y: o!.y!, font: o!.font! })) }
    } finally { text.mockRestore(); shape.mockRestore() }
  }

  it('prints arrows, minus, ticks and the pause sign instead of "?"', async () => {
    const { text, shapes } = await drawn({ sections: [{ id: 's', title: 'Switch', items: [item('\u2191 \u2212 \u2193', { expected: 'HOLD \u23F8\uFE0Ffor 2 s' }), item('\u2713 [\u2191]'), item('\u4E2D')] }] })
    const all = text.map((x) => x.t)
    expect(all.filter((t) => t === '\u2191')).toHaveLength(2)
    expect(all).toEqual(expect.arrayContaining(['\u2212', '\u2193', '\u2713']))
    expect(shapes).toBe(1)
    expect(all.filter((t) => t.includes('?'))).toEqual(['?']) // only the Chinese character
  })

  it('prints every symbol of the Symbol menu, none as "?" (the hourglass as a drawn shape)', async () => {
    const { text, shapes } = await drawn({ sections: [{ id: 's', title: 'Symbols', items: SYMBOLS.map((sym) => item(`a${sym.char}b`, { expected: sym.char })) }] })
    expect(text.filter((x) => x.t.includes('?'))).toEqual([])
    expect(shapes).toBe(2) // ⌛ in the text and in the value
    const all = text.map((x) => x.t).join('')
    for (const { char } of SYMBOLS.filter((sym) => !sym.char.startsWith('\u231B'))) expect(all.split(char).length - 1).toBe(2)
  })

  it('breaks a web address that is wider than the column', async () => {
    const url = 'https://maps.example.com/a-very-long-folder-name/another-long-folder-name/file-name-that-goes-on.html'
    const { text } = await drawn({ print: { paper: 'A5', columns: 2 }, sections: [{ id: 's', title: 'Maps', items: [item(`From: ${url}`, { expected: '' })] }] })
    const parts = text.filter((x) => x.size === 10 && x.t !== 'From:')
    expect(parts.map((x) => x.t).join('')).toBe(url)
    for (const x of parts) expect(x.x + x.font.widthOfTextAtSize(x.t, x.size)).toBeLessThan(148 / 2 * 72 / 25.4)
  })

  it('wraps a wide answer rather than breaking an ordinary word', async () => {
    const { text } = await drawn({ print: { paper: 'A5', columns: 2 }, sections: [{ id: 's', title: 'Radio', style: 'emergency', items: [item('Electromagnetic interference', { expected: 'Continue by hand until landed' })] }] })
    expect(text.map((x) => x.t)).toEqual(expect.arrayContaining(['Electromagnetic', 'interference']))
  })

  it('leaves the full space after a comma', async () => {
    const { text } = await drawn({ sections: [{ id: 's', title: 'Weather', items: [item('Temp, Wind', { expected: '' })] }] })
    const [a, b] = ['Temp,', 'Wind'].map((t) => text.find((x) => x.t === t)!)
    const drawnWidth = [...a.t].reduce((w, ch) => w + a.font.widthOfTextAtSize(ch, a.size), 0)
    expect(b.x - a.x - drawnWidth).toBeCloseTo(a.font.widthOfTextAtSize(' ', a.size), 5)
  })

  it('prints DRAFT and version in the header, date and page in the footer, and the additional footer above', async () => {
    const { text } = await drawn({ effectivity: 'App 1.2' })
    const y = (t: string) => text.find((x) => x.t === t)!.y
    for (const t of ['2026-02-03', 'Page']) expect(y(t)).toBeLessThan(40)
    expect(y('App')).toBeGreaterThan(y('2026-02-03'))
    expect(y('App')).toBeLessThan(60)
    expect(y('DRAFT')).toBeGreaterThan(500)
    expect(y('DRAFT')).toBe(y('v7'))
    // Level with the title; with a class above it, a little lower.
    expect(Math.abs(y('v7') - y('T'))).toBeLessThan(1)
    const both = (await drawn({ safetyClass: 'K2' })).text
    expect(both.find((x) => x.t === 'v7')!.y).toBeLessThan(both.find((x) => x.t === 'K2')!.y - 10)
    expect((await drawn({ status: 'released' })).text.map((x) => x.t)).not.toContain('DRAFT')
    const old = (await drawn({ status: 'released', superseded: true })).text
    expect(old.find((x) => x.t === 'SUPERSEDED')!.y).toBe(old.find((x) => x.t === 'v7')!.y)
  })
})
