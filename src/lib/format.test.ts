import { describe, expect, it } from 'vitest'
import { applyFormat, formatForKey, shortcutLabel, FORMATS } from './format'

const at = (s: string) => {
  // "|" marks the cursor, or "[[" "]]" ... use { } for a selection: "Press {Land} now".
  const start = s.indexOf('{'), end = s.indexOf('}') - 1
  return { value: s.replace('{', '').replace('}', ''), start, end }
}
const show = (e: { value: string; start: number; end: number }) =>
  e.value.slice(0, e.start) + '{' + e.value.slice(e.start, e.end) + '}' + e.value.slice(e.end)
const run = (s: string, f: Parameters<typeof applyFormat>[3]) => { const a = at(s); return show(applyFormat(a.value, a.start, a.end, f)) }

describe('applyFormat', () => {
  it('wraps the selection and keeps it selected', () => {
    expect(run('Press {now}', 'bold')).toBe('Press **{now}**')
    expect(run('Press {now}', 'italic')).toBe('Press *{now}*')
    expect(run('Press {now}', 'underline')).toBe('Press __{now}__')
    expect(run('1{st}', 'sup')).toBe('1^{st}^')
    expect(run('Press {Land}', 'button')).toBe('Press [{Land}]')
  })
  it('puts the marks in at the cursor with the cursor between them', () => {
    expect(run('Press {}', 'bold')).toBe('Press **{}**')
    expect(run('Press {}', 'button')).toBe('Press [{}]')
  })
  it('removes marks that are just outside or inside the selection', () => {
    expect(run('Press **{now}**', 'bold')).toBe('Press {now}')
    expect(run('Press {**now**}', 'bold')).toBe('Press {now}')
    expect(run('Press [{Land}]', 'button')).toBe('Press {Land}')
  })
  it('tells bold and italic apart', () => {
    expect(run('Press **{now}**', 'italic')).toBe('Press ***{now}***')
    expect(run('Press *{now}*', 'italic')).toBe('Press {now}')
    expect(run('Press {**now**}', 'italic')).toBe('Press *{**now**}*')
  })
  it('starts a menu path from the selection, and unwraps a whole one', () => {
    expect(run('Go to {Maps}', 'menu')).toBe('Go to [Maps > {}]')
    expect(run('Go to {}', 'menu')).toBe('Go to [{} > ]')
    expect(run('Go to {[Maps > Download]}', 'menu')).toBe('Go to {Maps > Download}')
  })
})

describe('shortcuts', () => {
  it('maps Ctrl or ⌘ keys to formats', () => {
    const k = (key: string, o: object = {}) => formatForKey({ key, ctrlKey: true, metaKey: false, shiftKey: false, altKey: false, ...o })
    expect(k('b')).toBe('bold')
    expect(k('I', { shiftKey: false })).toBe('italic')
    expect(k('u')).toBe('underline')
    expect(k('k')).toBe('button')
    expect(k('K', { shiftKey: true })).toBe('menu')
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
