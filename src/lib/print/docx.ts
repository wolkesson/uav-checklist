/**
 * Word (.docx) export. Loaded on demand so the docx library is not part of the
 * main bundle. Mirrors the HTML print layout: same page size, columns, box styles.
 */
import {
  AlignmentType, BorderStyle, Document, Footer, Header, ImageRun, Packer, PageNumber, Paragraph,
  LineRuleType, ShadingType, Table, TableCell, TableLayoutType, TableRow, TabStopType, TextRun, VerticalAlign, WidthType,
  convertMillimetersToTwip as mm,
} from 'docx'
import { DEFAULT_PRINT, type PrintableChecklist, type ChecklistSection, type SectionStyle } from '../model'
import { parseMarkup } from '../markup'
import { bands } from './bands'
import { CHANGE_BAR, geometry, LOGO_MAX, PX_PER_MM } from './geometry'
import { safeFilename } from '../io'
import { revisionMark } from '../revision'
import { isSvgDataUrl, logoToPng } from '../image'

const FONT = 'Arial'
const TITLE_FONT = 'Arial Black'
const STYLE: Record<SectionStyle, { border: string; size: number; titleFill?: string; whiteTitle?: boolean }> = {
  normal: { border: '000000', size: 4, titleFill: 'F2F2F2' },
  info: { border: '00B0F0', size: 18, titleFill: '00B0F0', whiteTitle: true },
  green: { border: '92D050', size: 18, titleFill: 'F2F2F2' },
  emergency: { border: 'FF0000', size: 18, titleFill: 'FF0000', whiteTitle: true },
  notes: { border: 'FFFFFF', size: 0 },
}
const NONE = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }

interface RunOpts { font?: string; size?: number; bold?: boolean; color?: string }

/** Symbols that Arial lacks, such as ⌛ (Symbol menu): Word is given a font that has them, as its own
 *  fallback varies. Segoe UI Symbol is on every Windows since 7; elsewhere Word still falls back. */
const SYMBOL_FONT = 'Segoe UI Symbol'
const NEEDS_SYMBOL_FONT = /[\u2300-\u23FF]/u
/** Text split where it switches between Arial and the symbol font (a GUI button stays one framed run). */
const symbolSplit = (t: string, button: boolean): { text: string; symbol: boolean }[] =>
  button ? [{ text: t, symbol: false }] : (t.match(/[\u2300-\u23FF][\uFE0E\uFE0F]?|[^\u2300-\u23FF]+/gu) ?? []).map((text) => ({ text, symbol: NEEDS_SYMBOL_FONT.test(text) }))

function runs(text: string, o: RunOpts = {}): TextRun[] {
  // GUI buttons ([Land]) get a run border, with no-break spaces inside as padding; menu items are bold.
  return parseMarkup(text).flatMap((r) => symbolSplit(r.gui === 'button' ? `\u00A0${r.text}\u00A0` : r.text, r.gui === 'button').map(
    ({ text: t, symbol }) => new TextRun({
      text: t, font: symbol ? SYMBOL_FONT : (o.font ?? FONT), size: o.size ?? 20, color: o.color,
      bold: o.bold || r.bold || r.gui === 'button' || r.gui === 'menu', italics: r.italic, superScript: r.sup,
      underline: r.underline ? {} : undefined,
      border: r.gui === 'button' ? { style: BorderStyle.SINGLE, size: 4, color: o.color ?? '000000', space: 0 } : undefined,
    }),
  ))
}

// Word's 'single' line spacing; AUTO lets a line grow to fit a picture.
const tight = { before: 0, after: 0, line: 240, lineRule: LineRuleType.AUTO }

function sectionTable(s: ChecklistSection, widthMm: number, marks?: PrintableChecklist['marks']): Table {
  const st = STYLE[s.style ?? 'normal']
  // Changed since the previous revision: a thick black left border, in eighths of a point.
  const bar = { left: { style: BorderStyle.SINGLE, size: Math.round(CHANGE_BAR / 25.4 * 72 * 8) + st.size, color: '000000' } }
  const width = mm(widthMm)
  const border = st.size ? { style: BorderStyle.SINGLE, size: st.size, color: st.border } : NONE
  const cellMargins = { left: mm(2), right: mm(2), top: 0, bottom: 0 }
  const shade = bands(s.items, s.style)
  const white = st.whiteTitle ? 'FFFFFF' : undefined

  const title = new TableRow({
    cantSplit: true,
    children: [new TableCell({
      borders: marks?.sections.includes(s.id) ? bar : undefined,
      margins: cellMargins,
      shading: st.titleFill ? { type: ShadingType.CLEAR, color: 'auto', fill: st.titleFill } : undefined,
      children: [new Paragraph({
        keepNext: true, spacing: tight,
        children: runs(s.title.toUpperCase(), { font: TITLE_FONT, size: 21, color: white }),
      })],
    })],
  })

  // One cell per row, value on a right-aligned tab stop (like the original Word checklist):
  // the value keeps its natural width and the text wraps first.
  const right = width - 2 * mm(2)
  // Same rule as the HTML layout: short boxes and emergency boxes are kept in one piece.
  const keepWhole = s.style === 'emergency' || s.items.length <= 8
  const last = s.items.length - 1
  const rows = s.items.map((it, i) => {
    const abort = it.type === 'abort'
    const fill = abort ? 'E04403' : it.type === 'caution' ? 'FFFF00' : it.type === 'warning' ? 'FFC7CE' : shade[i] ? 'F2F2F2' : undefined
    // Critical: red bold; Warning: dark red bold on light red (like the HTML print).
    const critical = it.type === 'critical' || it.type === 'warning'
    const color = abort ? 'FFFFFF' : it.type === 'warning' ? '9C0006' : critical ? 'C00000' : undefined
    const bullet = it.indent === 1
    const tabStops = [
      ...(bullet ? [{ type: TabStopType.LEFT, position: mm(6) }] : []),
      { type: TabStopType.RIGHT, position: right },
    ]
    const children = [
      ...(bullet ? [new TextRun({ text: '•\t', font: FONT, size: 20, color })] : []),
      ...runs(it.text, { color, bold: critical }),
      ...(it.expected
        ? [new TextRun({ text: '\t', font: FONT, size: 20 }), ...runs(it.expected, { color, bold: s.style === 'emergency' || critical })]
        : []),
    ]
    return new TableRow({
      cantSplit: true,
      children: [new TableCell({
        borders: marks?.items.includes(it.id) ? bar : undefined,
        margins: cellMargins,
        shading: fill ? { type: ShadingType.CLEAR, color: 'auto', fill } : undefined,
        children: [new Paragraph({
          spacing: tight, keepNext: i === 0 || (keepWhole && i < last) || s.items[i + 1]?.indent === 1, tabStops,
          indent: bullet ? { left: mm(6), hanging: mm(4.5) } : undefined,
          children,
        })],
      })],
    })
  })

  return new Table({
    layout: TableLayoutType.FIXED,
    width: { size: width, type: WidthType.DXA },
    columnWidths: [width],
    borders: { top: border, bottom: border, left: border, right: border, insideHorizontal: NONE, insideVertical: NONE },
    rows: [title, ...rows],
  })
}

function dataUrlToBytes(url: string): { data: Uint8Array; type: 'png' | 'jpg' | 'gif' } {
  const [meta, b64] = url.split(',')
  const type = meta.includes('jpeg') || meta.includes('jpg') ? 'jpg' : meta.includes('gif') ? 'gif' : 'png'
  const bin = atob(b64)
  const data = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) data[i] = bin.charCodeAt(i)
  return { data, type }
}

function svgBytes(url: string): Uint8Array {
  const b64 = url.slice(url.indexOf(',') + 1)
  return Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0))
}

async function imageSize(url: string): Promise<{ w: number; h: number }> {
  const img = new Image()
  img.src = url
  await img.decode()
  return { w: img.naturalWidth, h: img.naturalHeight }
}

async function header(c: PrintableChecklist, contentWidthMm: number, logoUrl?: string): Promise<Header> {
  const total = mm(contentWidthMm)
  const mark = revisionMark(c)
  const side = Math.round(total * (mark === 'SUPERSEDED' ? 0.3 : 0.25)) // room for the mark and version on one line
  const middle = total - 2 * side
  let logo: Paragraph['options']['children'] = []
  if (logoUrl) {
    const { w, h } = await imageSize(logoUrl)
    const maxH = LOGO_MAX.height * PX_PER_MM
    const maxW = LOGO_MAX.width * PX_PER_MM
    const scale = Math.min(maxH / h, maxW / w)
    const transformation = { width: Math.round(w * scale), height: Math.round(h * scale) }
    if (isSvgDataUrl(logoUrl)) {
      // Word shows the SVG; the PNG fallback is for programs that cannot.
      const fallback = dataUrlToBytes(await logoToPng(logoUrl))
      logo = [new ImageRun({ type: 'svg', data: svgBytes(logoUrl), fallback: { type: fallback.type, data: fallback.data }, transformation })]
    } else {
      const { data, type } = dataUrlToBytes(logoUrl)
      logo = [new ImageRun({ type, data, transformation })]
    }
  }
  const cell = (size: number, children: Paragraph[]) => new TableCell({
    width: { size, type: WidthType.DXA }, verticalAlign: VerticalAlign.CENTER, children,
    borders: { top: NONE, bottom: NONE, left: NONE, right: NONE },
  })
  return new Header({
    children: [new Table({
      layout: TableLayoutType.FIXED,
      width: { size: mm(contentWidthMm), type: WidthType.DXA },
      columnWidths: [side, middle, side],
      borders: { top: NONE, bottom: NONE, left: NONE, right: NONE, insideHorizontal: NONE, insideVertical: NONE },
      rows: [new TableRow({ children: [
        cell(side, [new Paragraph({ spacing: tight, children: logo })]),
        cell(middle, [new Paragraph({ spacing: tight, alignment: AlignmentType.CENTER, children: runs(c.title, { font: TITLE_FONT, size: 24 }) })]),
        cell(side, [
          ...(c.safetyClass ? [new Paragraph({ spacing: tight, alignment: AlignmentType.RIGHT, children: [new TextRun({ text: c.safetyClass, font: FONT, size: 21, bold: true })] })] : []),
          new Paragraph({ spacing: tight, alignment: AlignmentType.RIGHT, children: [
            ...(mark ? [new TextRun({ text: `${mark} `, font: FONT, size: 21, bold: true, color: 'C00000' })] : []),
            new TextRun({ text: `v${c.revision}`, font: FONT, size: 21 }),
          ] }),
        ]),
      ] })],
    })],
  })
}

function footer(c: PrintableChecklist, contentWidthMm: number): Footer {
  return new Footer({
    children: [
      ...(c.effectivity ? [new Paragraph({ spacing: tight, children: runs(c.effectivity, { size: 18 }) })] : []),
      new Paragraph({
        spacing: tight,
        tabStops: [{ type: TabStopType.CENTER, position: mm(contentWidthMm / 2) }, { type: TabStopType.RIGHT, position: mm(contentWidthMm) }],
        children: [
          new TextRun({ font: FONT, size: 18, children: [`\t${c.revisionDate ?? ''}\tPage `, PageNumber.CURRENT] }),
        ],
      }),
    ],
  })
}

export async function buildDocx(c: PrintableChecklist, logoUrl?: string): Promise<Blob> {
  const settings = c.print ?? DEFAULT_PRINT
  const g = geometry(settings)
  const body: (Paragraph | Table)[] = []
  c.sections.forEach((s, i) => {
    if (i > 0) body.push(new Paragraph({ spacing: { before: 0, after: 0, line: Math.round(g.sectionGap * 56.7) , lineRule: LineRuleType.EXACT }, children: [] }))
    body.push(sectionTable(s, g.columnWidth, c.marks))
  })
  const doc = new Document({
    creator: 'UAV Checklist',
    title: c.title,
    styles: { default: { document: { run: { font: FONT, size: 20 }, paragraph: { spacing: tight } } } },
    sections: [{
      properties: {
        page: {
          size: { width: mm(g.width), height: mm(g.height) },
          margin: {
            top: mm(g.contentTop), bottom: mm(g.contentBottom), left: mm(g.margin.side), right: mm(g.margin.side),
            header: mm(g.margin.top), footer: mm(g.margin.bottom), gutter: 0,
          },
        },
        column: { count: settings.columns, space: mm(g.columnGap), separate: settings.columns > 1, equalWidth: true },
      },
      headers: { default: await header(c, g.contentWidth, logoUrl) },
      footers: { default: footer(c, g.contentWidth) },
      children: body,
    }],
  })
  return Packer.toBlob(doc)
}

export async function exportDocx(c: PrintableChecklist, logo?: string): Promise<void> {
  const blob = await buildDocx(c, logo)
  const url = URL.createObjectURL(blob)
  const a = Object.assign(document.createElement('a'), { href: url, download: safeFilename(c.title).replace(/\.json$/, '.docx') })
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
