/**
 * What differs between two revisions, for people to read. Rows and sections are matched by id, which a
 * new draft keeps (revision.ts, startNewDraft).
 */
import type { ChecklistItem, ChecklistSection, Revision } from './model'
import { itemType, SECTION_STYLES } from './model'

export type ChangeKind = 'added' | 'removed' | 'changed' | 'moved'
export interface Change {
  kind: ChangeKind
  part: 'details' | 'section' | 'item'
  /** The section or item in the new revision (the old one if removed); absent for the checklist's details. */
  id?: string
  /** What it is: "Title", "Section" or the title of the item's section. */
  where: string
  /** The text now (the old text if removed), as markup. */
  text: string
  /** For a change: how it was, as markup. */
  before?: string
  /** For a change: only the part that differed, to show next to the row as it is now. */
  was?: string
}

const styleName = (s: ChecklistSection) => SECTION_STYLES.find((x) => x.value === (s.style ?? 'normal'))?.label ?? ''
const itemText = (i: ChecklistItem) => [i.text, i.expected?.trim()].filter(Boolean).join(' … ')
const typeName = (i: ChecklistItem) => [itemType(i), i.indent ? 'indented' : ''].filter(Boolean).join(', ')
/** The old text or the old value if only that differed, otherwise both. */
function whatWas(old: ChecklistItem, now: ChecklistItem): string {
  if (old.text === now.text) return old.expected?.trim() ?? ''
  if ((old.expected?.trim() ?? '') === (now.expected?.trim() ?? '')) return old.text
  return itemText(old)
}

/** The ids that must have moved: all but the longest run of ids that kept their order. */
function movedIds(before: string[], after: string[]): Set<string> {
  const pos = new Map(before.map((id, i) => [id, i]))
  const seq = after.filter((id) => pos.has(id))
  // Longest increasing subsequence, O(n log n): tails[k] ends the best run of length k + 1.
  const tails: number[] = []
  const prev: number[] = []
  seq.forEach((id, i) => {
    let lo = 0
    let hi = tails.length
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (pos.get(seq[tails[mid]])! < pos.get(id)!) lo = mid + 1
      else hi = mid
    }
    prev[i] = lo ? tails[lo - 1] : -1
    tails[lo] = i
  })
  const moved = new Set(seq)
  for (let i = tails.length ? tails[tails.length - 1] : -1; i >= 0; i = prev[i]) moved.delete(seq[i])
  return moved
}

export function diffRevisions(a: Revision, b: Revision): Change[] {
  const out: Change[] = []
  const details: [string, keyof Revision][] = [['Title', 'title'], ['Aircraft', 'aircraft'], ['Class', 'safetyClass'], ['Description', 'description'], ['Additional footer', 'effectivity']]
  for (const [where, k] of details) {
    const [x, y] = [String(a[k] ?? ''), String(b[k] ?? '')]
    if (x !== y) out.push({ kind: 'changed', part: 'details', where, text: y, before: x, was: x })
  }

  const oldSections = new Map(a.sections.map((s) => [s.id, s]))
  const newSections = new Map(b.sections.map((s) => [s.id, s]))
  const oldItems = new Map(a.sections.flatMap((s) => s.items.map((i) => [i.id, { i, s }] as const)))
  const newItems = new Set(b.sections.flatMap((s) => s.items.map((i) => i.id)))
  const sectionMoved = movedIds(a.sections.map((s) => s.id), b.sections.map((s) => s.id))

  for (const s of b.sections) {
    const o = oldSections.get(s.id)
    if (!o) out.push({ kind: 'added', part: 'section', id: s.id, where: 'Section', text: s.title })
    else {
      if (o.title !== s.title) out.push({ kind: 'changed', part: 'section', id: s.id, where: 'Section', text: s.title, before: o.title, was: o.title })
      if (styleName(o) !== styleName(s)) out.push({ kind: 'changed', part: 'section', id: s.id, where: `Box style of ${s.title}`, text: styleName(s), before: styleName(o), was: styleName(o) })
      if (sectionMoved.has(s.id)) out.push({ kind: 'moved', part: 'section', id: s.id, where: 'Section', text: s.title })
    }
    // Only rows that were in this section before can have kept their place in it.
    const moved = movedIds(o?.items.map((i) => i.id) ?? [], s.items.map((i) => i.id))
    for (const i of s.items) {
      const was = oldItems.get(i.id)
      if (!was) {
        out.push({ kind: 'added', part: 'item', id: i.id, where: s.title, text: itemText(i) })
        continue
      }
      if (itemText(was.i) !== itemText(i)) out.push({ kind: 'changed', part: 'item', id: i.id, where: s.title, text: itemText(i), before: itemText(was.i), was: whatWas(was.i, i) })
      if (typeName(was.i) !== typeName(i)) out.push({ kind: 'changed', part: 'item', id: i.id, where: s.title, text: `${itemText(i)} (${typeName(i)})`, before: typeName(was.i), was: typeName(was.i) })
      if (was.s.id !== s.id || moved.has(i.id)) out.push({ kind: 'moved', part: 'item', id: i.id, where: s.title, text: itemText(i) })
    }
  }
  for (const s of a.sections) {
    if (!newSections.has(s.id)) out.push({ kind: 'removed', part: 'section', id: s.id, where: 'Section', text: s.title })
    for (const i of s.items) if (!newItems.has(i.id)) out.push({ kind: 'removed', part: 'item', id: i.id, where: s.title, text: itemText(i) })
  }
  return out
}
