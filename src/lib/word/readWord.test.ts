import { describe, expect, it } from 'vitest'
import sample from '../../../samples/quadcopter-basic.json'
import { parseFile, toFile } from '../io'
import { parseMarkup } from '../markup'
import { itemType, type ChecklistSection } from '../model'
import { buildDocx } from '../print/docx'
import { bullet, cell, fakeDocx, p, r, row, table, title, zipStored, type FakeDoc } from '../../../e2e/fake-docx'
import { readWord } from './readWord'
import { parseXml, textOf } from './xml'

const read = (body: string, o?: FakeDoc) => readWord(fakeDocx(body, o), 'Test list.docx')
/** Rows as "type: • text | answer". */
const show = (s: ChecklistSection) => s.items.map((i) => `${itemType(i)}: ${i.indent ? '• ' : ''}${i.text}${i.expected ? ` | ${i.expected}` : ''}`)
const box = (...rows: string[]) => table('Black', row(title('Box')), ...rows)
const rows = async (...x: string[]) => show((await read(box(...x))).checklist.sections[0])
const finding = (w: Awaited<ReturnType<typeof read>>, start: string) => w.findings.find((f) => f.title.startsWith(start))

describe('Word import: rows', () => {
  it('reads answers after a tab and in a second column', async () => {
    expect(await rows(row('Arms\tUNFOLD'), row('Lens', 'CLEAN'), row('TAKEOFF', ''))).toEqual(['check: Arms | UNFOLD', 'check: Lens | CLEAN', 'check: TAKEOFF'])
  })
  it('pairs bullets with the answers on the same line', async () => {
    expect(await rows(row(cell(p('Home') + bullet('Height') + bullet('Lights')), cell(p('') + p('SET') + p('ON')))))
      .toEqual(['note: Home', 'check: • Height | SET', 'check: • Lights | ON'])
  })
  it('reads a row with rows under it as a heading, without asking', async () => {
    const w = await read(box(row(cell(p('Limits') + bullet('Range\tSET'))), row(cell(p('Look around') + bullet('Wind'))), row('Map\tCHECK')))
    const items = w.checklist.sections[0].items
    expect(items.map(itemType)).toEqual(['note', 'check', 'note', 'check', 'check'])
    expect(w.flags).toEqual({})
  })
  it('joins an answer on the next line, but keeps a list row of its own', async () => {
    expect(await rows(row(cell(p('Circle\t') + p('\tMAKE WIDE'))))).toEqual(['check: Circle | MAKE WIDE'])
    const off = '<w:pStyle w:val="Bullet"/><w:numPr><w:numId w:val="0"/></w:numPr>'
    expect(await rows(row(cell(p('Browser') + bullet('Range\t') + p('\tSAVE', off))))).toEqual(['note: Browser', 'check: • Range', 'check: • SAVE'])
  })
  it('reads a list row with the bullet off and a hanging indent as an ordinary row', async () => {
    const off = '<w:pStyle w:val="Bullet"/><w:numPr><w:numId w:val="0"/></w:numPr><w:ind w:left="357" w:hanging="357"/>'
    expect(await rows(row(cell(p('Watch') + bullet('Wind') + p('Fuel\tMEASURE', off))))).toEqual(['note: Watch', 'check: • Wind', 'check: Fuel | MEASURE'])
    // A bold row above such a row with bullets is still a heading.
    expect(await rows(row(cell(p(r('Radio', '<w:b/>')) + p('Main:', off) + bullet('Band\tSET'))))).toEqual(['note: **Radio**', 'note: Main:', 'check: • Band | SET'])
  })
  it('keeps text after a line break with the side it belongs to', async () => {
    expect(await rows(row('Sketch\tDRAW\non paper'), row('Bell\tRING\n\tTWICE'))).toEqual(['check: Sketch on paper | DRAW', 'check: Bell | RING TWICE'])
  })
  it('reads caution, warning, abort and critical rows', async () => {
    const crit = '<w:rStyle w:val="Crit"/>'
    expect(await rows(
      row(cell('Fuel low\t2 litres', 'FFFF00')), row(cell('STOP IF', 'E04403'), cell('WAIT')), row(cell('OTHERWISE\tLEAVE', 'FF0000')),
      row(p(r('Blue lever\tPULL', crit))), row(p(r('Not critical\tOK', `${crit}<w:color w:val="auto"/>`))),
    )).toEqual(['caution: Fuel low | 2 litres', 'abort: STOP IF | WAIT', 'warning: OTHERWISE | LEAVE', 'critical: Blue lever | PULL', 'check: Not critical | OK'])
  })
  it('keeps actions in a yellow box as steps (shaded paragraphs)', async () => {
    const yellow = '<w:shd w:val="clear" w:fill="FFFF00"/>'
    const w = await read(box(row(cell(p('Lamp dark:', yellow) + p('    Fuse\tSWAP', yellow)))))
    expect(show(w.checklist.sections[0])).toEqual(['caution: Lamp dark:', 'check: • Fuse | SWAP'])
    expect(w.flags[w.checklist.sections[0].items[1].id]).toMatch(/yellow/)
  })
  it('keeps emphasis and superscript as markup', async () => {
    expect(await rows(row(p(r('A1: ', '<w:i/>') + r('Lights\tON'))), row(p(r('2') + r('nd', '<w:vertAlign w:val="superscript"/>') + r(' position\tSAVE')))))
      .toEqual(['check: *A1:* Lights | ON', 'check: 2^nd^ position | SAVE'])
  })
  it('escapes characters that have a meaning in markup', async () => {
    const typed = 'Mode [A] {b} 2*3*4 x^2^ __c__'
    const w = await read(box(row(`${typed}\t[OK]`)), { header: '\tT[1]\tv1' })
    const [i] = w.checklist.sections[0].items
    for (const [got, want] of [[i.text, typed], [i.expected!, '[OK]'], [w.checklist.title, 'T[1]']]) expect(parseMarkup(got)).toEqual([{ text: want }])
  })
  it('reads underline, framed text (a button) and bold paths (a menu)', async () => {
    const frame = '<w:b/><w:bdr w:val="single"/>'
    expect(await rows(row(p(r('Press ') + r('\u00A0GO\u00A0', frame) + r(' or ') + r('now', '<w:u w:val="single"/>'))),
      row(p(r('Open ') + r('Maps', '<w:b/>') + r(' › ') + r('Area', '<w:b/>') + r(' › ') + r('Load', '<w:b/>')))))
      .toEqual(['check: Press [GO] or __now__', 'check: Open [Maps > Area > Load]'])
  })
  it('flags row colours and symbols it does not know', async () => {
    const w = await read(box(row(cell('Go on\tHOLD', '92D050')), row(`<w:p>${r('Press ')}<w:r><w:sym w:font="Webdings" w:char="F03B"/><w:sym w:font="Wingdings" w:char="F0AA"/></w:r></w:p>`)))
    expect(show(w.checklist.sections[0])).toEqual(['check: Go on | HOLD', 'check: Press ⏸\uFFFD'])
    expect(Object.values(w.flags)).toEqual([expect.stringMatching(/Green/), expect.stringMatching(/symbol/)])
  })
})

describe('Word import: sections', () => {
  it('takes the box style from the colours, and splits a table at a second title', async () => {
    const { checklist: c } = await read(
      table('Black', row(title('Landing')), row('Area\tCLEAR'), row(title('Power off')), row('Battery\tOFF'))
      + table('Blue', row('First flight', ''), row('Buttons\tSET')) + table('Red', row(cell(p('Fly') + p('away'))), row('Link\tCHECK')))
    expect(c.sections.map((s) => [s.title, s.style])).toEqual([['Landing', undefined], ['Power off', undefined], ['First flight', 'info'], ['Fly away', 'emergency']])
  })
  it('reads text outside tables: notes, and numbered steps as steps', async () => {
    const numbered = '<w:numPr><w:numId w:val="2"/></w:numPr>'
    const w = await read(box(row('Map\tCHECK')) + title('Info') + p('Range\t5 km') + p('') + title('Upload') + p('Connect', numbered) + p('Press play', numbered))
    const [, info, upload] = w.checklist.sections
    expect([info.style, show(info)]).toEqual(['notes', ['note: Range | 5 km']])
    expect([upload.style, show(upload)]).toEqual([undefined, ['check: Connect', 'check: Press play']])
    expect(finding(w, 'Step numbers')?.examples).toEqual(['Connect', 'Press play'])
  })
  it('does not lose a first row that is not a title', async () => {
    const w = await read(table('Black', row('Map\tCHECK'), row('Area\tCLEAR')))
    expect(w.checklist.sections[0].title).toBe('Untitled section')
    expect(w.checklist.sections[0].items).toHaveLength(2)
  })
  it('reads a document without tables as steps', async () => {
    const { checklist: c } = await read(title('Before') + p('Arms\tUNFOLD') + p('Lens\tCLEAN'))
    expect([c.sections[0].title, show(c.sections[0])]).toEqual(['Before', ['check: Arms | UNFOLD', 'check: Lens | CLEAN']])
  })
  it('puts text boxes on a drawing in their own section, once', async () => {
    const boxes = `<w:txbxContent>${p('A: Switch') + p('\tup\tARM') + p('\tmid')}</w:txbxContent>`
    const w = await read(box(row('Map\tCHECK')) + `<w:p><w:r><mc:AlternateContent><mc:Choice><w:drawing><pic:pic/>${boxes}</w:drawing></mc:Choice><mc:Fallback>${boxes}</mc:Fallback></mc:AlternateContent></w:r></w:p>`)
    expect(show(w.checklist.sections[1])).toEqual(['note: **A: Switch**', 'note: • up | ARM', 'note: • mid'])
    expect(finding(w, 'Pictures')?.important).toBe(true)
    expect(finding(w, 'Words')).toBeUndefined()
  })
})

describe('Word import: what cannot be kept is reported', () => {
  it('accepts tracked changes and lists them', async () => {
    const del = (s: string) => `<w:del><w:r><w:delText>${s}</w:delText></w:r></w:del>`
    const w = await read(box(row(`<w:p>${del('Umbrella')}</w:p>`), row(`<w:p>${r('Paper ')}<w:ins>${r('clips')}</w:ins>${del('clip')}${r('\tCHECK')}</w:p>`),
      `<w:tr><w:trPr><w:del/></w:trPr>${cell(`<w:p>${del('Old row')}</w:p>`)}</w:tr>`,
      row(`<w:p><w:moveFrom>${r('Pencils')}</w:moveFrom></w:p>`), row(`<w:p><w:moveTo>${r('Pencils')}</w:moveTo></w:p>`)))
    expect(show(w.checklist.sections[0])).toEqual(['check: Paper clips | CHECK', 'check: Pencils'])
    expect(finding(w, 'Tracked')).toMatchObject({ important: true, examples: ['Removed: Umbrella', 'Added: clips', 'Removed: clip', 'Removed: Old row', 'Moved: Pencils'] })
    expect(finding(w, 'Words')).toBeUndefined()
  })
  it('lists comments, hidden text and deeper bullets', async () => {
    const deep = '<w:numPr><w:ilvl w:val="1"/><w:numId w:val="1"/></w:numPr>'
    const w = await read(box(row(cell(p('Fence') + bullet('On') + p('Height', deep))), row(p(r('Map') + r('secret', '<w:vanish/>')))), { comments: 'Ask Kim about this' })
    expect(finding(w, 'Word comments')?.examples).toEqual(['Ask Kim about this'])
    expect(finding(w, 'Hidden')?.examples).toEqual(['secret'])
    expect(finding(w, 'Sub-levels')?.examples).toEqual(['Height'])
  })
  it('keeps rows of a table inside a table and of content controls', async () => {
    const inner = table('Black', row('Inner\tSET'))
    const w = await read(`<w:sdt><w:sdtContent>${box(row(cell(p('Outer') + inner)))}</w:sdtContent></w:sdt>`)
    expect(show(w.checklist.sections[0]).join()).toContain('Inner | SET')
    expect(finding(w, 'Table inside')).toBeDefined()
    expect(finding(w, 'Words')).toBeUndefined()
  })
  it('reports words that the rest of the import missed', async () => {
    const w = await read(box(row('Map\tCHECK')) + `<w:unknown>${p('Forgotten words')}</w:unknown>`)
    expect(finding(w, 'Words')).toMatchObject({ important: true, examples: ['Forgotten', 'words'] })
  })
})

describe('Word import: header, footer and file', () => {
  const body = box(row('Map\tCHECK'))
  it('reads title, aircraft, version, date, effectivity and logo', async () => {
    const w = await read(body, { logo: new Uint8Array([1, 2, 3]) })
    expect(w.checklist).toMatchObject({ title: 'TEST1', aircraft: 'Test Drone 1', revision: 3, revisionDate: '2026-02-03', status: 'draft', effectivity: 'Effectivity: Test App v2.1.5' })
    expect(w.logo).toEqual({ name: 'image1.png', data: new Uint8Array([1, 2, 3]) })
    expect(parseFile(JSON.stringify(toFile({ checklists: [w.checklist] }))).checklists).toHaveLength(1)
  })
  it('reads the class (K4) into its own field, wherever the version is', async () => {
    const w = await read(body, { header: '\tTEST2\tk4', footer: 'V7\t2026-01-02\tPage 1' })
    expect(w.checklist).toMatchObject({ title: 'TEST2', safetyClass: 'K4', revision: 7, revisionDate: '2026-01-02', effectivity: '' })
    expect(w.checklist.description).not.toContain('K4')
    expect(finding(w, 'Text in the page header')).toBeUndefined()
    expect((await read(body)).checklist).not.toHaveProperty('safetyClass')
  })
  it('takes version and date from their own part of the footer, not from the other text', async () => {
    const w = await read(box(row('Lens\tCLEAN')), { header: '\tT1', footer: 'v9 radio, manual 2020-01-01\tDRAFT v3\t2026-02-03\tPage 1' })
    expect(w.checklist).toMatchObject({ revision: 3, revisionDate: '2026-02-03', effectivity: 'v9 radio, manual 2020-01-01' })
  })
  it('leaves out the mark of an exported draft or earlier revision', async () => {
    for (const mark of ['DRAFT', 'SUPERSEDED']) {
      const w = await read(box(row('Lens\tCLEAN')), { header: `\tT1\t${mark} v3` })
      expect([w.checklist.title, w.checklist.revision, w.checklist.description?.includes('Page header')]).toEqual(['T1', 3, false])
    }
  })
  it('keeps other header text in the description', async () => {
    const w = await read(body, { header: '\tTEST2\tOnly for training\tv2' })
    expect(w.checklist.description).toContain('Only for training')
    expect(finding(w, 'Text in the page header')?.examples).toEqual(['Only for training'])
  })
  it('says so when there is no version', async () => {
    const w = await read(body, { header: 'TEST3', footer: '' })
    expect(w.checklist.revision).toBe(1)
    expect(finding(w, 'No version')).toBeDefined()
  })
  it('gives clear errors for other files', async () => {
    const bytes = (...b: number[]) => new Uint8Array([...b, ...new Array(30).fill(0)]).buffer
    await expect(readWord(bytes(0xd0, 0xcf, 0x11, 0xe0), 'a.doc')).rejects.toThrow(/save it as \.docx/)
    await expect(readWord(bytes(1, 2, 3), 'a.docx')).rejects.toThrow(/could not be read/)
    await expect(readWord(new ArrayBuffer(0), 'a.docx')).rejects.toThrow(/could not be read/)
    await expect(readWord(zipStored({ 'xl/workbook.xml': '<x/>' }), 'a.docx')).rejects.toThrow(/not a Word document/)
    await expect(readWord(zipStored({ 'word/document.xml': '<w:document><w:body>' }), 'a.docx')).rejects.toThrow(/could not be read/)
    const broken = await (await buildDocx({ id: 'a', title: 'A', revision: 1, updatedAt: '', sections: [] })).arrayBuffer()
    new Uint8Array(broken).fill(0xff, 60, broken.byteLength / 2)
    await expect(readWord(broken, 'a.docx')).rejects.toThrow(/could not be read/)
    await expect(read(p(''))).rejects.toThrow(/No checklist rows/)
  })
  it('reads back what the app exports to Word', async () => {
    const { checklists: [c] } = parseFile(JSON.stringify(sample))
    const { checklist: back, findings } = await readWord(await (await buildDocx({ ...c, safetyClass: 'K2' })).arrayBuffer(), 'x.docx')
    expect(back).toMatchObject({ title: c.title, safetyClass: 'K2', revision: c.revision, revisionDate: c.revisionDate, effectivity: c.effectivity })
    // Titles are exported in capitals and plain notes look like checks in Word; the rest survives.
    const same = (s: ChecklistSection) => ({ title: s.title.toUpperCase(), style: s.style ?? 'normal', rows: show(s).map((x) => x.replace(/^(note|check): /, '')) })
    expect(back.sections.map(same)).toEqual(c.sections.map(same))
    expect(findings).toEqual([])
  })
})

describe('XML reader', () => {
  it('reads entities, CDATA and attributes, and rejects damaged files', () => {
    const x = parseXml('<?xml version="1.0"?><a b="1 &gt; &quot;2&quot;"><!-- c --><d>&#229;&#xE4; &amp; <![CDATA[<x>]]></d><e/></a>')
    expect([x.attrs.b, textOf(x)]).toEqual(['1 > "2"', 'åä & <x>'])
    for (const bad of ['<a><b></a>', '<a>', 'text', '<!DOCTYPE a [<!ENTITY x "y">]><a>&x;</a>', '<a b=1/>']) expect(() => parseXml(bad)).toThrow()
  })
})
