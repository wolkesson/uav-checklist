import { describe, expect, it } from 'vitest'
import { sameContent, contentOf, deleteDraft, deleteEarlier, draftEdited, draftOf, findRevision, isDraft, mergeRevisions, printable, release, revisionMark, revisionText, setRevision, startNewDraft, useOtherDraft } from './revision'
import { newChecklist, type Checklist } from './model'
import { parseFile, toFile } from './io'

const released = (): Checklist => ({ ...newChecklist('T'), revision: 4, revisionDate: '2026-01-10', status: 'released' })

describe('revision handling', () => {
  it('new checklists start as a draft', () => {
    expect(isDraft(newChecklist())).toBe(true)
  })
  it('a new draft is put beside the released revision, which stays as it is', () => {
    const c = released()
    const before = structuredClone(c)
    startNewDraft(c, c, '2026-11-27')
    expect(c.draft).toMatchObject({ revision: 5, status: 'draft', revisionDate: '2026-11-27' })
    c.draft!.sections[0].title = 'Changed'
    expect({ ...c, draft: undefined }).toEqual({ ...before, draft: undefined })
    expect(c.draft).not.toHaveProperty('id')
    deleteDraft(c)
    expect(c).toEqual(before)
  })
  it("a draft's date follows its edits; a released date does not change", () => {
    const c = released()
    startNewDraft(c, c, '2026-11-01')
    draftEdited(c.draft!, '2026-11-27')
    draftEdited(c, '2026-11-27')
    expect([c.draft!.revisionDate, c.revisionDate]).toEqual(['2026-11-27', '2026-01-10'])
  })
  it('an edit never touches a released revision', () => {
    const c = released()
    const before = structuredClone(c)
    draftEdited(c, '2030-01-01')
    expect(c).toEqual(before)
  })
  it('deletes one earlier revision, and nothing else', () => {
    const c = released()
    startNewDraft(c)
    release(c)
    startNewDraft(c)
    release(c)
    startNewDraft(c)
    const { history, ...rest } = structuredClone(c)
    deleteEarlier(c, 6) // the current one, and the draft's number: not earlier revisions
    deleteEarlier(c, 7)
    expect(c).toEqual({ ...rest, history })
    deleteEarlier(c, 4)
    expect(c).toEqual({ ...rest, history: [history![0]] })
    deleteEarlier(c, 5)
    expect(c).toEqual(rest)
  })
  it('release makes the draft current and keeps the old revision in the history', () => {
    const c = released()
    const v4 = contentOf(structuredClone(c))
    startNewDraft(c)
    c.draft!.title = 'T5'
    release(c, ' Lower limit ', '2026-11-27')
    expect(c).toMatchObject({ title: 'T5', status: 'released', revisionDate: '2026-11-27', revision: 5, changeNote: 'Lower limit', history: [v4] })
    expect(c).not.toHaveProperty('draft')
    startNewDraft(c)
    expect(c.draft).not.toHaveProperty('changeNote')
    release(c)
    expect(c).not.toHaveProperty('changeNote')
    expect(c.history!.map((r) => r.revision)).toEqual([5, 4])
  })
  it('the first release of a new checklist has no history', () => {
    const c = newChecklist('New')
    expect(draftOf(c)).toBe(c)
    release(c, '', '2026-11-27')
    expect([c.status, c.revisionDate, c.history]).toEqual(['released', '2026-11-27', undefined])
  })
  it('goes back to an earlier revision with a new, higher number', () => {
    const c = released()
    startNewDraft(c)
    c.draft!.title = 'T5'
    release(c)
    startNewDraft(c, c.history![0])
    expect(c.draft).toMatchObject({ title: 'T', revision: 6, status: 'draft' })
    expect(c.history![0]).toMatchObject({ title: 'T', revision: 4, status: 'released' })
  })
  it('a date set by hand is pinned: edits and release keep it; a new draft unpins', () => {
    const c = released()
    startNewDraft(c)
    setRevision(c.draft!, 12, '2026-11-20')
    draftEdited(c.draft!, '2026-11-27')
    release(c, '', '2026-11-28')
    expect([c.revision, c.revisionDate]).toEqual([12, '2026-11-20'])
    startNewDraft(c, c, '2026-12-01')
    draftEdited(c.draft!, '2026-12-02')
    expect(c.draft).toMatchObject({ revision: 13, revisionDate: '2026-12-02' })
    expect(c.draft).not.toHaveProperty('revisionDatePinned')
  })
  it('finds a revision, falling back to the current one', () => {
    const c = released()
    startNewDraft(c)
    release(c)
    startNewDraft(c)
    expect([undefined, 'draft' as const, 4, 99].map((r) => findRevision(c, r).revision)).toEqual([5, 6, 4, 5])
  })
  it('marks what is printed: nothing on the current revision, DRAFT or SUPERSEDED on the others', () => {
    const c = released()
    startNewDraft(c)
    release(c)
    startNewDraft(c)
    c.print = { paper: 'A4', columns: 1 }
    expect(revisionMark(printable(c, c))).toBe('')
    expect(revisionMark(printable(c, c.draft!))).toBe('DRAFT')
    expect(revisionMark(printable(c, c.history![0]))).toBe('SUPERSEDED')
    expect(printable(c, c.history![0]).print).toEqual(c.print)
  })
  it('formats the header text', () => {
    expect(revisionText(released())).toBe('2026-01-10, v4')
  })
  it('migrates older files: existing checklists become released', () => {
    const file = { ...toFile({ checklists: [newChecklist('Old')] }), schemaVersion: 3 }
    delete (file.checklists[0] as Partial<Checklist>).status
    expect(parseFile(JSON.stringify(file)).checklists[0].status).toBe('released')
  })
  it('migration gives a released checklist without a date its last-changed date', () => {
    const c = { ...newChecklist('Old'), updatedAt: '2026-03-04T10:00:00.000Z' } as Partial<Checklist>
    delete c.status
    delete c.revisionDate
    const file = { ...toFile({ checklists: [c as Checklist] }), schemaVersion: 3 }
    expect(parseFile(JSON.stringify(file)).checklists[0].revisionDate).toBe('2026-03-04')
  })
})

describe('importing revisions of a checklist that is already here', () => {
  /** v`from`…v`to` released, each with its number as the title of the section. */
  const list = (from: number, to: number, draft?: string): Checklist => {
    const c: Checklist = { ...newChecklist('L'), id: 'x', revision: from, status: 'released', revisionDate: '2026-01-01' }
    c.sections[0].title = `S${from}`
    while (c.revision < to) {
      startNewDraft(c)
      c.draft!.sections[0].title = `S${c.draft!.revision}`
      release(c, '', '2026-01-01')
    }
    if (draft) { startNewDraft(c); c.draft!.sections[0].title = draft }
    return c
  }
  const numbers = (c: Checklist) => ({ current: c.revision, history: (c.history ?? []).map((r) => r.revision), draft: c.draft?.revision })
  /** Only the current revision, as an exported file has. */
  const alone = (c: Checklist): Checklist => ({ id: c.id, ...contentOf(c) })
  const draftOnly = (c: Checklist): Checklist => ({ id: c.id, ...c.draft! })

  it('a newer released version becomes the current one', () => {
    const mine = list(5, 5)
    mine.print = { paper: 'A4', columns: 1 }
    const { checklist, notes } = mergeRevisions(mine, alone(list(5, 6)))
    expect(numbers(checklist)).toEqual({ current: 6, history: [5], draft: undefined })
    expect(checklist.print).toEqual(mine.print)
    expect(notes).toEqual(['v6 is now the current version'])
  })
  it('the same version is already there', () => {
    const mine = list(4, 5, 'my draft')
    const m = mergeRevisions(mine, structuredClone(mine))
    expect(m).toEqual({ checklist: mine, notes: [], otherDraft: undefined })
  })
  /** v`n` in a file, with content that differs from `list`. */
  const other = (n: number, title = 'Other') => { const c = list(n, n); c.sections[0].title = title; return c }
  it('asks about the same version with other content, and changes nothing before the answer', () => {
    const mine = list(5, 7, 'mine')
    const m = mergeRevisions(mine, other(5))
    expect(m.checklist).toEqual(mine)
    expect([m.conflict!.mine.sections[0].title, m.conflict!.theirs.sections[0].title]).toEqual(['S5', 'Other'])
    expect(mergeRevisions(mine, other(5), 'keep')).toEqual({ checklist: mine, notes: ['v5 in the file was not imported, yours was kept'], otherDraft: undefined })
  })
  it('takes the other version in as the next draft; released ones stay as they were', () => {
    const mine = list(5, 7)
    const { checklist, notes } = mergeRevisions(mine, other(5), 'draft')
    const { draft, ...rest } = checklist
    expect(rest).toEqual(mine)
    expect(draft).toMatchObject({ revision: 8, status: 'draft' })
    expect(draft!.sections[0].title).toBe('Other')
    expect(notes).toEqual(['v5 in the file was added as draft v8'])
    const again = mergeRevisions(checklist, other(5))
    expect(again).toEqual({ checklist, notes: ['v5 in the file is the same as your draft v8'], otherDraft: undefined })
    release(checklist)
    expect(mergeRevisions(checklist, other(5)).notes).toEqual(['v5 in the file is the same as your v8'])
  })
  it('replaces my draft, and leaves out the draft in the file, only when that is chosen', () => {
    const file = other(5)
    startNewDraft(file)
    file.draft!.sections[0].title = 'their draft'
    const taken = mergeRevisions(list(5, 5, 'mine'), file, 'draft')
    expect(taken.checklist.draft!.sections[0].title).toBe('Other')
    expect(taken.otherDraft).toBeUndefined()
    expect(taken.notes).toEqual(['v5 in the file was added as draft v6, instead of your draft', 'draft v6 in the file was not imported'])
    const kept = mergeRevisions(list(5, 5, 'mine'), file, 'keep')
    expect(kept.checklist.draft!.sections[0].title).toBe('mine')
    expect(kept.otherDraft!.sections[0].title).toBe('their draft')
  })
  it('does not ask when only the date differs', () => {
    const mine = list(5, 5)
    expect(mergeRevisions(mine, { ...list(5, 5), revisionDate: '2026-02-02' })).toEqual({ checklist: mine, notes: ['v5 in the file differs only in its date, so yours was kept'], otherDraft: undefined })
  })
  it('refuses a file where only an earlier version differs, and names it when the current one does too', () => {
    const { id: _id, ...old } = other(5)
    expect(() => mergeRevisions(list(5, 5), { ...list(6, 6), history: [old] })).toThrow('“L”: v5 is already released here with different content')
    const mine = list(5, 6)
    const m = mergeRevisions(mine, { ...other(6), history: [old] }, 'keep')
    expect(m.checklist).toEqual(mine)
    expect(m.notes).toEqual(['v6 in the file was not imported, yours was kept', 'v5 in the file also differs and was not imported'])
  })
  it('missing older versions go to the history', () => {
    const { checklist, notes } = mergeRevisions(alone(list(5, 5)), list(3, 4))
    expect(numbers(checklist)).toEqual({ current: 5, history: [4, 3], draft: undefined })
    expect(notes).toEqual(['v3, v4 added to the earlier revisions'])
  })
  it('a draft is added; with two different drafts the user chooses', () => {
    const file = draftOnly(list(5, 5, 'theirs'))
    expect(numbers(mergeRevisions(list(5, 5), file).checklist)).toEqual({ current: 5, history: [], draft: 6 })
    const m = mergeRevisions(list(5, 5, 'mine'), file)
    expect(m.checklist.draft!.sections[0].title).toBe('mine')
    expect(useOtherDraft(m).checklist.draft!.sections[0].title).toBe('theirs')
    expect(mergeRevisions(list(5, 5, 'theirs'), file).otherDraft).toBeUndefined()
  })
  it('two different drafts of a checklist that was never released', () => {
    const mine = { ...newChecklist('Mine'), id: 'x' }
    const m = mergeRevisions(mine, { ...newChecklist('Theirs'), id: 'x' })
    expect(m.checklist).toEqual(mine)
    expect(useOtherDraft(m).checklist).toMatchObject({ id: 'x', title: 'Theirs', print: mine.print })
  })
  it('my draft goes when it was released, and is renumbered when another version took its number', () => {
    const newer = alone(list(5, 6))
    const same = mergeRevisions(list(5, 5, 'S6'), newer)
    expect(numbers(same.checklist)).toEqual({ current: 6, history: [5], draft: undefined })
    const other = mergeRevisions(list(5, 5, 'mine'), newer)
    expect(numbers(other.checklist)).toEqual({ current: 6, history: [5], draft: 7 })
    expect(other.checklist.draft!.sections[0].title).toBe('mine')
    expect(other.notes).toContain('your draft v6 is now v7, as v6 has been released')
  })
  it('my draft of a never released checklist is kept beside an imported release', () => {
    const { checklist } = mergeRevisions(draftOnly(list(4, 4, 'mine')), alone(list(4, 4)))
    expect(numbers(checklist)).toEqual({ current: 4, history: [], draft: 5 })
  })
  it('says so when an outdated draft is not imported', () => {
    const { checklist, notes } = mergeRevisions(list(5, 6), draftOnly(list(5, 5, 'old')))
    expect(numbers(checklist)).toEqual({ current: 6, history: [5], draft: undefined })
    expect(notes).toEqual(['draft v6 in the file was not imported, as v6 is already released'])
  })
})

describe('sameContent', () => {
  it('counts another class as another content', () => {
    const r = contentOf(released())
    expect(sameContent(r, { ...r })).toBe(true)
    expect(sameContent(r, { ...r, safetyClass: 'K2' })).toBe(false)
  })
})
