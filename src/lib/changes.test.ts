import { describe, expect, it } from 'vitest'
import { unzipSync, strFromU8 } from 'fflate'
import { marksFor, previousRevision, removedFrom, SeenRevisions, withMarks } from './changes'
import { newChecklist, type Checklist } from './model'
import { buildDocx } from './print/docx'
import { buildPdf } from './print/pdf'
import { printable, release, startNewDraft } from './revision'

/** v1 and v2 released, v3 a draft. v2: b's value changed, c removed, d new, a row moved, a new footer. */
function list(): Checklist {
  const c = newChecklist('L')
  const item = (id: string, expected = '') => ({ id, kind: 'check' as const, text: id, expected })
  c.sections = [{ id: 's', title: 'S', items: [item('a'), item('b', '> 80 %'), item('c'), item('m')] }, { id: 't', title: 'T', items: [item('e')] }]
  release(c)
  startNewDraft(c)
  const [s, t] = c.draft!.sections
  s.items = [item('d'), item('a'), item('b', '> 90 %')]
  t.items.push(item('m'))
  t.style = 'emergency'
  c.draft!.effectivity = 'New'
  release(c)
  startNewDraft(c)
  return c
}

describe('marking changes', () => {
  it('compares with the released revision before', () => {
    const c = list()
    expect(previousRevision(c, c.draft!)).toBe(c)
    expect(previousRevision(c, c)?.revision).toBe(1)
    expect(previousRevision(c, c.history![0])).toBeUndefined()
    expect(marksFor(c, c.history![0])).toBeUndefined()
    expect(previousRevision(newChecklist(), newChecklist())).toBeUndefined()
    expect(marksFor(c, c.draft!)!.changes).toEqual([])
  })
  it('marks new, changed and moved rows, not those pushed down; the rest is listed', () => {
    const c = list()
    const m = marksFor(c, c)!
    expect([...m.items].map(([id, x]) => [id, x.map((ch) => ch.kind)])).toEqual([['d', ['added']], ['b', ['changed']], ['m', ['moved']]])
    expect(m.items.get('b')![0].was).toBe('> 80 %')
    expect([...m.sections.keys()]).toEqual(['t'])
    expect(m.rest.map((ch) => [ch.kind, ch.where])).toEqual([['changed', 'Additional footer'], ['removed', 'S']])
  })
  it('gives what is gone by the place it had; what moved is not gone', () => {
    const item = (id: string) => ({ id, kind: 'check' as const, text: id })
    const c = newChecklist('L')
    c.sections = [
      { id: 'p', title: 'P', items: [item('p1')] },
      { id: 's', title: 'S', items: [item('a'), item('b'), item('c'), item('d')] },
      { id: 't', title: 'T', items: [item('t1'), item('t2')] },
    ]
    release(c)
    startNewDraft(c)
    const [, s] = c.draft!.sections
    s.items = [s.items[1], { ...item('t2') }] // a, c and d removed, t2 moved here
    c.draft!.sections = [s]
    const r = removedFrom(c, c.draft!)
    expect([...r.items].map(([id, m]) => [id, [...m].map(([after, x]) => [after, x.map((i) => i.id)])])).toEqual([['s', [['', ['a']], ['b', ['c', 'd']]]]])
    expect([...r.sections].map(([after, x]) => [after, x.map((y) => [y.section.id, y.items.map((i) => i.id)])])).toEqual([['', [['p', ['p1']]]], ['s', [['t', ['t1']]]]])
  })
  it('prints bars and a last section with the rest, and leaves the checklist alone', async () => {
    const c = list()
    const before = JSON.stringify(c)
    const p = withMarks(printable(c, c), marksFor(c, c)!)
    expect(p.marks).toEqual({ items: ['d', 'b', 'm'], sections: ['t'] })
    expect(p.sections.at(-1)).toMatchObject({ title: 'Changes since v1', style: 'notes' })
    expect(p.sections.at(-1)!.items.map((i) => i.text)).toEqual([
      'A bar on the left marks what is new, changed or moved.', 'Changed: Additional footer', 'Removed from S: c'])
    expect(JSON.stringify(c)).toBe(before)

    const xml = async (x: typeof p) => strFromU8(unzipSync(new Uint8Array(await (await buildDocx(x)).arrayBuffer()))['word/document.xml'])
    const bars = (s: string) => s.match(/<w:tcBorders><w:left[^>]*w:color="000000"/g)?.length ?? 0
    expect(bars(await xml(p))).toBe(4)
    expect(bars(await xml(c))).toBe(0)
    expect((await buildPdf(p)).length).toBeGreaterThan((await buildPdf(c)).length)
  })
})

describe('which new revisions were seen', () => {
  it('remembers one revision per checklist, and forgets deleted ones', () => {
    const data = new Map<string, string>()
    const storage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) } as unknown as Storage
    const a = new SeenRevisions(() => storage)
    expect(a.has('x', 5)).toBe(false)
    a.set('x', 5)
    const b = new SeenRevisions(() => storage)
    expect([b.has('x', 5), b.has('x', 6)]).toEqual([true, false])
    b.set('x')
    expect(new SeenRevisions(() => storage).has('x', 5)).toBe(false)
  })
  it('works for the session when storage is blocked or broken', () => {
    const s = new SeenRevisions(() => { throw new Error('blocked') })
    s.set('x', 5)
    expect(s.has('x', 5)).toBe(true)
    expect(new SeenRevisions(() => ({ getItem: () => '[broken' }) as unknown as Storage).has('x', 5)).toBe(false)
  })
})
