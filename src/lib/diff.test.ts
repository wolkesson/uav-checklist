import { describe, expect, it } from 'vitest'
import { diffRevisions } from './diff'
import { newChecklist, type ChecklistItem, type Revision } from './model'

const item = (id: string, extra: Partial<ChecklistItem> = {}): ChecklistItem => ({ id, kind: 'check', text: id, ...extra })
/** Sections from "A: a b" lines. */
const rev = (...sections: string[]): Revision => ({
  ...newChecklist('T'),
  sections: sections.map((s) => { const [t, items] = s.split(':'); return { id: t, title: t, items: items.trim().split(' ').filter(Boolean).map((i) => item(i)) } }),
})
const kinds = (a: Revision, b: Revision) => diffRevisions(a, b).map((c) => `${c.kind} ${c.where}/${c.text}`)

describe('diffRevisions', () => {
  it('finds nothing in a copy', () => {
    const a = rev('A: a b', 'B: c')
    expect(diffRevisions(a, structuredClone(a))).toEqual([])
  })
  it('new and removed rows do not make the others moved', () => {
    expect(kinds(rev('A: a b c'), rev('A: x a c'))).toEqual(['added A/x', 'removed A/b'])
  })
  it('only the row that moved is moved', () => {
    expect(kinds(rev('A: a b c d'), rev('A: d a b c'))).toEqual(['moved A/d'])
    expect(kinds(rev('A: a b', 'B: c'), rev('A: b', 'B: c a'))).toEqual(['moved B/a'])
    expect(kinds(rev('A: a', 'B: b', 'C: c'), rev('C: c', 'A: a', 'B: b'))).toEqual(['moved Section/C'])
  })
  it('shows how a changed row was', () => {
    const a = rev('A: a')
    const b = structuredClone(a)
    a.sections[0].items[0].expected = '> 80 %'
    Object.assign(b.sections[0].items[0], { expected: '> 90 %', type: 'critical' })
    expect(diffRevisions(a, b)).toEqual([
      { kind: 'changed', part: 'item', id: 'a', where: 'A', text: 'a … > 90 %', before: 'a … > 80 %', notes: [{ label: 'Expected value was', was: '> 80 %' }] },
      { kind: 'changed', part: 'item', id: 'a', where: 'A', text: 'a … > 90 %', notes: [{ label: 'Type was', was: 'Check' }] },
    ])
  })
  it('says what changed in words', () => {
    const a = rev('A: a b c d', 'B: e', 'C:')
    a.sections[0].items[0].indent = 1
    const b = structuredClone(a)
    const [first, second] = b.sections
    delete first.items[0].indent
    Object.assign(first.items[1], { text: 'new', expected: 'ON' })
    first.items.splice(2, 1)
    second.items.push(first.items.pop()!, item('x'))
    b.sections.pop()
    const said = diffRevisions(a, b).map((c) => c.notes.map((n) => (n.was === undefined ? n.label : `${n.label}: ${n.was}`)))
    expect(said).toEqual([['Indentation changed'], ['Text was: b', 'Expected value was: '], ['Item moved from: A'], ['New item'], ['Item removed'], ['Section removed']])
  })
  it('compares details and sections', () => {
    const a = rev('A: a')
    const b: Revision = { ...rev('A: a', 'B: b'), aircraft: 'Quad', safetyClass: 'K2' }
    b.sections[0].style = 'green'
    expect(kinds(a, b)).toEqual(['changed Aircraft/Quad', 'changed Class/K2', 'changed Box style of A/Procedure', 'added Section/B', 'added B/b'])
    expect(kinds(b, a)).toContain('removed Section/B')
  })
})
