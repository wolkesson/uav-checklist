/**
 * Word (.docx) import: reads a checklist made with the tables-in-columns Word template (one table
 * per phase, "item ⇥ ANSWER" rows), and files made by this app's own Word export.
 *
 * Word files say how things look, not what they mean, so some rows are guesses. Nothing is dropped
 * silently: everything uncertain is flagged on its row (`flags`) and everything that could not be
 * kept is listed (`findings`), for the review screen. See ADR 0010 in docs/adr/.
 */
import {
  DEFAULT_PRINT, newId, setItemType,
  type Checklist, type ChecklistItem, type ChecklistSection, type ItemType, type SectionStyle,
} from '../model'
import { MENU_SEP, plainText, toMarkup, type Run } from '../markup'
import { colour, isOn, Styles, val } from './styles'
import { child, descendants, parseXml, textOf, type XmlNode } from './xml'
import { openZip, type Zip } from './zip'

export interface WordFinding {
  title: string
  /** What it means for the user. */
  detail: string
  /** The affected texts. */
  examples: string[]
  /** Content may be missing or changed: shown first, as a caution. */
  important: boolean
}

export interface WordImport {
  fileName: string
  checklist: Checklist
  /** First picture in the page header, still in its original format. */
  logo?: { name: string; data: Uint8Array<ArrayBuffer> }
  findings: WordFinding[]
  /** Item id -> why this row should be checked. */
  flags: Record<string, string>
}

const FINDINGS = {
  missing: ['Words not imported', 'These words are in the Word file but not in the imported checklist. Add them in the editor.', true],
  tracked: ['Tracked changes accepted', 'The Word file has changes that were never accepted or rejected. The import uses the new text and leaves out the removed text.', true],
  comment: ['Word comments not imported', 'Read them before you use the checklist.', true],
  picture: ['Pictures not imported', 'Checklists cannot hold pictures. Text labels on a drawing are kept in a section of their own.', true],
  header: ['Text in the page header has no field', 'It is kept in the checklist’s description, which is not printed.', true],
  noVersion: ['No version found', 'Version 1 is used.', true],
  hidden: ['Hidden text not imported', 'This text is hidden in Word.', true],
  footnote: ['Footnotes not imported', 'The Word file has footnotes or endnotes.', true],
  logo: ['Logo not imported', 'The picture format could not be read. Add it with Logo in the app menu.', true],
  numbering: ['Step numbers not kept', 'The steps keep their order.', false],
  nesting: ['Sub-levels made one level', 'Checklists have one level of indented rows.', false],
  untitled: ['Text without a title', 'It was put in a section named “Notes” or “Untitled section”.', false],
  nestedTable: ['Table inside a table', 'Its rows were added to the surrounding section.', false],
  breaks: ['Page and column breaks not kept', 'The app divides the pages itself.', false],
} satisfies Record<string, [string, string, boolean]>
type FindingKind = keyof typeof FINDINGS

/** One character with the formatting that matters. '\t' is a tab, '\n' a line break. */
interface Char { c: string; b: boolean; i: boolean; u: boolean; sup: boolean; red: boolean; /** Framed: a GUI button. */ box: boolean }
type Rich = Char[]
const SPACE: Char = { c: ' ', b: false, i: false, u: false, sup: false, red: false, box: false }

const CRITICAL_REDS = ['FF0000', 'C00000']
const NEUTRAL_FILLS = [undefined, 'F2F2F2', 'FFFFFF']
const ROW_TYPES: Record<string, ItemType> = { FFFF00: 'caution', E04403: 'abort', FF0000: 'warning', FFC7CE: 'warning' }
const BOX_STYLES: Record<string, SectionStyle> = { '00B0F0': 'info', '92D050': 'green', FF0000: 'emergency' }
/** Symbol-font characters seen in checklists. */
const SYMBOLS: Record<string, string> = { 'webdings 3B': '⏸' }
/** Wrappers that only group their content. */
const WRAPPERS = ['w:sdt', 'w:sdtContent', 'w:customXml', 'w:smartTag', 'w:ins', 'w:moveTo', 'w:hyperlink', 'w:fldSimple']

const isSpace = (c: string) => /\s/.test(c)
const plain = (r: Rich) => r.map((x) => x.c).join('').replace(/\s+/g, ' ').trim()
const inked = (r: Rich) => r.filter((x) => !isSpace(x.c))
const clean = (s: string) => s.replace(/\s+/g, ' ').trim()

/** Plain text as markup: characters with a meaning in markup are escaped. */
const asText = (text: string, bold = false) => toMarkup([{ text, bold }])

/** Rich text -> the app's inline markup (markup.ts). */
function markup(rich: Rich): string {
  const runs: Run[] = []
  for (const x of rich) {
    const last = runs[runs.length - 1]
    const joins = last && x.box === (last.gui === 'button')
    // A space takes the formatting of the text before it, so words are not split up.
    if (joins && (isSpace(x.c) || (last.bold === x.b && last.italic === x.i && last.underline === x.u && last.sup === x.sup))) last.text += x.c
    else {
      const on = !isSpace(x.c) || x.box
      runs.push({ text: x.c, bold: on && x.b, italic: on && x.i, underline: on && x.u, sup: on && x.sup, ...(x.box && { gui: 'button' as const }) })
    }
  }
  // The app's own Word export writes a menu path as bold items with › between them.
  runs.forEach((r, i) => {
    const [before, after] = [runs[i - 1], runs[i + 1]]
    if (r.text.trim() !== MENU_SEP || r.bold || !before?.bold || !after?.bold) return
    r.gui = 'menu-sep'
    for (const x of [before, after]) { x.gui = 'menu'; x.bold = false }
    // Later separators look for bold items, so the last one stays bold until the path ends.
    if (runs[i + 2]?.text.trim() === MENU_SEP) after.bold = true
  })
  return clean(toMarkup(runs))
}

/** Removes bold / italic that covers the whole text: there it is part of the row's look, not emphasis. */
function withoutUniform(rich: Rich, italic = true): Rich {
  const ink = inked(rich)
  const b = ink.some((x) => x.b) && ink.every((x) => x.b || x.box)
  const i = italic && ink.length > 0 && ink.every((x) => x.i)
  return b || i ? rich.map((x) => ({ ...x, b: x.b && !b, i: x.i && !i })) : rich
}

/** On each line, the text before the first tab is the description and the rest is the answer. */
function splitAtTab(rich: Rich): [Rich, Rich] {
  const text: Rich = []
  const answer: Rich = []
  let side = text
  for (const x of rich) {
    if (x.c === '\n') { side.push(SPACE); side = text; text.push(SPACE) }
    else if (x.c === '\t') { side = answer; answer.push(SPACE) }
    else side.push(x)
  }
  return [text, answer]
}

const words = (s: string) => s.match(/[\p{L}\p{N}]+/gu) ?? []

class Reader {
  sections: ChecklistSection[] = []
  flags: Record<string, string> = {}
  private found = new Map<FindingKind, string[]>()
  private current?: ChecklistSection
  /** Text boxes found in the current block; they become a section after it. */
  private labels: XmlNode[] = []
  /** Untitled or loose-text sections that may take more loose rows. */
  private loose = new Set<ChecklistSection>()
  private hasTables = false

  constructor(private styles: Styles) {}

  log(kind: FindingKind, example = '') {
    const list = this.found.get(kind) ?? []
    if (example ? !list.includes(example) : !this.found.has(kind)) list.push(...(example ? [example] : []))
    this.found.set(kind, list)
  }
  findings(): WordFinding[] {
    return (Object.keys(FINDINGS) as FindingKind[]).filter((k) => this.found.has(k)).map((k) => {
      const [title, detail, important] = FINDINGS[k]
      return { title, detail, important, examples: this.found.get(k)! }
    })
  }

  // ---- text

  private changeText = (n: XmlNode) => {
    let s = ''
    const walk = (x: XmlNode) => {
      if (x.name === 'w:t' || x.name === 'w:delText') s += textOf(x)
      else if (['w:tab', 'w:br', 'w:ptab'].includes(x.name)) s += ' '
      else x.children.forEach(walk)
    }
    walk(n)
    return clean(s)
  }

  /** The visible text of a paragraph with tracked changes accepted; pictures and text boxes are left out. */
  rich(p: XmlNode): Rich {
    const out: Rich = []
    const paragraphColour = this.styles.textColour(val(child(p, 'w:pPr'), 'w:pStyle'))
    const walk = (n: XmlNode) => {
      for (const r of n.children) {
        if (r.name === 'w:moveFrom') continue // reported where the text was moved to
        if (r.name === 'w:del') {
          const t = this.changeText(r)
          if (t) this.log('tracked', `Removed: ${t}`)
        } else if (WRAPPERS.includes(r.name)) {
          if (r.name === 'w:ins' || r.name === 'w:moveTo') {
            const t = this.changeText(r)
            if (t) this.log('tracked', `${r.name === 'w:ins' ? 'Added' : 'Moved'}: ${t}`)
          }
          walk(r)
        } else if (r.name === 'w:r') this.run(r, paragraphColour, out)
      }
    }
    walk(p)
    return out
  }

  private run(r: XmlNode, paragraphColour: string | undefined, out: Rich) {
    const pr = child(r, 'w:rPr')
    if (isOn(val(pr, 'w:vanish'))) {
      const t = this.changeText(r)
      if (t) this.log('hidden', t)
      return
    }
    // A colour set directly on the text wins over its style, also when it is set back to automatic.
    const own = val(pr, 'w:color')
    const ink = own !== undefined ? colour(own) : (this.styles.textColour(val(pr, 'w:rStyle')) ?? paragraphColour)
    const box = !['none', 'nil', '', undefined].includes(val(pr, 'w:bdr'))
    const fmt = {
      b: isOn(val(pr, 'w:b')) && !box, // buttons are bold anyway
      i: isOn(val(pr, 'w:i')),
      u: !['none', '', undefined].includes(val(pr, 'w:u')), box,
      sup: val(pr, 'w:vertAlign') === 'superscript', red: !!ink && CRITICAL_REDS.includes(ink),
    }
    const add = (s: string) => { for (const c of s) out.push({ c, ...fmt }) }
    for (const x of r.children) {
      if (x.name === 'w:t') add(textOf(x))
      else if (x.name === 'w:tab' || x.name === 'w:ptab') add('\t')
      else if (x.name === 'w:noBreakHyphen') add('-')
      else if (x.name === 'w:br' || x.name === 'w:cr') {
        if (x.attrs['w:type'] === 'page' || x.attrs['w:type'] === 'column') this.log('breaks')
        else add('\n')
      } else if (x.name === 'w:sym') {
        const code = (x.attrs['w:char'] ?? '').toUpperCase().replace(/^F0/, '')
        add(SYMBOLS[`${(x.attrs['w:font'] ?? '').toLowerCase()} ${code}`] ?? '\uFFFD')
      } else if (x.name === 'w:footnoteReference' || x.name === 'w:endnoteReference') this.log('footnote')
    }
  }

  /** Notes pictures and collects text boxes. `mc:Fallback` repeats the drawing for old programs. */
  private drawings(p: XmlNode) {
    this.labels.push(...descendants(p, 'w:txbxContent', ['mc:Fallback']))
    const skip = ['mc:Fallback']
    if (['pic:pic', 'v:imagedata', 'w:object', 'c:chart', 'dgm:relIds'].some((n) => descendants(p, n, skip).length)) this.log('picture')
  }

  /** Indent and list membership of a paragraph. `raw` is its text including leading spaces. */
  private position(p: XmlNode, raw: string): { indented: boolean; ordered: boolean } {
    const pPr = child(p, 'w:pPr')
    const list = this.styles.list(pPr)
    if (list && list.level > 0) this.log('nesting', clean(raw))
    if (list?.ordered) this.log('numbering', clean(raw))
    const ind = child(pPr, 'w:ind')
    const left = Number(ind?.attrs['w:left'] ?? ind?.attrs['w:start'] ?? 0)
    // With the bullet switched off, a hanging indent puts the first line back at the margin.
    const start = left - Number(ind?.attrs['w:hanging'] ?? 0)
    // 300 twips = 5 mm; smaller indents in the template only fine-tune the alignment.
    return { indented: !!list || start >= 300 || /^( {2,}|\s*[-•–]\s)/.test(raw), ordered: !!list?.ordered }
  }

  // ---- sections and rows

  private open(title: string, style: SectionStyle) {
    this.current = { id: newId(), title, ...(style !== 'normal' && { style }), items: [] }
    this.sections.push(this.current)
    return this.current
  }

  private add(text: string, expected: string, type: ItemType, indented: boolean, flag?: string): ChecklistItem {
    const s = this.current!
    const item: ChecklistItem = { id: newId(), kind: 'check', text, expected }
    setItemType(item, type)
    if (indented && s.items.length) item.indent = 1
    s.items.push(item)
    if (text.includes('\uFFFD') || expected.includes('\uFFFD')) flag ??= 'Contains a symbol that could not be read (shown as \uFFFD).'
    if (flag) this.flags[item.id] = flag
    return item
  }

  /** Paragraphs and tables of a container, looking through grouping elements. */
  private *blocks(n: XmlNode): Generator<XmlNode> {
    for (const c of n.children) {
      if (c.name === 'w:p' || c.name === 'w:tbl') yield c
      else if (WRAPPERS.includes(c.name)) yield* this.blocks(c)
    }
  }
  private inside(n: XmlNode, name: string): XmlNode[] {
    return n.children.flatMap((c) => (c.name === name ? [c] : WRAPPERS.includes(c.name) ? this.inside(c, name) : []))
  }
  private paragraphs(cell: XmlNode): XmlNode[] {
    return [...this.blocks(cell)].flatMap((b) => {
      if (b.name === 'w:p') return [b]
      this.log('nestedTable')
      return this.inside(b, 'w:tr').flatMap((r) => this.inside(r, 'w:tc')).flatMap((c) => this.paragraphs(c))
    })
  }

  body(body: XmlNode) {
    const blocks = [...this.blocks(body)]
    this.hasTables = blocks.some((b) => b.name === 'w:tbl')
    for (const b of blocks) {
      if (b.name === 'w:tbl') this.table(b)
      else this.looseParagraph(b)
      this.flushLabels()
    }
    if (body.children.some((c) => c.name === 'w:altChunk')) this.log('missing', '(embedded document)')
  }

  private table(t: XmlNode) {
    const tblPr = child(t, 'w:tblPr')
    let style: SectionStyle | undefined
    let titled = false
    for (const tr of this.inside(t, 'w:tr')) {
      if (child(child(tr, 'w:trPr'), 'w:del')) {
        const t = this.changeText(tr)
        if (t) this.log('tracked', `Removed: ${t}`)
        continue
      }
      const cells = this.inside(tr, 'w:tc')
      if (!cells.length) continue
      const rows = cells.map((c) => this.paragraphs(c).map((p) => ({ p, rich: this.rich(p) })))
      for (const { p } of rows.flat()) this.drawings(p)
      if (!rows.flat().some((x) => plain(x.rich))) continue
      const fill = colour(val(child(cells[0], 'w:tcPr'), 'w:shd', 'w:fill'))
      if (!style) {
        const border = this.styles.tableBorder(tblPr)
        style = border === 'none' && !val(tblPr, 'w:tblStyle') ? 'notes'
          : (BOX_STYLES[border ?? ''] ?? BOX_STYLES[this.styles.titleFill(tblPr) ?? ''] ?? BOX_STYLES[fill ?? ''] ?? 'normal')
      }
      const [left, ...rest] = rows
      const isTitleStyle = left.some((x) => plain(x.rich) && this.styles.isTitle(val(child(x.p, 'w:pPr'), 'w:pStyle')))
      const hasAnswer = rest.flat().some((x) => plain(x.rich)) || left.some((x) => plain(splitAtTab(x.rich)[1]))
      if (isTitleStyle || (!titled && !hasAnswer)) {
        // Titles are bold capitals anyway; only superscript ("1st") is worth keeping.
        const all = rows.flat().flatMap((x) => [...x.rich, SPACE]).map((x) => ({ ...x, b: false, i: false }))
        this.open(markup(all), style)
        titled = true
        continue
      }
      if (!titled) {
        titled = true
        // A heading paragraph just above the table is its title.
        if (this.current && this.current.items.length === 0) {
          if (style === 'normal') delete this.current.style
          else this.current.style = style
        } else {
          this.open('Untitled section', style)
          this.log('untitled', plain(left[0]?.rich ?? []))
        }
      }
      this.row(left, rest, fill, style)
    }
  }

  private row(left: { p: XmlNode; rich: Rich }[], rest: { rich: Rich }[][], cellFill: string | undefined, style: SectionStyle) {
    // Answers in the second column belong to the description on the same line.
    const beside: Rich[] = left.map(() => [])
    for (const cell of rest) cell.forEach((x, i) => {
      if (plain(x.rich)) beside[Math.min(i, left.length - 1)].push(SPACE, ...x.rich.map((ch) => (ch.c === '\t' || ch.c === '\n' ? { ...ch, c: ' ' } : ch)))
    })
    const fillOf = (p: XmlNode) => colour(val(child(p, 'w:pPr'), 'w:shd', 'w:fill'))
    const fill = NEUTRAL_FILLS.includes(cellFill)
      ? left.filter((x) => plain(x.rich)).map((x) => fillOf(x.p)).find((f) => !NEUTRAL_FILLS.includes(f)) ?? cellFill
      : cellFill
    const rowType = fill ? ROW_TYPES[fill] : undefined
    const made: ChecklistItem[] = []

    left.forEach(({ p, rich }, i) => {
      const raw = rich.map((x) => x.c).join('')
      let { indented } = this.position(p, raw)
      // A typed bullet ("•⇥Text", "- Text") is layout, not text.
      const bullet = /^\s*[-•–]\s+/.exec(raw)?.[0].length ?? 0
      let [a, b] = splitAtTab(rich.slice(bullet))
      b = [...b, ...beside[i]]
      if (rowType) { a = withoutUniform(a); b = withoutUniform(b) }
      if (style === 'emergency') b = withoutUniform(b, false)
      const critical = !rowType && [...a, ...b].some((x) => x.red && !isSpace(x.c))
      if (critical) { a = withoutUniform(a); b = withoutUniform(b) }
      let text = markup(a)
      let answer = markup(b)
      if (!text && !answer) return

      let flag: string | undefined
      if (!text) {
        const above = made[made.length - 1]
        const ownRow = this.styles.isListStyle(val(child(p, 'w:pPr'), 'w:pStyle'))
        if (above && !above.expected && !ownRow) {
          above.expected = answer
          this.flags[above.id] = 'The answer stood on the line below in Word.'
          return
        }
        text = answer
        answer = ''
        indented ||= made.length > 0
        flag = 'Had no description in Word, only an answer.'
      }

      let type: ItemType = critical ? 'critical' : 'check'
      if (rowType === 'caution' && made.length) {
        // A yellow condition with actions under it: the actions stay steps to tick.
        indented = true
        flag ??= 'In a yellow box in Word. Kept as a step to tick, without the colour.'
      } else if (rowType) type = rowType
      else if (!NEUTRAL_FILLS.includes(fill)) flag ??= `${fill === '92D050' ? 'Green' : 'Coloured'} row in Word. There is no such item type.`
      else if (!critical && !answer && left.length === 1 && inked(a).every((x) => x.i)) {
        type = 'note' // a row all in italics is an explanation
        text = markup(withoutUniform(a))
      }
      made.push(this.add(text, answer, type, indented, flag))
    })

    // A row without an answer that has rows under it is a heading; so is a bold row just above such a heading.
    for (let i = made.length - 2; i >= 0; i--) {
      const [item, next] = [made[i], made[i + 1]]
      if (item.indent || item.kind !== 'check' || item.expected || item.type) continue
      if (next.indent || (next.kind === 'note' && !next.type && /^\*\*[^*]+\*\*$/.test(item.text))) setItemType(item, 'note')
    }
  }

  /** Text outside the tables: a title starts a section, other lines are its rows. */
  private looseParagraph(p: XmlNode) {
    this.drawings(p)
    const rich = this.rich(p)
    if (!plain(rich)) return
    const asSteps = !this.hasTables // a document without tables: its lines are the checklist
    if (this.styles.isTitle(val(child(p, 'w:pPr'), 'w:pStyle'))) {
      this.loose.add(this.open(markup(withoutUniform(rich)), asSteps ? 'normal' : 'notes'))
      return
    }
    const raw = rich.map((x) => x.c).join('')
    const { indented, ordered } = this.position(p, raw)
    const [a, b] = splitAtTab(rich.slice(/^\s*[-•–]\s+/.exec(raw)?.[0].length ?? 0))
    if (!this.current || !this.loose.has(this.current)) {
      this.loose.add(this.open('Notes', asSteps ? 'normal' : 'notes'))
      this.log('untitled', plain(rich))
    }
    // Numbered lines are steps to do, so the section gets tick boxes.
    if (ordered) delete this.current!.style
    const text = markup(a)
    const type: ItemType = ordered || asSteps ? 'check' : 'note'
    if (text) this.add(text, markup(b), type, indented && !ordered && !asSteps)
    else this.add(markup(b), '', type, true, 'Had no description in Word, only an answer.')
  }

  /** Text boxes on a drawing, e.g. what each switch on the controller does. */
  private flushLabels() {
    const boxes = this.labels.map((t) => this.paragraphs(t).map((p) => this.rich(p)).filter((r) => plain(r))).filter((b) => b.length)
    this.labels = []
    if (!boxes.length) return
    this.open('Drawing labels', 'notes')
    for (const [first, ...lines] of boxes) {
      if (!lines.some((l) => l.some((x) => x.c === '\t'))) {
        this.add(asText(clean([first, ...lines].map(plain).join(' '))), '', 'note', false)
        continue
      }
      this.add(asText(plain(first), true), '', 'note', false)
      for (const l of lines) {
        const [text, ...answer] = l.map((x) => x.c).join('').split('\t').map(clean).filter(Boolean)
        this.add(asText(text), asText(answer.join(' ')), 'note', true, answer.length ? undefined : 'Has no label in Word.')
      }
    }
  }

  /** Safety net, independent of the code above: is every visible word of the document in the result? */
  checkComplete(body: XmlNode) {
    let source = ''
    const walk = (n: XmlNode) => {
      if (['w:del', 'w:moveFrom', 'mc:Fallback', 'w:pPr'].includes(n.name)) return
      if (n.name === 'w:tr' && child(child(n, 'w:trPr'), 'w:del')) return
      if (n.name === 'w:r' && isOn(val(child(n, 'w:rPr'), 'w:vanish'))) return
      if (n.name === 'w:t') { source += textOf(n); return }
      if (['w:tab', 'w:ptab', 'w:br', 'w:cr', 'w:noBreakHyphen', 'w:sym'].includes(n.name)) source += ' '
      if (n.name === 'w:txbxContent') source += ' '
      n.children.forEach(walk)
      if (n.name === 'w:p') source += ' '
    }
    walk(body)
    const have = new Map<string, number>()
    for (const s of this.sections) {
      for (const t of [s.title, ...s.items.flatMap((i) => [i.text, i.expected ?? ''])]) {
        for (const w of words(plainText(t))) have.set(w, (have.get(w) ?? 0) + 1)
      }
    }
    for (const w of words(source)) {
      const n = have.get(w) ?? 0
      if (n) have.set(w, n - 1)
      else this.log('missing', w)
    }
  }
}

// ---- page header, footer and properties

const DATE = /\b\d{4}-\d{2}-\d{2}\b/
const SAFETY_CLASS = /^K\s?\d{1,2}$/i
const VERSION = /\bv(?:er(?:sion)?)?\.?\s?(\d+)\b(?!\.\d)/i

/** The parts of a header or footer, split at paragraphs and tabs, with page numbers and the "DRAFT" or "SUPERSEDED" mark left out. */
function parts(reader: Reader, root: XmlNode | undefined): string[] {
  return descendants(root, 'w:p', ['mc:Fallback', 'w:txbxContent'])
    .flatMap((p) => reader.rich(p).map((x) => x.c).join('').split(/[\t\n]/))
    .map((s) => clean(s.replace(/\b(DRAFT|SUPERSEDED)\b/, '').replace(/\b(page|sida)\s*\d*(\s*(of|av|\/)\s*\d+)?\s*$/i, '')))
    .filter(Boolean)
}

async function related(zip: Zip, part: string): Promise<Map<string, string>> {
  const slash = part.lastIndexOf('/') + 1
  const xml = await zip.text(`${part.slice(0, slash)}_rels/${part.slice(slash)}.rels`)
  const folder = part.slice(0, slash)
  return new Map((xml ? parseXml(xml).children : []).filter((r) => r.attrs.Target)
    .map((r) => [r.attrs.Id, r.attrs.Target.startsWith('/') ? r.attrs.Target.slice(1) : folder + r.attrs.Target]))
}

/** Reads a .docx file. Throws an Error with a message for the user if it is not a usable Word checklist. */
export async function readWord(data: ArrayBuffer, fileName: string): Promise<WordImport> {
  const start = new Uint8Array(data, 0, Math.min(4, data.byteLength))
  if (start[0] === 0xd0 && start[1] === 0xcf) {
    throw new Error('This is an old Word file (.doc) or is protected with a password. Open it in Word and save it as .docx without a password.')
  }
  let zip: Zip
  let document: XmlNode
  const load = async (name: string) => {
    const t = await zip.text(name)
    return t === undefined ? undefined : parseXml(t)
  }
  try {
    zip = openZip(data)
    document = (await load('word/document.xml'))!
  } catch {
    throw new Error('The file could not be read as a Word document (.docx).')
  }
  const body = child(document, 'w:body')
  if (!body) throw new Error('The file is not a Word document (.docx).')

  const reader = new Reader(new Styles(await load('word/styles.xml'), await load('word/numbering.xml')))
  reader.body(body)
  if (!reader.sections.some((s) => s.items.length)) throw new Error('No checklist rows were found in the Word file.')
  reader.checkComplete(body)

  // The header and footer used on ordinary pages.
  const rels = await related(zip, 'word/document.xml')
  const sectPr = child(body, 'w:sectPr')
  const partFor = (kind: string) => rels.get(sectPr?.children
    .find((r) => r.name === kind && (r.attrs['w:type'] ?? 'default') === 'default')?.attrs['r:id'] ?? '')
  const headerPart = partFor('w:headerReference')
  const footerPart = partFor('w:footerReference')
  const header = headerPart ? await load(headerPart) : undefined
  const headerParts = parts(reader, header)
  const footerParts = parts(reader, footerPart ? await load(footerPart) : undefined)

  let version: string | undefined
  let date: string | undefined
  /** Takes date and version out of a text and returns what is left. */
  const strip = (s: string, versionFirst: boolean) => {
    const d = DATE.exec(s)
    if (d && (!date || date === d[0])) { date ??= d[0]; s = s.replace(DATE, '') }
    const v = VERSION.exec(s)
    if (v && (!versionFirst || v.index === 0) && (!version || version === v[1])) { version ??= v[1]; s = s.replace(VERSION, '') }
    return clean(s).replace(/^[\s,;·]+|[\s,;·]+$/g, '')
  }
  const core = await load('docProps/core.xml')
  const property = clean(textOf(child(core, 'dc:title')))
  // The safety classification, "K2", stands in the header.
  const safetyClass = headerParts.find((s) => SAFETY_CLASS.test(s))?.toUpperCase()
  const headerText = headerParts.filter((s) => !SAFETY_CLASS.test(s))
  const headerTitle = headerText[0]
  const title = headerTitle || property || fileName.replace(/\.docx$/i, '')
  const headerRest = headerText.slice(1).map((s) => strip(s, false)).filter(Boolean)
  // In the footer a version stands first ("V2"); "App v2" is part of the effectivity text.
  // Parts that are only a version or date are read first, so that one in the other text does not count instead.
  for (const s of footerParts) if (/^v?\d[\d-]*$/i.test(s)) strip(s, true)
  const effectivity = footerParts.map((s) => strip(s, true)).filter(Boolean).join(' ')
  const aircraft = property !== title ? property : ''

  for (const h of headerRest) reader.log('header', h)
  if (!version) reader.log('noVersion')
  for (const c of (await load('word/comments.xml'))?.children ?? []) {
    const t = clean(descendants(c, 'w:p').map((p) => descendants(p, 'w:t').map(textOf).join('')).join(' '))
    if (t) reader.log('comment', t)
  }

  let logo: WordImport['logo']
  const blip = descendants(header, 'a:blip', ['mc:Fallback'])[0]?.attrs['r:embed'] ?? descendants(header, 'v:imagedata')[0]?.attrs['r:id']
  const logoPart = headerPart && blip ? (await related(zip, headerPart)).get(blip) : undefined
  const logoData = logoPart ? await zip.bytes(logoPart) : undefined
  if (logoPart && logoData) logo = { name: logoPart.slice(logoPart.lastIndexOf('/') + 1), data: logoData }

  const now = new Date().toISOString()
  return {
    fileName,
    logo,
    findings: reader.findings(),
    flags: reader.flags,
    checklist: {
      id: newId(),
      title: asText(title),
      aircraft,
      ...(safetyClass && { safetyClass }),
      description: [`Imported from “${fileName}”.`, headerRest.length ? `Page header: ${headerRest.join(', ')}.` : ''].filter(Boolean).join(' '),
      revision: version ? Math.max(1, Number(version)) : 1,
      revisionDate: date ?? now.slice(0, 10),
      status: 'draft',
      effectivity: asText(effectivity),
      print: { ...DEFAULT_PRINT },
      updatedAt: now,
      sections: reader.sections,
    },
  }
}

/** The finding shown when the browser cannot draw the header picture (e.g. EMF / WMF). */
export const logoFinding = (name: string): WordFinding => {
  const [title, detail, important] = FINDINGS.logo
  return { title, detail, important, examples: [name] }
}
