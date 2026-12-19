/** The formatting buttons under the item text and their keyboard shortcuts (Ctrl, or ⌘ on a Mac). */
export type Format = 'bold' | 'italic' | 'underline' | 'button' | 'menu'

export const FORMATS: { format: Format; label: string; key: string; shift?: boolean }[] = [
  { format: 'bold', label: 'Bold', key: 'b' },
  { format: 'italic', label: 'Italic', key: 'i' },
  { format: 'underline', label: 'Underline', key: 'u' },
  { format: 'button', label: 'GUI button', key: 'k' },
  { format: 'menu', label: 'Menu path', key: 'k', shift: true },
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
