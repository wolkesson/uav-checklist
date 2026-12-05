/**
 * Editing a checklist in place (Run view, edit mode): moving, adding and removing rows, and undo.
 * Pure functions on the data model, so they can be tested without the page.
 */
import { newItem, type Checklist, type ChecklistItem, type ChecklistSection } from './model'
import { itemUnits, moveBlock, unitOf, type Unit } from './reorder'

/** The rows that move with item i: a top-level item with its indented rows, or one indented row. */
export function blockOf(items: ChecklistItem[], i: number): Unit {
  if (items[i]?.indent === 1) return [i, i + 1]
  const units = itemUnits(items.map((x) => (x.indent === 1 ? 1 : 0)))
  return units[unitOf(units, i)]
}

/**
 * Moves an item one step up (-1) or down (+1). A top-level item jumps over whole groups (an item
 * with its indented rows) and takes its own indented rows along; an indented row moves one row.
 * Past the start or end of a section it moves to the end / start of the previous / next section.
 */
export function moveItemBy(sections: ChecklistSection[], itemId: string, d: -1 | 1): boolean {
  const si = sections.findIndex((s) => s.items.some((x) => x.id === itemId))
  if (si < 0) return false
  const items = sections[si].items
  const i = items.findIndex((x) => x.id === itemId)
  const block = blockOf(items, i)
  const bullet = items[i].indent === 1
  const units = bullet ? null : itemUnits(items.map((x) => (x.indent === 1 ? 1 : 0)))
  const u = units ? unitOf(units, i) : -1
  if (d < 0) {
    if (block[0] > 0) return moveBlock(items, block, items, bullet ? i - 1 : units![u - 1][0])
    const prev = sections[si - 1]
    return prev ? moveBlock(items, block, prev.items, prev.items.length) : false
  }
  if (block[1] < items.length) return moveBlock(items, block, items, bullet ? i + 2 : units![u + 1][1])
  const next = sections[si + 1]
  return next ? moveBlock(items, block, next.items, 0) : false
}

/** Whether moveItemBy can move the item that way (false at the very start / end of the list). */
export function canMoveItem(sections: ChecklistSection[], itemId: string, d: -1 | 1): boolean {
  const si = sections.findIndex((s) => s.items.some((x) => x.id === itemId))
  if (si < 0) return false
  const items = sections[si].items
  const [start, end] = blockOf(items, items.findIndex((x) => x.id === itemId))
  return d < 0 ? start > 0 || si > 0 : end < items.length || si < sections.length - 1
}

/**
 * Adds an empty item after item i (Enter in a row): an indented row gets an indented row under it;
 * a top-level item gets a new top-level item after its own indented rows. Returns the new item.
 */
export function addItemAfter(section: ChecklistSection, i: number): ChecklistItem {
  const item = newItem()
  if (section.items[i]?.indent === 1) {
    item.indent = 1
    section.items.splice(i + 1, 0, item)
  } else {
    section.items.splice(i < 0 ? section.items.length : blockOf(section.items, i)[1], 0, item)
  }
  return item
}

export const isEmptyItem = (i: ChecklistItem) => !i.text.trim() && !i.expected?.trim()

/** Moves a section one step up (-1) or down (+1). */
export function moveSectionBy(sections: ChecklistSection[], sectionId: string, d: -1 | 1): boolean {
  const si = sections.findIndex((s) => s.id === sectionId)
  const to = si + d
  if (si < 0 || to < 0 || to >= sections.length) return false
  return moveBlock(sections, [si, si + 1], sections, d < 0 ? to : to + 1)
}

// ---- undo ------------------------------------------------------------------------------------

/** The checklist as undo stores it. The change time is left out: it changes on every edit. */
export const snapshotOf = (c: Checklist) => JSON.stringify({ ...c, updatedAt: undefined })

/** Puts a stored snapshot back into the (reactive) checklist, keeping its change time. */
export function restore(c: Checklist, snapshot: string) {
  const o = JSON.parse(snapshot) as Partial<Checklist>
  const keep = c.updatedAt
  for (const k of Object.keys(c) as (keyof Checklist)[]) if (!(k in o)) delete c[k]
  Object.assign(c, o, { updatedAt: keep })
}

/** Undo history: snapshots taken before each change. */
export class UndoStack {
  private stack: string[] = []
  constructor(private limit = 100) {}
  get size() { return this.stack.length }
  /** Remembers the state before a change; repeated identical states are stored once. */
  push(snapshot: string) {
    if (this.stack[this.stack.length - 1] === snapshot) return
    this.stack.push(snapshot)
    if (this.stack.length > this.limit) this.stack.shift()
  }
  /** The latest stored state that differs from the current one, or undefined. */
  pop(current: string): string | undefined {
    while (this.stack.length) {
      const s = this.stack.pop()!
      if (s !== current) return s
    }
    return undefined
  }
}
