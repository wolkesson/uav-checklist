/**
 * Minimal inline formatting for checklist text, shared by screen, print, PDF and Word output:
 *   **bold**   *italic*   ***bold italic***   __underline__   ^superscript^
 *   [Land]                                  a button in the ground station's GUI (boxed)
 *   [Maps > Elevation Database > Download]  a menu path (bold items, › between them)
 * Brackets with nothing in them, or around another bracket, are left as typed.
 */
export interface Run {
  text: string
  bold?: boolean
  italic?: boolean
  underline?: boolean
  sup?: boolean
  /** GUI element: a button, a menu item, or the › between two menu items. */
  gui?: 'button' | 'menu' | 'menu-sep'
}

const TOKEN = /\*\*\*(.+?)\*\*\*|\*\*(.+?)\*\*|\*(.+?)\*|__(.+?)__|\^(.+?)\^|\[([^[\]\n]*[^[\]\s][^[\]\n]*)\]/g
/** The separator as shown: a single right-pointing angle quote (also in the PDF fonts). */
export const MENU_SEP = '›'

function gui(inner: string): Run[] {
  const parts = inner.split('>').map((p) => p.trim())
  if (parts.length < 2 || parts.some((p) => !p)) return [{ text: inner.trim(), gui: 'button' }]
  return parts.flatMap((p, i): Run[] => [...(i ? [{ text: ` ${MENU_SEP} `, gui: 'menu-sep' as const }] : []), { text: p, gui: 'menu' }])
}

export function parseMarkup(input: string): Run[] {
  const runs: Run[] = []
  let last = 0
  for (const m of input.matchAll(TOKEN)) {
    if (m.index > last) runs.push({ text: input.slice(last, m.index) })
    if (m[1] !== undefined) runs.push({ text: m[1], bold: true, italic: true })
    else if (m[2] !== undefined) runs.push({ text: m[2], bold: true })
    else if (m[3] !== undefined) runs.push({ text: m[3], italic: true })
    else if (m[4] !== undefined) runs.push({ text: m[4], underline: true })
    else if (m[5] !== undefined) runs.push({ text: m[5], sup: true })
    else runs.push(...gui(m[6]))
    last = m.index + m[0].length
  }
  if (last < input.length) runs.push({ text: input.slice(last) })
  return runs
}

/** Text without formatting marks, e.g. for search or accessibility. */
export const plainText = (input: string) => parseMarkup(input).map((r) => r.text).join('')
