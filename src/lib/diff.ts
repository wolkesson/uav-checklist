/**
 * What differs between two revisions, for people to read. Rows and sections are matched by id, which a
 * new draft keeps (revision.ts, startNewDraft).
 */
import type { ChecklistItem, ChecklistSection, Revision } from './model'
import { isBullet, ITEM_TYPE_GROUPS, itemType, SECTION_STYLES } from './model'

export type ChangeKind = 'added' | 'removed' | 'changed' | 'moved'
/** One line that says what changed: "Indentation changed", or "Text was" with the old text. */
export interface ChangeNote {
  label: string
  /** How it was, as markup; '' if it was empty. */
  was?: string
}
export interface Change {
  kind: ChangeKind
  part: 'details' | 'section' | 'item'
  /** The section or item in the new revision (the old one if removed); absent for the checklist's details. */
  id?: string
  /** What it is: "Title", "Section" or the title of the item's section. */
  where: string
  /** The text now (the old text if removed), as markup. */
  text: string
  /** For a changed text, value or detail: how it was, as markup. */
  before?: string
  /** What to say about it next to the row as it is now. */
  notes: ChangeNote[]
}

const styleName = (s: ChecklistSection) => SECTION_STYLES.find((x) => x.value === (s.style ?? 'normal'))?.label ?? ''
const itemText = (i: ChecklistItem) => [i.text, i.expected?.trim()].filter(Boolean).join(' … ')
const typeName = (i: ChecklistItem) => ITEM_TYPE_GROUPS.flatMap((g) => g.types).find((t) => t.value === itemType(i))?.label ?? ''
/** What is different in the text and the expected value of an item. */
function textNotes(old: ChecklistItem, now: ChecklistItem): ChangeNote[] {
  const [x, y] = [old.expected?.trim() ?? '', now.expected?.trim() ?? '']
  return [
    ...(old.text !== now.text ? [{ label: 'Text was', was: old.text }] : []),
    ...(x !== y ? [{ label: 'Expected value was', was: x }] : []),
  ]
}
/** What is different in its type and indentation. */
function formNotes(old: ChecklistItem, now: ChecklistItem): ChangeNote[] {
  return [
    ...(itemType(old) !== itemType(now) ? [{ label: 'Type was', was: typeName(old) }] : []),
    ...(isBullet(old) !== isBullet(now) ? [{ label: 'Indentation changed' }] : []),
  ]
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
    if (x !== y) out.push({ kind: 'changed', part: 'details', where, text: y, before: x, notes: [{ label: `${where} was`, was: x }] })
  }

  const oldSections = new Map(a.sections.map((s) => [s.id, s]))
  const newSections = new Map(b.sections.map((s) => [s.id, s]))
  const oldItems = new Map(a.sections.flatMap((s) => s.items.map((i) => [i.id, { i, s }] as const)))
  const newItems = new Set(b.sections.flatMap((s) => s.items.map((i) => i.id)))
  const sectionMoved = movedIds(a.sections.map((s) => s.id), b.sections.map((s) => s.id))

  for (const s of b.sections) {
    const o = oldSections.get(s.id)
    if (!o) out.push({ kind: 'added', part: 'section', id: s.id, where: 'Section', text: s.title, notes: [{ label: 'New section' }] })
    else {
      if (o.title !== s.title) out.push({ kind: 'changed', part: 'section', id: s.id, where: 'Section', text: s.title, before: o.title, notes: [{ label: 'Title was', was: o.title }] })
      if (styleName(o) !== styleName(s)) out.push({ kind: 'changed', part: 'section', id: s.id, where: `Box style of ${s.title}`, text: styleName(s), before: styleName(o), notes: [{ label: 'Box style was', was: styleName(o) }] })
      if (sectionMoved.has(s.id)) out.push({ kind: 'moved', part: 'section', id: s.id, where: 'Section', text: s.title, notes: [{ label: 'Section moved' }] })
    }
    // Only rows that were in this section before can have kept their place in it.
    const moved = movedIds(o?.items.map((i) => i.id) ?? [], s.items.map((i) => i.id))
    for (const i of s.items) {
      const was = oldItems.get(i.id)
      if (!was) {
        out.push({ kind: 'added', part: 'item', id: i.id, where: s.title, text: itemText(i), notes: [{ label: 'New item' }] })
        continue
      }
      if (itemText(was.i) !== itemText(i)) out.push({ kind: 'changed', part: 'item', id: i.id, where: s.title, text: itemText(i), before: itemText(was.i), notes: textNotes(was.i, i) })
      const form = formNotes(was.i, i)
      if (form.length) out.push({ kind: 'changed', part: 'item', id: i.id, where: s.title, text: itemText(i), notes: form })
      if (was.s.id !== s.id || moved.has(i.id)) {
        const from = was.s.id !== s.id ? { label: 'Item moved from', was: was.s.title || '(no title)' } : { label: 'Item moved' }
        out.push({ kind: 'moved', part: 'item', id: i.id, where: s.title, text: itemText(i), notes: [from] })
      }
    }
  }
  for (const s of a.sections) {
    if (!newSections.has(s.id)) out.push({ kind: 'removed', part: 'section', id: s.id, where: 'Section', text: s.title, notes: [{ label: 'Section removed' }] })
    for (const i of s.items) if (!newItems.has(i.id)) out.push({ kind: 'removed', part: 'item', id: i.id, where: s.title, text: itemText(i), notes: [{ label: 'Item removed' }] })
  }
  return out
}
