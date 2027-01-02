import { describe, expect, it } from 'vitest'
import { formatForKey, shortcutLabel, FORMATS, pathAround, SYMBOLS } from './format'
import { parseMarkup, toMarkup } from './markup'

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

describe('pathAround', () => {
  const around = (t: string, at: string) => {
    const r = pathAround(t, t.indexOf(at))
    return r && t.slice(r[0], r[1])
  }
  it('takes the whole path with the caret anywhere in it', () => {
    expect(around('Safety > Obs. avoidance', 'Safety')).toBe('Safety > Obs. avoidance')
    expect(around('Safety > Obs. avoidance', 'avoid')).toBe('Safety > Obs. avoidance')
    expect(around('Safety › RTH', 'RTH')).toBe('Safety › RTH')
  })
  it('stops at punctuation, leading lower-case words and words that end a path', () => {
    expect(around('Firmware as approved (Settings > About)', 'About')).toBe('Settings > About')
    expect(around('Go to Maps > Elevation Database > Download and press Delete', 'Elevation')).toBe('Maps > Elevation Database > Download')
    expect(around('go to Maps > Download', 'Down')).toBe('Maps > Download')
  })
  it('is null without a path, with an empty item, or outside the path', () => {
    expect(around('Arm the motors', 'motors')).toBeNull()
    expect(around('Safety >', 'Safety')).toBeNull()
    expect(around('Go to Maps > Download', 'Go')).toBeNull()
  })
})

describe('symbols', () => {
  it('offers the hourglass, squared, degree and four arrows, each with a name', () => {
    expect(SYMBOLS.map((s) => s.char)).toEqual(['\u231B\uFE0E', '²', '°', '↑', '↓', '←', '→'])
    for (const s of SYMBOLS) expect(s.label).toMatch(/\w/)
  })
  it('are plain text in markup: stored as typed, in text and inside a button', () => {
    for (const { char } of SYMBOLS) {
      const md = `Wait ${char} 5 s, then [Land ${char}]`
      expect(toMarkup(parseMarkup(md))).toBe(md)
      expect(parseMarkup(md).map((r) => r.text).join('')).toContain(char)
    }
  })
})
