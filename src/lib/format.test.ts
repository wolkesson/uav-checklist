import { describe, expect, it } from 'vitest'
import { formatForKey, shortcutLabel, FORMATS } from './format'

describe('formatting shortcuts', () => {
  it('maps Ctrl or ⌘ keys to formats', () => {
    const k = (key: string, o: object = {}) => formatForKey({ key, ctrlKey: true, metaKey: false, shiftKey: false, altKey: false, ...o })
    expect(k('b')).toBe('bold')
    expect(k('I')).toBe('italic')
    expect(k('u')).toBe('underline')
    expect(k('k')).toBe('button')
    expect(k('K', { shiftKey: true })).toBe('menu')
    expect(k('.')).toBeUndefined() // superscript is no longer offered
    expect(k('b', { ctrlKey: false })).toBeUndefined()
    expect(k('b', { altKey: true })).toBeUndefined()
    expect(formatForKey({ key: 'b', ctrlKey: false, metaKey: true, shiftKey: false, altKey: false })).toBe('bold')
  })
  it('labels shortcuts for each platform', () => {
    const menu = FORMATS.find((f) => f.format === 'menu')!
    expect(shortcutLabel(menu, false)).toBe('Ctrl+Shift+K')
    expect(shortcutLabel(menu, true)).toBe('⇧⌘K')
  })
})
