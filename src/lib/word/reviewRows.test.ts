import { describe, expect, it } from 'vitest'
import { reviewRows } from './reviewRows'

const section = (id: string, items: string) => ({ id, title: id, items: [...items].map((i) => ({ id: i, kind: 'check' as const, text: i })) })
/** "ab(2)c": rows with uncertain ones in capitals, hidden rows as a number. */
const shown = (items: string, flagged: string) =>
  reviewRows([section('s', items)], Object.fromEntries([...flagged].map((i) => [i, 'why'])))
    .map(({ rows }) => rows.map((r) => ('hidden' in r ? `(${r.hidden})` : r.uncertain ? r.item.id.toUpperCase() : r.item.id)).join(''))[0]

describe('reviewRows', () => {
  it('shows an uncertain row with the row before and after', () => {
    expect(shown('abcdefg', 'd')).toBe('(2)cDe(2)')
  })
  it('has no neighbour outside the section', () => {
    expect(shown('abcd', 'a')).toBe('Ab(2)')
    expect(shown('abcd', 'd')).toBe('(2)cD')
    expect(shown('a', 'a')).toBe('A')
  })
  it('shows a shared neighbour once', () => {
    expect(shown('abcdefgh', 'bd')).toBe('aBcDe(3)')
    expect(shown('abcdefgh', 'be')).toBe('aBcdEf(2)')
  })
  it('leaves out sections without uncertain rows', () => {
    expect(reviewRows([section('s', 'ab'), section('t', 'cd')], { c: 'why' }).map((x) => x.section.id)).toEqual(['t'])
    expect(reviewRows([section('s', 'ab')], {})).toEqual([])
  })
})
