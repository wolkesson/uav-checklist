/**
 * Test helper (src/lib/word/readWord.test.ts, smoke.mjs and single.mjs): builds small Word files with invented content, so no
 * real checklist is ever needed in the repo. Only type syntax Node can strip: e2e imports it as is.
 */
const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'
const NS = `${W} xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"`

/** ZIP without compression (checksums are left at 0; our reader does not use them). */
export function zipStored(files: Record<string, string | Uint8Array>): ArrayBuffer {
  const enc = new TextEncoder()
  const out: number[] = []
  const directory: number[] = []
  const u16 = (n: number) => [n & 255, (n >> 8) & 255]
  const u32 = (n: number) => [...u16(n & 0xffff), ...u16(n >>> 16)]
  for (const [name, content] of Object.entries(files)) {
    const n = enc.encode(name)
    const d = typeof content === 'string' ? enc.encode(content) : content
    const common = [...u16(20), ...u16(0), ...u16(0), ...u32(0), ...u32(0), ...u32(d.length), ...u32(d.length), ...u16(n.length), ...u16(0)]
    directory.push(...u32(0x02014b50), ...u16(20), ...common, ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(out.length), ...n)
    out.push(...u32(0x04034b50), ...common, ...n)
    for (const b of d) out.push(b)
  }
  const count = Object.keys(files).length
  const end = [...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(count), ...u16(count), ...u32(directory.length), ...u32(out.length), ...u16(0)]
  return new Uint8Array([...out, ...directory, ...end]).buffer
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
/** A run; '\t' becomes a tab and '\n' a line break. `pr` is raw run formatting. */
export const r = (text: string, pr = '') => `<w:r>${pr && `<w:rPr>${pr}</w:rPr>`}${text.split(/([\t\n])/).map((t) =>
  t === '\t' ? '<w:tab/>' : t === '\n' ? '<w:br/>' : t && `<w:t xml:space="preserve">${esc(t)}</w:t>`).join('')}</w:r>`
/** A paragraph from plain text or ready-made runs. `pr` is raw paragraph formatting. */
export const p = (content: string, pr = '') => `<w:p>${pr && `<w:pPr>${pr}</w:pPr>`}${content.startsWith('<') ? content : content && r(content)}</w:p>`
export const title = (text: string) => p(text, '<w:pStyle w:val="ChecklistTitle"/>')
export const bullet = (text: string) => p(text, '<w:pStyle w:val="Bullet"/>')
/** A cell from one or more paragraphs. */
export const cell = (content: string, fill = '') =>
  `<w:tc><w:tcPr>${fill && `<w:shd w:val="clear" w:fill="${fill}"/>`}</w:tcPr>${content.startsWith('<w:p') || content.startsWith('<w:tbl') ? content : p(content)}</w:tc>`
export const row = (...cells: string[]) => `<w:tr>${cells.map((c) => (c.startsWith('<w:tc>') ? c : cell(c))).join('')}</w:tr>`
export const table = (style: string, ...rows: string[]) => `<w:tbl><w:tblPr><w:tblStyle w:val="${style}"/></w:tblPr>${rows.join('')}</w:tbl>`

const tableStyle = (id: string, border: string) =>
  `<w:style w:type="table" w:styleId="${id}"><w:name w:val="${id}"/><w:tblPr><w:tblBorders><w:top w:val="single" w:color="${border}"/></w:tblBorders></w:tblPr></w:style>`
const STYLES = `<w:styles ${W}>
  <w:style w:type="paragraph" w:styleId="ChecklistTitle"><w:name w:val="Checklist_Title"/></w:style>
  <w:style w:type="paragraph" w:styleId="Bullet"><w:name w:val="My bullets"/><w:pPr><w:numPr><w:numId w:val="1"/></w:numPr></w:pPr></w:style>
  <w:style w:type="character" w:styleId="Crit"><w:name w:val="Crit"/><w:rPr><w:b/><w:color w:val="FF0000"/></w:rPr></w:style>
  ${tableStyle('Black', 'auto')}${tableStyle('Blue', '00B0F0')}${tableStyle('Red', 'FF0000')}
</w:styles>`
const level = (i: number, f: string) => `<w:lvl w:ilvl="${i}"><w:numFmt w:val="${f}"/></w:lvl>`
const NUMBERING = `<w:numbering ${W}>
  <w:abstractNum w:abstractNumId="0">${level(0, 'bullet')}${level(1, 'bullet')}</w:abstractNum><w:abstractNum w:abstractNumId="1">${level(0, 'decimal')}</w:abstractNum>
  <w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num><w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num>
</w:numbering>`

export interface FakeDoc { header?: string; footer?: string; property?: string; comments?: string; logo?: Uint8Array }

/** A Word file with this body and the usual styles, header and footer. */
export function fakeDocx(body: string, o: FakeDoc = {}): ArrayBuffer {
  const rel = (id: string, target: string) => `<Relationship Id="${id}" Type="x" Target="${target}"/>`
  const rels = (...x: string[]) => `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${x.join('')}</Relationships>`
  const picture = o.logo ? '<w:r><w:drawing><a:blip r:embed="rId1"/></w:drawing></w:r>' : ''
  return zipStored({
    'word/document.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${NS}><w:body>${body}<w:sectPr><w:headerReference w:type="default" r:id="rId1"/><w:footerReference w:type="default" r:id="rId2"/></w:sectPr></w:body></w:document>`,
    'word/_rels/document.xml.rels': rels(rel('rId1', 'header1.xml'), rel('rId2', 'footer1.xml')),
    'word/header1.xml': `<w:hdr ${NS}><w:p>${picture}${r(o.header ?? '\tTEST1\tv3')}</w:p></w:hdr>`,
    'word/_rels/header1.xml.rels': rels(rel('rId1', 'media/image1.png')),
    'word/footer1.xml': `<w:ftr ${NS}>${p(o.footer ?? 'Effectivity: Test App v2.1.5\t2026-02-03\tPage 1')}</w:ftr>`,
    'word/styles.xml': STYLES,
    'word/numbering.xml': NUMBERING,
    'docProps/core.xml': `<cp:coreProperties xmlns:cp="c" xmlns:dc="d"><dc:title>${esc(o.property ?? 'Test Drone 1')}</dc:title></cp:coreProperties>`,
    ...(o.comments && { 'word/comments.xml': `<w:comments ${W}><w:comment w:id="0">${p(o.comments)}</w:comment></w:comments>` }),
    ...(o.logo && { 'word/media/image1.png': o.logo }),
  })
}
