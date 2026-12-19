import { describe, expect, it } from 'vitest'
import { parseMarkup, plainText, toMarkup, type Run } from './markup'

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
  it('parses bold italic, underline and combinations', () => {
    expect(parseMarkup('***Stop*** and __read__')).toEqual([
      { text: 'Stop', bold: true, italic: true }, { text: ' and ' }, { text: 'read', underline: true },
    ])
    expect(parseMarkup('__**Both**__ **a *b* c**')).toEqual([
      { text: 'Both', bold: true, underline: true }, { text: ' ' },
      { text: 'a ', bold: true }, { text: 'b', bold: true, italic: true }, { text: ' c', bold: true },
    ])
    expect(parseMarkup('*a ****b**** c*')).toEqual([
      { text: 'a ', italic: true }, { text: 'b', bold: true, italic: true }, { text: ' c', italic: true },
    ])
  })
  it('leaves unmatched marks alone', () => {
    expect(plainText('5 * 3 ^ 2')).toBe('5 * 3 ^ 2')
    expect(plainText('file_name and a__b')).toBe('file_name and a__b')
  })
  it('reads escapes', () => {
    expect(parseMarkup('\\*not italic\\* \\[x\\] C:\\path')).toEqual([{ text: '*not italic* [x] C:\\path' }])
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
  it('keeps a button with a > at either end or escaped, and leaves empty brackets alone', () => {
    expect(parseMarkup('[> Next]')).toEqual([{ text: '> Next', gui: 'button' }])
    expect(parseMarkup('[A \\> B]')).toEqual([{ text: 'A > B', gui: 'button' }])
  })
  it('parses screen text in braces, and a menu path in braces', () => {
    expect(parseMarkup('Open {Settings} tab')).toEqual([{ text: 'Open ' }, { text: 'Settings', gui: 'menu' }, { text: ' tab' }])
    expect(parseMarkup('{Maps > Download}')).toEqual([
      { text: 'Maps', gui: 'menu' }, { text: ' › ', gui: 'menu-sep' }, { text: 'Download', gui: 'menu' },
    ])
    expect(parseMarkup('{A \\> B}')).toEqual([{ text: 'A > B', gui: 'menu' }])
    expect(parseMarkup('a {} b { c')).toEqual([{ text: 'a {} b { c' }])
    expect(parseMarkup('\\{x\\}')).toEqual([{ text: '{x}' }])
    expect(plainText('Tick [ ] and [] here')).toBe('Tick [ ] and [] here')
  })
})

// What a reader sees: per character its formatting; bold and italic on a space are invisible.
const norm = (rs: Run[]) => rs.map((r) => (r.gui ? `[${r.text.trim()}|${r.gui === 'menu-sep' ? '' : `${!!r.bold}${!!r.italic}${!!r.underline}`}]`
  : r.text.split('').map((ch) => (ch === ' ' ? ` ${!!r.underline}` : `${ch}${!!r.bold}${!!r.italic}${!!r.underline}${!!r.sup}`)).join(''))).join('')

describe('toMarkup', () => {
  const round = (md: string) => toMarkup(parseMarkup(md))
  it('writes back what it reads', () => {
    for (const md of ['Airspace', '*M3C:* Select **now** 1^st^', '***Stop*** and __read__', '__**Both**__ **a *b* c**',
      'Press [Land] to land', 'Go to [Maps > Elevation Database > Download] and press [Delete].', '[> Next]']) {
      expect(norm(parseMarkup(round(md)))).toBe(norm(parseMarkup(md)))
    }
  })
  it('escapes characters that would otherwise be marks', () => {
    const runs: Run[] = [{ text: '5 * 3, [x], a__b, ^2' }]
    expect(toMarkup(runs)).toBe('5 \\* 3, \\[x\\], a\\_\\_b, \\^2')
    expect(parseMarkup(toMarkup(runs))).toEqual(runs)
    expect(toMarkup([{ text: 'A > B', gui: 'button' }])).toBe('[A \\> B]')
    expect(toMarkup([{ text: 'Open ' }, { text: 'Settings', gui: 'menu' }])).toBe('Open {Settings}')
    expect(toMarkup([{ text: 'A > B', gui: 'menu' }])).toBe('{A \\> B}')
    expect(toMarkup([{ text: 'f(x) = {1}' }])).toBe('f(x) = \\{1\\}')
  })
  it('nests underline outside bold outside italic, whatever the runs', () => {
    const runs: Run[] = [{ text: 'a ', italic: true }, { text: 'b', bold: true, italic: true, underline: true }, { text: ' c', italic: true }]
    expect(norm(parseMarkup(toMarkup(runs)))).toBe(norm(runs))
    const runs2: Run[] = [{ text: 'x', bold: true }, { text: 'y', italic: true }, { text: 'z', bold: true }]
    expect(parseMarkup(toMarkup(runs2))).toEqual(runs2)
  })
  it('round-trips random combinations', () => {
    const words = ['a', 'b c', ' ', 'd*e', '[f]', 'g_h', 'i{j}']
    let seed = 1
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
    for (let n = 0; n < 1000; n++) {
      const runs: Run[] = []
      for (let k = 0; k < 1 + Math.floor(rnd() * 5); k++) {
        const r: Run = { text: words[Math.floor(rnd() * words.length)] }
        if (rnd() < 0.4) r.bold = true
        if (rnd() < 0.4) r.italic = true
        if (rnd() < 0.3) r.underline = true
        if (rnd() < 0.15) r.gui = 'button'
        // A lone menu item is screen text (two in a row would join into a path).
        else if (rnd() < 0.1 && runs[runs.length - 1]?.gui !== 'menu') r.gui = 'menu'
        runs.push(r)
      }
      const back = parseMarkup(toMarkup(runs))
      expect(norm(back), toMarkup(runs)).toBe(norm(runs.filter((r) => !r.gui || r.text.trim())))
    }
  })
})
