/**
 * Direct PDF export (no print dialog). Loaded on demand so pdf-lib is not in the main bundle.
 * Follows the HTML print layout: same geometry (geometry.ts), pagination engine (layout.ts),
 * box styles, striping (bands.ts), bullets, caution, warning and abort rows. Text uses the standard PDF
 * fonts (Helvetica has the same widths as Arial), so nothing needs embedding and text stays selectable.
 */
import {
  PDFDocument, StandardFonts, TextRenderingMode, popGraphicsState, pushGraphicsState, rgb, setCharacterSpacing, setLineWidth,
  setStrokingColor, setTextRenderingMode, type PDFFont, type PDFImage, type PDFPage, type RGB,
} from 'pdf-lib'
import { DEFAULT_PRINT, type PrintableChecklist, type ChecklistItem, type ChecklistSection, type SectionStyle } from '../model'
import { parseMarkup, type Run } from '../markup'
import { bands } from './bands'
import { CHANGE_BAR, geometry } from './geometry'
import { layout, type MeasuredSection } from './layout'
import { safeFilename } from '../io'
import { revisionMark } from '../revision'
import { logoToPng } from '../image'

const PT = 72 / 25.4 // points per mm
const color = (hex: string): RGB => rgb(parseInt(hex.slice(0, 2), 16) / 255, parseInt(hex.slice(2, 4), 16) / 255, parseInt(hex.slice(4, 6), 16) / 255)
const BLACK = color('000000')
const WHITE = color('FFFFFF')
const SHADE = color('F2F2F2')
const ABORT = color('E04403')
const CAUTION = color('FFFF00')
const WARNING = color('FFC7CE')
const WARNING_INK = color('9C0006')
const DRAFT_RED = color('C00000')
const CRITICAL = color('C00000') // critical items: red bold text
const STYLE: Record<SectionStyle, { border: RGB; width: number; titleFill?: RGB; whiteTitle?: boolean }> = {
  normal: { border: BLACK, width: 0.5, titleFill: SHADE },
  info: { border: color('00B0F0'), width: 2.25, titleFill: color('00B0F0'), whiteTitle: true },
  green: { border: color('92D050'), width: 2.25, titleFill: SHADE },
  emergency: { border: color('FF0000'), width: 2.25, titleFill: color('FF0000'), whiteTitle: true },
  notes: { border: WHITE, width: 0 },
}

// Sizes match SectionBox.svelte (pt, or mm where named).
const SIZE = 10
const TITLE_SIZE = 10.5
/** Words from this length, such as web addresses, may be broken (also in SectionBox.svelte). */
const LONG_WORD = 25
const FOOTER_SIZE = 9
const LINE = 1.15 // line height factor (Word's "single" for Arial)
const PAD_MM = 2 // left/right padding in a row
const GAP_MM = 1 // gap between text and value
const BULLET_INDENT_MM = 6
const TITLE_PAD_MM = { top: 0.3, bottom: 0.2 }
// Arial / Helvetica vertical metrics, to place the baseline like the browser does.
const ASCENT = 0.905
const DESCENT = 0.212
// Titles are as heavy as Word's Arial Black, which is not a standard PDF font: Helvetica Bold with an
// outline, and some space between the letters to make room for it (both per point of text size).
const HEAVY = { outline: 0.065, spacing: 0.08 }

interface Fonts { regular: PDFFont; bold: PDFFont; italic: PDFFont; boldItalic: PDFFont; symbol: PDFFont; dingbats: PDFFont }
/** `box`: a GUI button ([Land] in markup.ts): its pieces, drawn inside a frame; `pad` is the space inside it. */
interface Piece {
  text: string; font: PDFFont; size: number; rise: number; width: number
  heavy?: boolean; underline?: boolean; shape?: Shape; box?: Piece[]; pad?: number
}
type Line = Piece[]

function fontFor(f: Fonts, bold: boolean, italic: boolean) {
  return bold ? (italic ? f.boldItalic : f.bold) : italic ? f.italic : f.regular
}

/** Control symbols that no standard font has, drawn as SVG paths in a 1 x 1 box standing on the baseline. */
const SHAPES = {
  '\u23F8': 'M.12 0H.32V.7H.12ZM.48 0H.68V.7H.48Z', // pause
  '\u23F9': 'M.05 0H.75V.7H.05Z', // stop
  '\u25B6': 'M.1 0L.75 .35L.1 .7Z', // play
  '\u23FA': 'M.05 .35A.35 .35 0 1 0 .75 .35A.35 .35 0 1 0 .05 .35Z', // record
  // Hourglass (wait, Symbol menu): frame bars top and bottom, two glass bulbs meeting in the middle.
  '\u231B': 'M.1 0H.7V.08H.62C.62 .2 .5 .3 .44 .35C.5 .4 .62 .5 .62 .62H.7V.7H.1V.62H.18C.18 .5 .3 .4 .36 .35C.3 .3 .18 .2 .18 .08H.1Z',
} as const
type Shape = keyof typeof SHAPES
const SHAPE_WIDTH = 0.8
/** Characters with an equivalent that prints. The last one only asks for an emoji or text look. */
const SAME: Record<string, string> = { '\t': ' ', '\u2011': '-', '\u202F': '\u00A0', '\u23F5': '\u25B6', '\u23F3': '\u231B', '\uFE0E': '', '\uFE0F': '' }

/** Where a character can be printed from: the text font covers Latin-1-ish text, Symbol has arrows and maths, Dingbats ticks. */
type Source = 'text' | 'symbol' | 'dingbats' | 'shape' | 'none'
const sources = new Map<string, Source>()
function sourceOf(ch: string, fonts: Fonts): Source {
  let s = sources.get(ch)
  if (!s) {
    const has = (font: PDFFont) => { try { font.encodeText(ch); return true } catch { return false } }
    s = has(fonts.regular) ? 'text' : has(fonts.symbol) ? 'symbol' : has(fonts.dingbats) ? 'dingbats' : ch in SHAPES ? 'shape' : 'none'
    sources.set(ch, s)
  }
  return s
}

/** Turns text into pieces with a font that has the characters. What no font has becomes "?". */
function pieces(text: string, font: PDFFont, fonts: Fonts, size: number, rise: number, heavy = false): Piece[] {
  const out: Piece[] = []
  let last: Source | undefined
  for (const raw of text) {
    let ch = SAME[raw] ?? raw
    if (!ch) continue
    let from = sourceOf(ch, fonts)
    if (from === 'none') { ch = '?'; from = 'text' }
    if (from === 'shape') out.push({ text: ch, font, size, rise, width: SHAPE_WIDTH * size, shape: ch as Shape })
    else if (from === last) out[out.length - 1].text += ch
    else out.push({ text: ch, font: from === 'symbol' ? fonts.symbol : from === 'dingbats' ? fonts.dingbats : font, size, rise, width: 0, heavy: heavy && from === 'text' })
    last = from
  }
  for (const p of out) if (!p.shape) p.width = textWidth(p.text, p)
  return out
}

// Letter by letter: for a whole text pdf-lib counts kerning, which it does not draw, so gaps would close up.
const textWidth = (text: string, p: { font: PDFFont; size: number; heavy?: boolean }) =>
  [...text].reduce((w, ch) => w + p.font.widthOfTextAtSize(ch, p.size), 0) + (p.heavy ? text.length * HEAVY.spacing * p.size : 0)

/** How much of a word too long for a line (a web address) goes on this one: up to a / or other sign if possible. */
function fitting(p: Piece, maxWidth: number): number {
  let n = 1
  while (n < p.text.length && textWidth(p.text.slice(0, n + 1), p) <= maxWidth) n++
  const sign = Math.max(...['/', '-', '.', '?', '&', '=', '_'].map((c) => p.text.lastIndexOf(c, n - 1))) + 1
  return sign > n / 2 ? sign : n
}

/** Splits formatted text into words and wraps it to `maxWidth` points. */
function wrap(runs: Run[], fonts: Fonts, size: number, maxWidth: number, opts: { bold?: boolean; upper?: boolean; heavy?: boolean } = {}): Line[] {
  const lines: Line[] = [[]]
  let x = 0
  const isSpace = (p: Piece) => /^\s+$/.test(p.text)
  /** Starts a new line. Lines break only at spaces: the pieces after the last space (a word whose
   *  formatting changes inside it, such as "(" + "Settings") move down too, unless that is all
   *  there is on the line. The space that ended the previous line is dropped. */
  const newLine = () => {
    const prev = lines[lines.length - 1]
    let cut = prev.length
    while (cut > 0 && !isSpace(prev[cut - 1])) cut--
    const carried = cut > 0 ? prev.splice(cut) : []
    while (prev.length && isSpace(prev[prev.length - 1])) prev.pop()
    lines.push(carried)
    x = carried.reduce((a, p) => a + p.width, 0)
  }
  for (const r of runs) {
    const font = fontFor(fonts, !!(opts.bold || opts.heavy || r.bold || r.gui === 'button' || r.gui === 'menu'), !!r.italic)
    const s = r.sup ? size * 0.65 : size
    const rise = r.sup ? size * 0.35 : 0
    const text = opts.upper ? r.text.toUpperCase() : r.text
    if (r.gui === 'button') {
      // One piece: a button never wraps inside, as on screen.
      const pad = s * 0.3
      const box = pieces(text, font, fonts, s, rise, opts.heavy)
      const w = lineWidth(box) + 2 * pad
      if (x + w > maxWidth && x > 0) newLine()
      lines[lines.length - 1].push({ text, font, size: s, rise, width: w, box, pad })
      x += w
      continue
    }
    for (const word of text.split(/(\s+)/)) {
      if (!word) continue
      if (/^\s+$/.test(word)) {
        if (x === 0) continue
        const [space] = pieces(' ', font, fonts, s, rise, opts.heavy)
        lines[lines.length - 1].push({ ...space, underline: r.underline })
        x += space.width
        continue
      }
      for (const p of pieces(word, font, fonts, s, rise, opts.heavy)) {
        p.underline = r.underline
        if (x + p.width > maxWidth && x > 0) newLine()
        while (!p.shape && p.text.length > 1 && x + p.width > maxWidth) {
          if (x > 0) { lines.push([]); x = 0; continue }
          const head = p.text.slice(0, fitting(p, maxWidth))
          if (head === p.text) break
          lines[lines.length - 1].push({ ...p, text: head, width: textWidth(head, p) })
          p.text = p.text.slice(head.length)
          p.width = textWidth(p.text, p)
          lines.push([])
        }
        lines[lines.length - 1].push(p)
        x += p.width
      }
    }
  }
  return lines
}

/** Width of the widest word, leaving out ones that have to be broken anyway (LONG_WORD). */
function widestWord(text: string, fonts: Fonts, opts: { bold?: boolean }): number {
  let widest = 0
  let word: Line = []
  for (const p of [...wrap(parseMarkup(text), fonts, SIZE, Infinity, opts).flat(), undefined]) {
    if (p && p.text !== ' ') { word.push(p); continue }
    if (word.reduce((n, x) => n + x.text.length, 0) < LONG_WORD) widest = Math.max(widest, lineWidth(word))
    word = []
  }
  return widest
}

const lineWidth = (l: Line) => l.reduce((a, p) => a + p.width, 0)

interface RowLayout { text: Line[]; value: Line[]; height: number; item: ChecklistItem }

function layoutRow(item: ChecklistItem, style: SectionStyle, fonts: Fonts, innerWidth: number): RowLayout {
  const lh = SIZE * LINE
  const bullet = item.indent === 1
  const critical = item.type === 'critical' || item.type === 'warning' // bold rows
  const indent = bullet ? BULLET_INDENT_MM * PT : 0
  let value: Line[] = []
  let valueWidth = 0
  if (item.expected) {
    // The value keeps its natural width up to 75 %; the description wraps first (as in the HTML).
    value = wrap(parseMarkup(item.expected), fonts, SIZE, innerWidth * 0.75, { bold: style === 'emergency' || critical })
    // A wide answer wraps when the description would otherwise be too narrow for one of its words.
    const room = innerWidth - indent - GAP_MM * PT - widestWord(item.text, fonts, { bold: critical })
    if (Math.max(...value.map(lineWidth)) > room && room > innerWidth * 0.25) {
      value = wrap(parseMarkup(item.expected), fonts, SIZE, room, { bold: style === 'emergency' || critical })
    }
    valueWidth = Math.max(...value.map(lineWidth))
  }
  const textWidth = innerWidth - indent - (item.expected ? valueWidth + GAP_MM * PT : 0)
  const text = wrap(parseMarkup(item.text), fonts, SIZE, Math.max(textWidth, SIZE * 2), { bold: critical })
  return { text, value, height: Math.max(text.length, value.length, 1) * lh, item }
}

interface SectionLayout { title: Line[]; titleHeight: number; rows: RowLayout[]; border: number }

function layoutSection(s: ChecklistSection, fonts: Fonts, boxWidth: number): SectionLayout {
  const st = STYLE[s.style ?? 'normal']
  const inner = boxWidth - 2 * st.width - 2 * PAD_MM * PT
  const title = wrap(parseMarkup(s.title), fonts, TITLE_SIZE, inner, { heavy: true, upper: true })
  const titleHeight = title.length * TITLE_SIZE * LINE + (TITLE_PAD_MM.top + TITLE_PAD_MM.bottom) * PT
  return { title, titleHeight, rows: s.items.map((it) => layoutRow(it, s.style ?? 'normal', fonts, inner)), border: st.width }
}

/** Draws one piece of text with its left end at (x, y) on the baseline. */
function drawPiece(page: PDFPage, p: Piece, x: number, y: number, colour: RGB) {
  if (p.box) {
    // Frame from just below the descenders to just above the capitals, inside the line.
    page.drawRectangle({ x: x + 0.4, y: y - DESCENT * p.size, width: p.width - 0.8, height: (ASCENT + DESCENT) * p.size * 0.98,
      borderColor: colour, borderWidth: 0.6 })
    let cx = x + (p.pad ?? 0)
    for (const inner of p.box) { drawPiece(page, inner, cx, y, colour); cx += inner.width }
  } else if (p.shape) {
    page.drawSvgPath(SHAPES[p.shape], { x, y: y + p.rise + 0.7 * p.size, scale: p.size, color: colour })
  } else if (p.text !== ' ') {
    if (p.heavy) {
      page.pushOperators(pushGraphicsState(), setTextRenderingMode(TextRenderingMode.FillAndOutline), setStrokingColor(colour),
        setLineWidth(HEAVY.outline * p.size), setCharacterSpacing(HEAVY.spacing * p.size))
    }
    page.drawText(p.text, { x, y: y + p.rise, size: p.size, font: p.font, color: colour })
    if (p.heavy) page.pushOperators(popGraphicsState())
  }
}

/** Draws lines of text starting at (x, top) in PDF coordinates (y grows upwards). */
function drawLines(page: PDFPage, lines: Line[], x: number, top: number, size: number, colour: RGB, align: 'left' | 'centre' | 'right' = 'left', right = 0) {
  const lh = size * LINE
  lines.forEach((line, i) => {
    const baseline = top - i * lh - ((lh - (ASCENT + DESCENT) * size) / 2 + ASCENT * size)
    let cx = align === 'right' ? right - lineWidth(line) : align === 'centre' ? (x + right - lineWidth(line)) / 2 : x
    for (const p of line) {
      drawPiece(page, p, cx, baseline, colour)
      if (p.underline) {
        const uy = baseline - p.size * 0.12
        page.drawLine({ start: { x: cx, y: uy }, end: { x: cx + p.width, y: uy }, thickness: p.size * 0.06, color: colour })
      }
      cx += p.width
    }
  })
}

function drawBox(page: PDFPage, s: ChecklistSection, sl: SectionLayout, from: number, to: number, showTitle: boolean,
  fonts: Fonts, x: number, top: number, width: number, marks?: PrintableChecklist['marks']): number {
  const bars: [y: number, height: number][] = []
  const st = STYLE[s.style ?? 'normal']
  const bw = st.width
  const shade = bands(s.items, s.style)
  const innerX = x + bw
  const innerW = width - 2 * bw
  let y = top - bw
  if (showTitle) {
    if (st.titleFill) page.drawRectangle({ x: innerX, y: y - sl.titleHeight, width: innerW, height: sl.titleHeight, color: st.titleFill })
    drawLines(page, sl.title, innerX + PAD_MM * PT, y - TITLE_PAD_MM.top * PT, TITLE_SIZE, st.whiteTitle ? WHITE : BLACK)
    if (marks?.sections.includes(s.id)) bars.push([y - sl.titleHeight, sl.titleHeight])
    y -= sl.titleHeight
  }
  for (let i = from; i < to; i++) {
    const r = sl.rows[i]
    const abort = r.item.type === 'abort'
    const t = r.item.type
    const fill = abort ? ABORT : t === 'caution' ? CAUTION : t === 'warning' ? WARNING : shade[i] ? SHADE : undefined
    if (fill) page.drawRectangle({ x: innerX, y: y - r.height, width: innerW, height: r.height, color: fill })
    const fg = abort ? WHITE : t === 'critical' ? CRITICAL : t === 'warning' ? WARNING_INK : BLACK
    const left = innerX + PAD_MM * PT
    const right = innerX + innerW - PAD_MM * PT
    if (r.item.indent === 1) {
      drawLines(page, [[{ text: '•', font: fonts.regular, size: SIZE, rise: 0, width: 0 }]], left + 1.5 * PT, y, SIZE, fg)
      drawLines(page, r.text, left + BULLET_INDENT_MM * PT, y, SIZE, fg)
    } else {
      drawLines(page, r.text, left, y, SIZE, fg)
    }
    if (r.value.length) drawLines(page, r.value, 0, y, SIZE, fg, 'right', right)
    if (marks?.items.includes(r.item.id)) bars.push([y - r.height, r.height])
    y -= r.height
  }
  const height = top - (y - bw)
  if (bw) page.drawRectangle({ x: x + bw / 2, y: top - height + bw / 2, width: width - bw, height: height - bw, borderColor: st.border, borderWidth: bw })
  // Over the border, so last (SectionBox.svelte, .marked).
  for (const [at, h] of bars) page.drawRectangle({ x: x - CHANGE_BAR * PT, y: at, width: CHANGE_BAR * PT + bw, height: h, color: BLACK })
  return height
}

async function embedLogo(doc: PDFDocument, logo: string): Promise<PDFImage | null> {
  // PDF cannot embed SVG: SVG logos are drawn to a PNG first, filling the logo box at 600 dpi (LOGO_PX).
  const dataUrl = await logoToPng(logo)
  const [meta, b64] = dataUrl.split(',')
  const bytes = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0))
  if (meta.includes('png')) return doc.embedPng(bytes)
  if (meta.includes('jpeg') || meta.includes('jpg')) return doc.embedJpg(bytes)
  return null // logos are stored as SVG, PNG or JPEG; other formats are skipped
}

export async function buildPdf(c: PrintableChecklist, logoUrl?: string): Promise<Uint8Array> {
  const settings = c.print ?? DEFAULT_PRINT
  const g = geometry(settings)
  const doc = await PDFDocument.create()
  doc.setTitle(c.title.replace(/[*^]/g, ''))
  doc.setCreator('UAV Checklist')
  const fonts: Fonts = {
    regular: await doc.embedFont(StandardFonts.Helvetica),
    bold: await doc.embedFont(StandardFonts.HelveticaBold),
    italic: await doc.embedFont(StandardFonts.HelveticaOblique),
    boldItalic: await doc.embedFont(StandardFonts.HelveticaBoldOblique),
    symbol: await doc.embedFont(StandardFonts.Symbol),
    dingbats: await doc.embedFont(StandardFonts.ZapfDingbats),
  }
  const colW = g.columnWidth * PT
  const sections = c.sections.map((s) => layoutSection(s, fonts, colW))
  const measured: MeasuredSection[] = sections.map((sl, i) => ({
    title: sl.titleHeight,
    items: sl.rows.map((r) => r.height),
    levels: c.sections[i].items.map((it) => it.indent ?? 0),
    border: 2 * sl.border,
    keepTogether: c.sections[i].style === 'emergency',
  }))
  const pages = layout(measured, { columnHeight: g.contentHeight * PT, columns: settings.columns, gap: g.sectionGap * PT })
  const logo = logoUrl ? await embedLogo(doc, logoUrl) : null
  const W = g.width * PT
  const H = g.height * PT
  const line = (text: string, size: number, width: number, bold = false) => wrap([{ text }], fonts, size, width, { bold }).slice(0, 1)
  const safetyClass = line(c.safetyClass ?? '', 10.5, g.contentWidth * PT / 4, true)
  const mark = revisionMark(c)
  const markLine = mark ? line(mark, 10.5, W, true) : []
  const version = line(`v${c.revision}`, 10.5, W)
  const date = line(c.revisionDate ?? '', FOOTER_SIZE, W)

  pages.forEach((columns, pi) => {
    const page = doc.addPage([W, H])
    // Header: logo left, title centre, class above draft and version right.
    const hTop = H - g.margin.top * PT
    const hMid = hTop - (g.header * PT) / 2
    const left = g.margin.side * PT
    const right = W - g.margin.side * PT
    if (logo) {
      const scale = Math.min((10 * PT) / logo.height, (40 * PT) / logo.width)
      page.drawImage(logo, { x: left, y: hMid - (logo.height * scale) / 2, width: logo.width * scale, height: logo.height * scale })
    }
    const title = wrap(parseMarkup(c.title), fonts, 12, (right - left) / 2, { heavy: true })
    drawLines(page, title.slice(0, 1), left, hMid + 6.9, 12, BLACK, 'centre', right)
    const revTop = hMid + (c.safetyClass ? 0 : 6)
    drawLines(page, safetyClass, 0, revTop + 10.5 * LINE, 10.5, BLACK, 'right', right)
    drawLines(page, version, 0, revTop, 10.5, BLACK, 'right', right)
    drawLines(page, markLine, 0, revTop, 10.5, DRAFT_RED, 'right', right - lineWidth(version[0]) - 3)

    // Columns.
    const contentTop = H - g.contentTop * PT
    let deepest = contentTop
    columns.forEach((segments, ci) => {
      const x = left + ci * (colW + g.columnGap * PT)
      let y = contentTop
      segments.forEach((seg, si) => {
        if (si > 0) y -= g.sectionGap * PT
        y -= drawBox(page, c.sections[seg.section], sections[seg.section], seg.from, seg.to, seg.showTitle, fonts, x, y, colW, c.marks)
      })
      deepest = Math.min(deepest, y)
    })
    for (let ci = 1; ci < columns.length; ci++) {
      const sx = left + ci * (colW + g.columnGap * PT) - (g.columnGap * PT) / 2
      page.drawLine({ start: { x: sx, y: contentTop }, end: { x: sx, y: deepest }, thickness: 0.75, color: BLACK })
    }

    // Footer: date centre, page number right; the additional footer on a line above.
    const lh = FOOTER_SIZE * LINE
    const fTop = g.margin.bottom * PT + lh
    const extra = wrap(parseMarkup(c.effectivity ?? ''), fonts, FOOTER_SIZE, right - left)
    drawLines(page, extra.slice(0, 1), left, fTop + lh, FOOTER_SIZE, BLACK)
    drawLines(page, date, left, fTop, FOOTER_SIZE, BLACK, 'centre', right)
    drawLines(page, line(`Page ${pi + 1}`, FOOTER_SIZE, W), 0, fTop, FOOTER_SIZE, BLACK, 'right', right)
  })
  return doc.save()
}

export async function exportPdf(c: PrintableChecklist, logo?: string): Promise<void> {
  const bytes = await buildPdf(c, logo)
  const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: 'application/pdf' }))
  const a = Object.assign(document.createElement('a'), { href: url, download: safeFilename(c.title).replace(/\.json$/, '.pdf') })
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
