/**
 * Formatting buttons and keyboard shortcuts for a text field (markup.ts syntax). Pure, so the
 * editor only passes the field's value and selection and puts the result back.
 */
export type Format = 'bold' | 'italic' | 'underline' | 'sup' | 'button' | 'menu'

export const FORMATS: { format: Format; label: string; key?: string; shift?: boolean }[] = [
  { format: 'bold', label: 'Bold', key: 'b' },
  { format: 'italic', label: 'Italic', key: 'i' },
  { format: 'underline', label: 'Underline', key: 'u' },
  { format: 'sup', label: 'Superscript', key: '.' },
  { format: 'button', label: 'GUI button', key: 'k' },
  { format: 'menu', label: 'Menu path', key: 'k', shift: true },
]

const MARKS: Record<Exclude<Format, 'menu'>, [string, string]> = {
  bold: ['**', '**'], italic: ['*', '*'], underline: ['__', '__'], sup: ['^', '^'], button: ['[', ']'],
}

export interface Edit { value: string; start: number; end: number }

/** "Ctrl+B" or "⌘B", for tooltips. */
export function shortcutLabel(f: (typeof FORMATS)[number], mac: boolean): string {
  if (!f.key) return ''
  const k = f.key.toUpperCase()
  return mac ? `${f.shift ? '⇧' : ''}⌘${k}` : `Ctrl+${f.shift ? 'Shift+' : ''}${k}`
}

/** The format for a key press (Ctrl, or ⌘ on a Mac), or undefined. */
export function formatForKey(e: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey'>): Format | undefined {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return undefined
  const key = e.key.toLowerCase()
  return FORMATS.find((f) => f.key === key && !!f.shift === e.shiftKey)?.format
}

/**
 * Wraps the selection in the format's marks, or removes them when the selection is already
 * wrapped (inside or just outside the selection). With nothing selected, the marks go in at the
 * cursor and the cursor goes between them. Bold and italic are told apart: ** is not two *.
 * A menu path wraps the selection as the first item and puts the cursor where the next one goes.
 */
export function applyFormat(value: string, start: number, end: number, format: Format): Edit {
  const sel = value.slice(start, end)
  if (format === 'menu') {
    if (sel.startsWith('[') && sel.endsWith(']') && sel.includes('>')) {
      const inner = sel.slice(1, -1)
      return { value: value.slice(0, start) + inner + value.slice(end), start, end: start + inner.length }
    }
    const text = `[${sel} > ]`
    const cursor = start + text.length - 1
    return { value: value.slice(0, start) + text + value.slice(end), start: sel ? cursor : start + 1, end: sel ? cursor : start + 1 }
  }
  const [open, close] = MARKS[format]
  const single = format === 'italic'
  const wrapped = (s: string) => s.length >= open.length + close.length && s.startsWith(open) && s.endsWith(close)
    && !(single && (s.startsWith('**') || s.endsWith('**')) && !s.startsWith('***'))
  // Marks inside the selection: "**word**" selected.
  if (wrapped(sel)) {
    const inner = sel.slice(open.length, sel.length - close.length)
    return { value: value.slice(0, start) + inner + value.slice(end), start, end: start + inner.length }
  }
  // Marks just outside the selection: "word" selected in "**word**".
  const before = value.slice(Math.max(0, start - open.length), start)
  const after = value.slice(end, end + close.length)
  const outsideIsBold = single && value.slice(start - 2, start) === '**' && value.slice(end, end + 2) === '**'
  if (before === open && after === close && !outsideIsBold) {
    return { value: value.slice(0, start - open.length) + sel + value.slice(end + close.length), start: start - open.length, end: end - open.length }
  }
  return { value: value.slice(0, start) + open + sel + close + value.slice(end), start: start + open.length, end: end + open.length }
}
