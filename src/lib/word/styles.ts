/** Looks up what Word styles and lists mean: colours, list membership, titles. */
import { child, type XmlNode } from './xml'

/** `<w:pStyle w:val="X"/>` -> "X"; an element without w:val counts as "1" (on). */
export const val = (n: XmlNode | undefined, name: string, attr = 'w:val'): string | undefined => {
  const c = child(n, name)
  return c && (c.attrs[attr] ?? (attr === 'w:val' ? '1' : undefined))
}
export const isOn = (v: string | undefined) => v !== undefined && v !== '0' && v !== 'false' && v !== 'none'

/** Hex colour in capitals; undefined for "auto", none and theme-only colours. */
export const colour = (v: string | undefined) => (v && /^[0-9a-f]{6}$/i.test(v) ? v.toUpperCase() : undefined)

const SIDES = ['w:top', 'w:left', 'w:start', 'w:bottom', 'w:right', 'w:end']

export class Styles {
  private byId = new Map<string, XmlNode>()
  /** numId -> level -> number format ("bullet", "decimal", …) */
  private lists = new Map<string, Map<string, string>>()

  constructor(styles: XmlNode | undefined, numbering: XmlNode | undefined) {
    for (const s of styles?.children ?? []) if (s.name === 'w:style') this.byId.set(s.attrs['w:styleId'], s)
    const abstract = new Map<string, Map<string, string>>()
    for (const n of numbering?.children ?? []) {
      if (n.name === 'w:abstractNum') {
        abstract.set(n.attrs['w:abstractNumId'], new Map(n.children.filter((l) => l.name === 'w:lvl')
          .map((l) => [l.attrs['w:ilvl'], val(l, 'w:numFmt') ?? 'decimal'])))
      } else if (n.name === 'w:num') {
        this.lists.set(n.attrs['w:numId'], abstract.get(val(n, 'w:abstractNumId') ?? '') ?? new Map())
      }
    }
  }

  /** First value found in the style or the styles it is based on. */
  private resolve<T>(id: string | undefined, get: (s: XmlNode) => T | undefined): T | undefined {
    for (let depth = 0; id && depth < 20; depth++) {
      const s = this.byId.get(id)
      if (!s) return undefined
      const v = get(s)
      if (v !== undefined) return v
      id = val(s, 'w:basedOn')
    }
    return undefined
  }

  /** Text colour of a character or paragraph style. */
  textColour = (id: string | undefined) => this.resolve(id, (s) => colour(val(child(s, 'w:rPr'), 'w:color')))

  isTitle(id: string | undefined): boolean {
    if (!id) return false
    const name = val(this.byId.get(id), 'w:name') ?? id
    return /^(checklist[ _-]?title|title|heading|rubrik)\b/i.test(name) || /^checklist[ _-]?title$/i.test(id)
  }

  /** The list a paragraph belongs to (own setting first, then its style), or undefined. */
  list(pPr: XmlNode | undefined): { level: number; ordered: boolean } | undefined {
    const styleId = val(pPr, 'w:pStyle')
    const own = child(pPr, 'w:numPr')
    const inherited = this.resolve(styleId, (s) => child(child(s, 'w:pPr'), 'w:numPr'))
    const id = val(own, 'w:numId') ?? val(inherited, 'w:numId')
    if (!id || id === '0') return undefined
    const level = val(own, 'w:ilvl') ?? val(inherited, 'w:ilvl') ?? '0'
    return { level: Number(level), ordered: (this.lists.get(id)?.get(level) ?? 'bullet') !== 'bullet' }
  }

  /** Whether the paragraph style itself makes list rows (even where a paragraph switches the bullet off). */
  isListStyle = (id: string | undefined) => this.resolve(id, (s) => child(child(s, 'w:pPr'), 'w:numPr')) !== undefined

  /** Border of a table: a colour, 'none' (explicitly no border) or undefined (black, automatic or unknown). */
  tableBorder(tblPr: XmlNode | undefined): string | undefined {
    const read = (pr: XmlNode | undefined) => {
      const sides = child(pr, 'w:tblBorders')?.children.filter((b) => SIDES.includes(b.name)) ?? []
      if (!sides.length) return undefined
      const drawn = sides.filter((b) => !['none', 'nil'].includes(b.attrs['w:val']))
      return drawn.length ? (drawn.map((b) => colour(b.attrs['w:color'])).find(Boolean) ?? 'auto') : 'none'
    }
    const v = read(tblPr) ?? this.resolve(val(tblPr, 'w:tblStyle'), (s) => read(child(s, 'w:tblPr')))
    return v === 'auto' ? undefined : v
  }

  /** Background of the first row in a table style. */
  titleFill = (tblPr: XmlNode | undefined) => this.resolve(val(tblPr, 'w:tblStyle'), (s) => {
    const first = s.children.find((c) => c.name === 'w:tblStylePr' && c.attrs['w:type'] === 'firstRow')
    return colour(val(child(first, 'w:tcPr'), 'w:shd', 'w:fill'))
  })
}
