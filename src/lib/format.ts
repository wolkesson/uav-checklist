/** The formatting buttons under the item text and their keyboard shortcuts (Ctrl, or ⌘ on a Mac). */
export type Format = 'bold' | 'italic' | 'underline' | 'button' | 'menu'

export const FORMATS: { format: Format; label: string; key: string; shift?: boolean }[] = [
  { format: 'bold', label: 'Bold', key: 'b' },
  { format: 'italic', label: 'Italic', key: 'i' },
  { format: 'underline', label: 'Underline', key: 'u' },
  { format: 'button', label: 'GUI button', key: 'k' },
  { format: 'menu', label: 'Screen text or menu path', key: 'k', shift: true },
]

/** "Ctrl+B" or "⌘B", for tooltips. */
export function shortcutLabel(f: (typeof FORMATS)[number], mac: boolean): string {
  const k = f.key.toUpperCase()
  return mac ? `${f.shift ? '⇧' : ''}⌘${k}` : `Ctrl+${f.shift ? 'Shift+' : ''}${k}`
}

/** The format for a key press, or undefined. */
export function formatForKey(e: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey'>): Format | undefined {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return undefined
  const key = e.key.toLowerCase()
  return FORMATS.find((f) => f.key === key && !!f.shift === e.shiftKey)?.format
}

/** Words that end a menu path typed as text ("Maps > Download and press …"). */
const PATH_END = new Set(['and', 'then', 'to', 'or', 'press', 'tap', 'click', 'select', 'och', 'sedan', 'tryck', 'välj'])

/**
 * The menu path typed as text round the caret, e.g. "Safety > Obs. avoidance", as [start, end]
 * offsets in `t`, or null. It runs between punctuation (not ".", as in "Obs."), so the caret can
 * be anywhere in it: no need to select it on a phone. Leading words before a capitalised run
 * ("go to Maps > …") and trailing words from "and", "then", … on ("… > Download and press") are left out.
 */
export function pathAround(t: string, i: number): [number, number] | null {
  const stop = /[,;:()[\]"“”!?\n]/
  let s0 = i, s1 = i
  while (s0 > 0 && !stop.test(t[s0 - 1])) s0--
  while (s1 < t.length && !stop.test(t[s1])) s1++
  const seg = t.slice(s0, s1)
  if (!/[>›]/.test(seg)) return null
  const lead = seg.length - seg.trimStart().length
  let a = s0 + lead
  let b = s0 + seg.trimEnd().length
  const items = t.slice(a, b).split(/\s*[>›]\s*/)
  if (items.length < 2 || items.some((x) => !x.trim())) return null
  // First item: from its trailing run of capitalised words, if it has words before that run.
  const first = items[0]
  const words = [...first.matchAll(/\S+/g)]
  let k = words.length
  while (k > 0 && /^[\p{Lu}\p{N}]/u.test(words[k - 1][0])) k--
  if (k > 0 && k < words.length) a += words[k].index!
  // Last item: up to the first word that ends a path.
  const lastStart = b - items[items.length - 1].length
  const last = [...items[items.length - 1].matchAll(/\S+/g)]
  const cut = last.findIndex((w, n) => n > 0 && PATH_END.has(w[0].toLowerCase()))
  if (cut > 0) b = lastStart + last[cut - 1].index! + last[cut - 1][0].length
  return i >= a && i <= b ? [a, b] : null
}

/** Symbols offered by the Symbol menu when editing an item; inserted at the cursor as plain text.
 *  The hourglass has the text-style selector (U+FE0E), so phones draw it like the text, not as a
 *  coloured emoji. ² and all four arrows are in the bundled fonts (src/fonts-arrows.css); ⌛ comes
 *  from the system font. */
export const SYMBOLS: readonly { char: string; label: string }[] = [
  { char: '\u231B\uFE0E', label: 'Hourglass (wait)' },
  { char: '\u00B2', label: 'Squared' },
  { char: '\u00B0', label: 'Degree' },
  { char: '\u2191', label: 'Arrow up' },
  { char: '\u2193', label: 'Arrow down' },
  { char: '\u2190', label: 'Arrow left' },
  { char: '\u2192', label: 'Arrow right' },
]
