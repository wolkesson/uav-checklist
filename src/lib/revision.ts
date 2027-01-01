/**
 * Revision handling (ADR 0009). A checklist has one current revision, which is what is run and printed,
 * and may have:
 *  - a draft of the next revision beside it (`draft`): editable, the current revision stays as it is;
 *  - earlier released revisions (`history`, newest first): never changed again.
 * A checklist that was never released is itself a draft (status 'draft'), with neither of these.
 *
 * While a draft is edited its date follows the edits; releasing fixes it to the release day. Version and
 * date can be corrected by hand on a draft: such a date is pinned, so it is kept on release.
 */
import type { Checklist, PrintableChecklist, Revision } from './model'

export const today = () => new Date().toISOString().slice(0, 10)

export const isDraft = (r: Revision) => r.status !== 'released'

/** Data saved by early versions can lack a number; it counts as 0. */
const num = (r: Revision) => r.revision || 0

/** The draft being worked on: beside the released revision, or the checklist itself if never released. */
export const draftOf = (c: Checklist): Revision | undefined => c.draft ?? (isDraft(c) ? c : undefined)

/** The number a new draft gets, which is also the lowest a draft beside a released revision can have. */
export const nextRevision = (c: Checklist) => num(c) + 1

/** What the address or a view asks for: the draft, an earlier revision by number, or the current one. */
export type RevisionRef = 'draft' | number | undefined
export function findRevision(c: Checklist, ref: RevisionRef): Revision {
  if (ref === 'draft') return c.draft ?? c
  if (ref !== undefined) return c.history?.find((r) => num(r) === ref) ?? c
  return c
}

/** The current revision's own content, without what belongs to the checklist as a whole. */
export function contentOf(c: Checklist): Revision {
  const { id: _id, print: _print, draft: _draft, history: _history, ...content } = c
  return content
}

/** Makes `r` the current revision. */
function setCurrent(c: Checklist, r: Revision) {
  for (const k of Object.keys(contentOf(c)) as (keyof Revision)[]) if (!(k in r)) delete c[k]
  Object.assign(c, r)
}

/** One revision as a checklist of its own, for printing. */
export function printable(c: Checklist, r: Revision): PrintableChecklist {
  if (r === c) return c
  return { ...r, id: c.id, print: c.print, superseded: r !== c.draft }
}

/**
 * Starts the next draft, as a copy of the current revision or of an earlier one. It replaces a draft
 * that already exists, so ask first. Item ids stay the same, so revisions can be compared (diff.ts).
 */
export function startNewDraft(c: Checklist, from: Revision = c, date = today()) {
  const { changeNote: _note, revisionDatePinned: _pinned, ...copy } = JSON.parse(JSON.stringify(from === c ? contentOf(c) : from)) as Revision
  c.draft = { ...copy, revision: nextRevision(c), status: 'draft', revisionDate: date, updatedAt: new Date().toISOString() }
}

/** Removes one earlier revision, for good. Only on the user's request (e.g. to free storage), never automatically. */
export function deleteEarlier(c: Checklist, revision: number) {
  const left = (c.history ?? []).filter((r) => num(r) !== revision)
  if (left.length) c.history = left
  else delete c.history
}

export function deleteDraft(c: Checklist) {
  delete c.draft
}

/** Releases the draft: it becomes the current revision, and the one it replaces goes to the history. */
export function release(c: Checklist, note = '', date = today()) {
  const d = draftOf(c)
  if (!d) return
  d.status = 'released'
  d.updatedAt = new Date().toISOString()
  if (!d.revisionDatePinned) d.revisionDate = date
  if (note.trim()) d.changeNote = note.trim()
  else delete d.changeNote
  if (d === c) return
  c.history = [contentOf(c), ...(c.history ?? [])]
  delete c.draft
  setCurrent(c, d)
}

/** Called on every edit: a draft's date follows its latest change. A released revision is left as it is. */
export function draftEdited(r: Revision, date = today()) {
  if (!isDraft(r)) return
  r.updatedAt = new Date().toISOString()
  if (!r.revisionDatePinned) r.revisionDate = date
}

/** Corrects version and date by hand (drafts only); the date is then pinned. */
export function setRevision(r: Revision, revision: number, date: string) {
  r.revision = revision
  r.revisionDate = date
  r.revisionDatePinned = true
}

/** Date and version in one text, e.g. "2026-11-27, v5". */
export const revisionText = (r: Revision) => [r.revisionDate, `v${r.revision}`].filter(Boolean).join(', ')

/** The red mark in the printed header of anything that is not the current released revision. */
export const revisionMark = (c: PrintableChecklist): '' | 'DRAFT' | 'SUPERSEDED' =>
  c.superseded ? 'SUPERSEDED' : isDraft(c) ? 'DRAFT' : ''

// ---- merging an imported checklist into the one that is already here ----------------------------

/** Whether two revisions say the same. Ids and the time of the last change don't count. */
export function sameContent(a: Revision, b: Revision, withDate = true): boolean {
  const key = (r: Revision) => JSON.stringify([
    r.title, r.aircraft ?? '', r.description ?? '', r.effectivity ?? '', r.safetyClass ?? '', withDate ? (r.revisionDate ?? '') : '',
    r.sections.map((s) => [s.title, s.style ?? 'normal', s.items.map((i) => [i.kind, i.text, i.expected ?? '', i.type ?? '', i.indent ?? 0])]),
  ])
  return key(a) === key(b)
}

export interface Merge {
  checklist: Checklist
  /** What the import did to this checklist, for the user; empty if everything was already there. */
  notes: string[]
  /** Both have a draft and they differ: the user chooses. `checklist` has the user's own. */
  otherDraft?: Revision
  /** The file's current version is released here with other content: ask, then merge again with the choice. */
  conflict?: Conflict
}

export interface Conflict {
  /** The checklist in the app, unchanged. */
  checklist: Checklist
  mine: Revision
  theirs: Revision
  fileDraft?: Revision
}
/** Leave the file's version out, or take it in as a new draft (which replaces a draft that is already there). */
export type ConflictChoice = 'keep' | 'draft'

/**
 * Adds the revisions in `file` to `mine`, the same checklist in the app. A released revision is never
 * replaced: if the file's current version has the number of another one here the user chooses (`conflict`), and
 * a difference in its earlier versions alone throws. The highest released number becomes the current one.
 */
export function mergeRevisions(mine: Checklist, file: Checklist, choice?: ConflictChoice): Merge {
  const released = (c: Checklist) => (isDraft(c) ? [] : [contentOf(c), ...(c.history ?? [])])
  const byNumber = new Map(released(mine).map((r) => [num(r), r]))
  const added: number[] = []
  const different: Revision[] = []
  for (const r of released(file)) {
    const have = byNumber.get(num(r))
    if (!have) {
      byNumber.set(num(r), r)
      added.push(num(r))
    } else if (!sameContent(have, r)) {
      different.push(r)
    }
  }
  const myDraft = draftOf(mine)
  const fileDraft = draftOf(file)
  const notes: string[] = []

  const theirCurrent = different.find((r) => num(r) === num(file))
  let asDraft: Revision | undefined
  if (theirCurrent) {
    const n = num(theirCurrent)
    // It may differ in its date only, or have been taken in before.
    const same = [...released(mine), ...(myDraft ? [myDraft] : [])].find((r) => sameContent(r, theirCurrent, false))
    if (same) {
      notes.push(num(same) === n
        ? `v${n} in the file differs only in its date, so yours was kept`
        : `v${n} in the file is the same as your ${same === myDraft ? 'draft ' : ''}v${num(same)}`)
    } else if (!choice) {
      return { checklist: mine, notes: [], conflict: { checklist: mine, mine: byNumber.get(n)!, theirs: theirCurrent, fileDraft } }
    } else if (choice === 'draft') asDraft = theirCurrent
    else notes.push(`v${n} in the file was not imported, yours was kept`)
    const older = different.filter((r) => r !== theirCurrent).map((r) => `v${num(r)}`).reverse()
    if (older.length) notes.push(`${older.join(', ')} in the file also ${older.length === 1 ? 'differs' : 'differ'} and ${older.length === 1 ? 'was' : 'were'} not imported`)
  } else if (different.length) {
    throw new Error(`“${file.title}”: v${num(different[0])} is already released here with different content. A released version is never replaced; release the change as a new version instead.`)
  }
  const [current, ...history] = [...byNumber.values()].sort((a, b) => num(b) - num(a))

  let draft = asDraft || !myDraft ? undefined : myDraft === mine ? contentOf(mine) : myDraft
  if (current) {
    if (added.includes(num(current))) notes.push(`v${num(current)} is now the current version`)
    const older = added.filter((n) => n !== num(current)).sort((a, b) => a - b)
    if (older.length) notes.push(`${older.map((n) => `v${n}`).join(', ')} added to the earlier revisions`)
    // My draft has been released by someone else, or another revision took its number.
    const taken = draft && num(draft) <= num(current)
    if (draft && taken) {
      const n = num(draft)
      if ([...byNumber.values()].some((r) => sameContent(r, draft!, false))) {
        draft = undefined
        notes.push(`your draft v${n} is the same as a released version, so it is gone`)
      } else {
        draft = { ...draft, revision: num(current) + 1 }
        notes.push(`your draft v${n} is now v${num(draft)}, as v${n} has been released`)
      }
    }
  }

  let otherDraft: Revision | undefined
  if (fileDraft && !asDraft) {
    const theirs = fileDraft === file ? contentOf(file) : fileDraft
    const n = num(theirs)
    if (current && n <= num(current)) {
      if (![...byNumber.values()].some((r) => sameContent(r, theirs, false))) {
        notes.push(`draft v${n} in the file was not imported, as v${num(current)} is already released`)
      }
    } else if (!draft) {
      draft = theirs
      notes.push(`draft v${n} added`)
    } else if (!sameContent(draft, theirs, false)) {
      otherDraft = theirs
    }
  }

  const { id, print } = mine
  const base = { id, ...(print && { print }) }
  if (!current) return { checklist: { ...base, ...draft! }, notes, otherDraft }
  const checklist: Checklist = { ...base, ...current }
  if (draft) checklist.draft = draft
  if (history.length) checklist.history = history
  if (asDraft) {
    startNewDraft(checklist, asDraft)
    notes.push(`v${num(asDraft)} in the file was added as draft v${num(checklist.draft!)}${myDraft ? ', instead of your draft' : ''}`)
    if (fileDraft) notes.push(`draft v${num(fileDraft)} in the file was not imported`)
  }
  return { checklist, notes, otherDraft }
}

/** The user chose the draft in the file instead of their own. */
export function useOtherDraft(m: Merge): Merge {
  if (!m.otherDraft) return m
  const { otherDraft: theirs, checklist: c } = m
  const { id, print } = c
  const checklist = c.draft ? { ...c, draft: theirs } : { id, ...(print && { print }), ...theirs }
  return { checklist, notes: [...m.notes, `your draft was replaced by draft v${num(theirs)} in the file`] }
}
