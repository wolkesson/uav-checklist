/**
 * Inline formatting for checklist text, stored as Markdown-like text and shared by the editor,
 * screen, print, PDF and Word output:
 *   **bold**   *italic*   __underline__   (combinable: __**bold underline**__, ***bold italic***)
 *   [Land]                                  a button in the ground station's GUI (boxed)
 *   [Maps > Elevation Database > Download]  a menu path (bold items, › between them)
 *   {Settings}                              text on the screen, e.g. a label or tab (bold, like a menu item);
 *                                           {Maps > Download} is a menu path too
 *   \* \[ \] \{ \} \_ \^ \> \\              the character itself
 *   ^superscript^                           still read and kept (older files); no longer offered
 * Marks that are not closed are left as typed, so "5 * 3" stays "5 * 3".
 */
export interface Run {
  text: string
  bold?: boolean
  italic?: boolean
  underline?: boolean
  sup?: boolean
  /** GUI element: a button, a menu item (or screen text: a lone one), or the › between two menu items. */
  gui?: 'button' | 'menu' | 'menu-sep'
}

type Flags = Pick<Run, 'bold' | 'italic' | 'underline' | 'sup'>
type Stop = '*' | '**' | '__' | '^' | null

/** The separator as shown: a single right-pointing angle quote (also in the PDF fonts). */
export const MENU_SEP = '›'
const ESCAPABLE = '\\*_^[]{}>'

const starRun = (s: string, i: number) => { let k = 0; while (s[i + k] === '*') k++; return k }

const unescape = (t: string) => t.replace(/\\([\\*_^[\]{}>])/g, '$1')

/** The runs of [inner] (brace false) or {inner} (brace true). */
function gui(inner: string, flags: Flags, brace = false): Run[] {
  // Split at unescaped ">" (or "›"), then drop the escapes.
  const parts: string[] = ['']
  for (let i = 0; i < inner.length; i++) {
    if (inner[i] === '\\' && ESCAPABLE.includes(inner[i + 1] ?? '')) parts[parts.length - 1] += inner[++i]
    else if (inner[i] === '>' || inner[i] === MENU_SEP) parts.push('')
    else parts[parts.length - 1] += inner[i]
  }
  const trimmed = parts.map((p) => p.trim())
  if (trimmed.length < 2 || trimmed.some((p) => !p)) {
    return [{ ...flags, text: unescape(inner).trim(), gui: brace ? 'menu' : 'button' }]
  }
  return trimmed.flatMap((p, i): Run[] => [...(i ? [{ ...flags, text: ` ${MENU_SEP} `, gui: 'menu-sep' as const }] : []), { ...flags, text: p, gui: 'menu' }])
}

/** Closing ] (or }) of a GUI element at `i` ("[" or "{"), or -1. No newlines, no nesting. */
function closeBracket(s: string, i: number): number {
  const close = s[i] === '{' ? '}' : ']'
  for (let j = i + 1; j < s.length; j++) {
    if (s[j] === '\\' && ESCAPABLE.includes(s[j + 1] ?? '')) { j++; continue }
    if (s[j] === s[i] || s[j] === '\n') return -1
    if (s[j] === close) return s.slice(i + 1, j).trim() ? j : -1
  }
  return -1
}

interface Parsed { runs: Run[]; end: number; closed: boolean }

function parse(s: string, start: number, stop: Stop, flags: Flags): Parsed {
  const runs: Run[] = []
  const text = (t: string) => {
    const last = runs[runs.length - 1]
    if (last && !last.gui && !last.bold === !flags.bold && !last.italic === !flags.italic && !last.underline === !flags.underline && !last.sup === !flags.sup) last.text += t
    else runs.push({ ...flags, text: t })
  }
  let i = start
  while (i < s.length) {
    const ch = s[i]
    if (ch === '\\' && ESCAPABLE.includes(s[i + 1] ?? '')) { text(s[i + 1]); i += 2; continue }
    // Closing mark of the current span. In italic any star closes it (italic never holds bold);
    // in bold two stars do.
    if (stop && runs.length) {
      const k = ch === '*' ? starRun(s, i) : 0
      if (stop === '*' && k >= 1) return { runs, end: i + 1, closed: true }
      if (stop === '**' && k >= 2) return { runs, end: i + 2, closed: true }
      if ((stop === '__' && s.startsWith('__', i)) || (stop === '^' && ch === '^')) return { runs, end: i + stop.length, closed: true }
    }
    const tries: [Stop, Flags][] = []
    if (ch === '*') {
      const k = starRun(s, i)
      // Bold first, italic inside it: ***x*** is bold around italic, and so is ***x* y**.
      if (k >= 2) tries.push(['**', { bold: true }])
      tries.push(['*', { italic: true }])
    } else if (s.startsWith('__', i)) tries.push(['__', { underline: true }])
    else if (ch === '^') tries.push(['^', { sup: true }])
    else if (ch === '[' || ch === '{') {
      const j = closeBracket(s, i)
      if (j > 0) { runs.push(...gui(s.slice(i + 1, j), flags, ch === '{')); i = j + 1; continue }
    }
    let done = false
    for (const [mark, add] of tries) {
      if (mark === stop) continue
      const inner = parse(s, i + mark!.length, mark, { ...flags, ...add })
      if (inner.closed) { runs.push(...inner.runs); i = inner.end; done = true; break }
    }
    if (done) continue
    text(ch === '_' && s[i + 1] === '_' ? '__' : ch)
    i += ch === '_' && s[i + 1] === '_' ? 2 : 1
  }
  return { runs, end: i, closed: false }
}

/** Formatting runs, without empty or unformatted-flag noise: { text } for plain text. */
export function parseMarkup(input: string): Run[] {
  return parse(input ?? '', 0, null, {}).runs.map((r) => {
    const out: Run = { text: r.text }
    if (r.bold) out.bold = true
    if (r.italic) out.italic = true
    if (r.underline) out.underline = true
    if (r.sup) out.sup = true
    if (r.gui) out.gui = r.gui
    return out
  })
}

/** Text without formatting marks, e.g. for search or accessibility. */
export const plainText = (input: string) => parseMarkup(input).map((r) => r.text).join('')

// ---------- Writing runs back as markup (the WYSIWYG editor) ----------

const escape = (t: string, gui = false) => {
  let out = ''
  for (let i = 0; i < t.length; i++) {
    const c = t[i]
    const special = c === '\\' ? ESCAPABLE.includes(t[i + 1] ?? '') || i === t.length - 1
      : c === '_' ? t[i + 1] === '_' || t[i - 1] === '_' || i === 0 || i === t.length - 1
        : c === '>' ? gui : '*^[]{}'.includes(c)
    out += special ? `\\${c}` : c
  }
  return out
}

/** atomic: a GUI element, which text never joins. */
type Unit = { flags: Flags; md: string; atomic?: boolean }
const same = (a: Flags, b: Flags) => !a.bold === !b.bold && !a.italic === !b.italic && !a.underline === !b.underline && !a.sup === !b.sup

/** Runs as markup. Nesting is always __ outside ** outside * (italic never holds bold), which
 *  parseMarkup reads back to the same runs. */
export function toMarkup(input: Run[]): string {
  // Spaces at the edges of bold or italic go outside the marks (invisible there, and "* *" or
  // "** x**" would read back wrongly).
  const runs: Run[] = input.flatMap((r) => {
    if (r.gui || !(r.bold || r.italic || r.sup)) return [r]
    const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(r.text)!
    const plain = (t: string): Run[] => (t ? [{ text: t, underline: r.underline }] : [])
    return [...plain(m[1]), ...(m[2] ? [{ ...r, text: m[2] }] : []), ...plain(m[3])]
  })
  // Atomic units: plain text, a button, or a whole menu path.
  const units: Unit[] = []
  for (let i = 0; i < runs.length; i++) {
    const r = runs[i]
    const flags: Flags = { bold: r.bold, italic: r.italic, underline: r.underline, sup: r.sup }
    if (r.gui === 'button') { if (r.text.trim()) units.push({ flags, md: `[${escape(r.text.trim(), true)}]`, atomic: true }) }
    else if (r.gui === 'menu' || r.gui === 'menu-sep') {
      const items: string[] = []
      while (i < runs.length && (runs[i].gui === 'menu' || runs[i].gui === 'menu-sep')) {
        if (runs[i].gui === 'menu' && runs[i].text.trim()) items.push(escape(runs[i].text.trim(), true))
        i++
      }
      i--
      // A path as [a > b]; a lone item is screen text, {a}.
      if (items.length) units.push({ flags, md: items.length > 1 ? `[${items.join(' > ')}]` : `{${items[0]}}`, atomic: true })
    } else if (r.text) {
      const last = units[units.length - 1]
      if (last && same(last.flags, flags) && !last.atomic) last.md += escape(r.text)
      else units.push({ flags, md: escape(r.text) })
    }
  }
  const order: (keyof Flags)[] = ['underline', 'bold', 'italic', 'sup']
  const MARK: Record<keyof Flags, string> = { underline: '__', bold: '**', italic: '*', sup: '^' }
  const write = (us: Unit[], level: number): string => {
    if (level === order.length) return us.map((u) => u.md).join('')
    const f = order[level]
    let out = ''
    for (let i = 0; i < us.length;) {
      let j = i
      while (j < us.length && !!us[j].flags[f] === !!us[i].flags[f]) j++
      const inner = write(us.slice(i, j), level + 1)
      out += us[i].flags[f] && inner ? MARK[f] + inner + MARK[f] : inner
      i = j
    }
    return out
  }
  return write(units, 0)
}
