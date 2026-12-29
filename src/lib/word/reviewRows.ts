/** The rows to check after a Word import, each with the row before and after it for context. */
import type { ChecklistItem, ChecklistSection } from '../model'

export type ReviewRow =
  | { item: ChecklistItem; uncertain: boolean }
  /** Rows left out here, as nothing about them is uncertain. */
  | { hidden: number }

export interface ReviewSection { section: ChecklistSection; rows: ReviewRow[] }

/** Only the sections with uncertain rows. A row at the end of a section has the heading or nothing beside it. */
export function reviewRows(sections: ChecklistSection[], flags: Record<string, string>): ReviewSection[] {
  const uncertain = (i: ChecklistItem | undefined) => !!i && Object.hasOwn(flags, i.id)
  return sections.filter((s) => s.items.some(uncertain)).map((section) => {
    const rows: ReviewRow[] = []
    section.items.forEach((item, i, all) => {
      if (uncertain(item) || uncertain(all[i - 1]) || uncertain(all[i + 1])) {
        rows.push({ item, uncertain: uncertain(item) })
        return
      }
      const last = rows.at(-1)
      if (last && 'hidden' in last) last.hidden++
      else rows.push({ hidden: 1 })
    })
    return { section, rows }
  })
}
