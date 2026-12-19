import { describe, expect, it } from 'vitest'
import { parseMarkup, plainText } from './markup'

describe('parseMarkup', () => {
  it('returns plain text as one run', () => {
    expect(parseMarkup('Airspace')).toEqual([{ text: 'Airspace' }])
  })
  it('parses italic, bold and superscript', () => {
    expect(parseMarkup('*M3C:* Select **now** 1^st^')).toEqual([
      { text: 'M3C:', italic: true },
      { text: ' Select ' },
      { text: 'now', bold: true },
      { text: ' 1' },
      { text: 'st', sup: true },
    ])
  })
  it('parses bold italic and underline', () => {
    expect(parseMarkup('***Stop*** and __read__')).toEqual([
      { text: 'Stop', bold: true, italic: true }, { text: ' and ' }, { text: 'read', underline: true },
    ])
    expect(plainText('file_name_here')).toBe('file_name_here')
  })
  it('parses a GUI button and a menu path', () => {
    expect(parseMarkup('Press [Land] to land')).toEqual([
      { text: 'Press ' }, { text: 'Land', gui: 'button' }, { text: ' to land' },
    ])
    expect(parseMarkup('Go to [Maps > Elevation Database > Download] and press [Delete].')).toEqual([
      { text: 'Go to ' },
      { text: 'Maps', gui: 'menu' }, { text: ' › ', gui: 'menu-sep' },
      { text: 'Elevation Database', gui: 'menu' }, { text: ' › ', gui: 'menu-sep' },
      { text: 'Download', gui: 'menu' },
      { text: ' and press ' }, { text: 'Delete', gui: 'button' }, { text: '.' },
    ])
    expect(plainText('[Maps>Download]')).toBe('Maps › Download')
  })
  it('keeps a button with a > at either end, and leaves empty brackets alone', () => {
    expect(parseMarkup('[> Next]')).toEqual([{ text: '> Next', gui: 'button' }])
    expect(plainText('Tick [ ] and [] here')).toBe('Tick [ ] and [] here')
    expect(plainText('[[x]]')).toBe('[x]')
  })
  it('leaves unmatched marks alone', () => {
    expect(plainText('5 * 3 ^ 2')).toBe('5 * 3 ^ 2')
  })
})
