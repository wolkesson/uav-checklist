/**
 * Marks on what changed since the previous released revision (ADR 0011), for Run and Print. The user turns
 * them on; nothing is stored in the checklist.
 */
import { diffRevisions, type Change } from './diff'
import { isEmptyItem } from './edit'
import type { Checklist, ChecklistItem, ChecklistSection, PrintableChecklist, Revision } from './model'

/** The released revision that `r` replaced or, for a draft, will replace. */
export function previousRevision(c: Checklist, r: Revision): Revision | undefined {
  if (r === c.draft) return c
  const history = c.history ?? []
  return r === c ? history[0] : history[history.indexOf(r) + 1]
}

export interface Marks {
  /** What the changes are compared with. */
  from: Revision
  changes: Change[]
  /** The changes of each row and each section heading that is still there, by id. */
  items: Map<string, Change[]>
  sections: Map<string, Change[]>
  /** What has no row to mark: removed rows and sections, and the checklist's details. */
  rest: Change[]
}

export function marksFor(c: Checklist, r: Revision): Marks | undefined {
  const from = previousRevision(c, r)
  if (!from) return undefined
  const changes = diffRevisions(from, r)
  const m: Marks = { from, changes, items: new Map(), sections: new Map(), rest: [] }
  for (const ch of changes) {
    if (ch.kind === 'removed' || ch.part === 'details') m.rest.push(ch)
    else {
      const map = ch.part === 'section' ? m.sections : m.items
      map.set(ch.id!, [...(map.get(ch.id!) ?? []), ch])
    }
  }
  return m
}

/** Rows and sections of the previous revision that are gone, by the place they had: the id of what was before them, '' at the start. */
export interface Removed {
  /** Per section that is still there. */
  items: Map<string, Map<string, ChecklistItem[]>>
  sections: Map<string, { section: ChecklistSection; items: ChecklistItem[] }[]>
}

export function removedFrom(from: Revision, r: Revision): Removed {
  const out: Removed = { items: new Map(), sections: new Map() }
  const now = new Map(r.sections.map((s) => [s.id, new Set(s.items.map((i) => i.id))]))
  const left = new Set(r.sections.flatMap((s) => s.items.map((i) => i.id)))
  const isGone = (i: ChecklistItem) => !left.has(i.id) && !isEmptyItem(i)
  let afterSection = ''
  for (const section of from.sections) {
    const ids = now.get(section.id)
    if (!ids) {
      // Rows that were moved to another section first are not gone.
      out.sections.set(afterSection, [...(out.sections.get(afterSection) ?? []), { section, items: section.items.filter(isGone) }])
      continue
    }
    afterSection = section.id
    const places = new Map<string, ChecklistItem[]>()
    let after = ''
    for (const i of section.items) {
      if (ids.has(i.id)) after = i.id
      else if (isGone(i)) places.set(after, [...(places.get(after) ?? []), i])
    }
    if (places.size) out.items.set(section.id, places)
  }
  return out
}

/** "3 changes" */
export const changeCount = (n: number) => (n === 1 ? '1 change' : `${n} changes`)

/**
 * The checklist to print with a bar at every new, changed or moved row and a list of the rest last. The
 * list is an ordinary Notes section, so it flows and looks the same on paper, in PDF and in Word.
 */
export function withMarks(c: PrintableChecklist, m: Marks): PrintableChecklist {
  const list: ChecklistSection = {
    id: 'changes', title: `Changes since v${m.from.revision}`, style: 'notes',
    items: [
      ...(m.items.size || m.sections.size ? [{ id: 'changes-bar', kind: 'note' as const, text: 'A bar on the left marks what is new, changed or moved.' }] : []),
      ...m.rest.map((ch, i) => ({
        id: `changes-${i}`, kind: 'note' as const,
        text: ch.part === 'details' ? `Changed: ${ch.where}`
          : ch.part === 'section' ? `Removed section: ${ch.text || '(no title)'}` : `Removed from ${ch.where || '(no title)'}: ${ch.text}`,
      })),
    ],
  }
  return { ...c, sections: [...c.sections, list], marks: { items: [...m.items.keys()], sections: [...m.sections.keys()] } }
}

// ---- which new revisions the user has been told about -------------------------------------------

const SEEN_KEY = 'uav-checklist:seen-revisions'

/**
 * Remembers, per checklist, the last revision whose changes were shown or declined. Kept apart from the
 * data: it is about this device and its user, so it is not exported.
 */
export class SeenRevisions {
  private seen: Record<string, number> | undefined
  constructor(private storage: () => Storage = () => globalThis.localStorage) {}

  private load(): Record<string, number> {
    if (!this.seen) {
      try {
        const v: unknown = JSON.parse(this.storage().getItem(SEEN_KEY) ?? '{}')
        this.seen = typeof v === 'object' && v !== null && !Array.isArray(v) ? { ...v } : {}
      } catch {
        this.seen = {}
      }
    }
    return this.seen
  }
  has(id: string, revision: number): boolean {
    return this.load()[id] === revision
  }
  /** Without a revision: forgets the checklist (it was deleted). */
  set(id: string, revision?: number) {
    const seen = this.load()
    if (revision === undefined) delete seen[id]
    else seen[id] = revision
    try { this.storage().setItem(SEEN_KEY, JSON.stringify(seen)) } catch { /* asked again next time */ }
  }
}
export const seenRevisions = new SeenRevisions()
