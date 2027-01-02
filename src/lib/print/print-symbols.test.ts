/**
 * Visual check that every symbol of the Symbol menu really prints in the PDF and Word exports.
 *
 * Each symbol gets its own one-item checklist, exported to PDF and to Word. The PDF is rendered with
 * poppler (pdftoppm); the Word file is laid out by LibreOffice (soffice --convert-to pdf) and then
 * rendered the same way. A symbol prints if its page differs from the pages of three references: an
 * empty item, a "?" (what the PDF export prints when no font has a character) and a private-use
 * character that no font has (a missing-glyph box or "?"). A contact sheet with all symbols is written
 * to test-results/print-symbols/ to look at.
 *
 * Needs poppler-utils and LibreOffice, so it runs only with PRINT_RENDER=1 (npm run test:print; CI).
 */
import { describe, expect, it } from 'vitest'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, rmSync, writeFileSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { buildPdf } from './pdf'
import { buildDocx } from './docx'
import { SYMBOLS } from '../format'
import type { PrintableChecklist } from '../model'

const OUT = resolve('test-results/print-symbols')
const REFERENCES = [
  { name: 'empty', char: '' },
  { name: 'question-mark', char: '?' },
  { name: 'no-glyph', char: '\uE000' },
]
const SAMPLES = SYMBOLS.map((s, i) => ({ name: `symbol-${i}`, char: s.char, label: s.label }))

const checklist = (text: string, expected = ''): PrintableChecklist => ({
  id: 'symbols', title: 'Symbols', revision: 1, revisionDate: '2027-01-01', updatedAt: '', print: { paper: 'A5', columns: 1 },
  sections: [{ id: 's', title: 'Print test', items: [{ id: 'i', kind: 'check', text, expected }] }],
})

/** First page of a PDF as PNG bytes (grey, 150 dpi): equal bytes mean equal pixels. */
function render(pdf: string): Buffer {
  const base = pdf.replace(/\.pdf$/, '')
  execFileSync('pdftoppm', ['-png', '-gray', '-r', '150', '-f', '1', '-l', '1', '-singlefile', pdf, base])
  return readFileSync(`${base}.png`)
}

describe.skipIf(!process.env.PRINT_RENDER)('symbols print (rendered)', () => {
  const all = [...REFERENCES, ...SAMPLES]

  it('prints every Symbol menu symbol in the PDF export', async () => {
    const dir = join(OUT, 'pdf')
    rmSync(dir, { recursive: true, force: true })
    mkdirSync(dir, { recursive: true })
    const page: Record<string, Buffer> = {}
    for (const s of all) {
      writeFileSync(join(dir, `${s.name}.pdf`), await buildPdf(checklist(s.char)))
      page[s.name] = render(join(dir, `${s.name}.pdf`))
    }
    for (const s of SAMPLES) for (const r of REFERENCES) {
      expect(page[s.name].equals(page[r.name]), `PDF: ${s.label} looks like the "${r.name}" reference`).toBe(false)
    }
    writeFileSync(join(dir, 'contact-sheet.pdf'), await buildPdf(checklist(SAMPLES.map((s) => `${s.char} ${s.label}`).join(' · '), SAMPLES.map((s) => s.char).join(' '))))
    render(join(dir, 'contact-sheet.pdf'))
  }, 60_000)

  it('prints every Symbol menu symbol in the Word export (laid out by LibreOffice)', async () => {
    const dir = join(OUT, 'word')
    rmSync(dir, { recursive: true, force: true })
    mkdirSync(dir, { recursive: true })
    for (const s of all) writeFileSync(join(dir, `${s.name}.docx`), Buffer.from(await (await buildDocx(checklist(s.char))).arrayBuffer()))
    writeFileSync(join(dir, 'contact-sheet.docx'), Buffer.from(await (await buildDocx(checklist(SAMPLES.map((s) => `${s.char} ${s.label}`).join(' · '), SAMPLES.map((s) => s.char).join(' ')))).arrayBuffer()))
    const docs = readdirSync(dir).filter((f) => f.endsWith('.docx')).map((f) => join(dir, f))
    // A profile of its own, so a LibreOffice already open on the machine doesn't take the job.
    execFileSync('soffice', [`-env:UserInstallation=file://${join(OUT, 'lo-profile')}`, '--headless', '--convert-to', 'pdf', '--outdir', dir, ...docs], { stdio: 'pipe', timeout: 120_000 })
    const page: Record<string, Buffer> = {}
    for (const s of all) page[s.name] = render(join(dir, `${s.name}.pdf`))
    for (const s of SAMPLES) for (const r of REFERENCES) {
      expect(page[s.name].equals(page[r.name]), `Word: ${s.label} looks like the "${r.name}" reference`).toBe(false)
    }
    render(join(dir, 'contact-sheet.pdf'))
  }, 180_000)
})
