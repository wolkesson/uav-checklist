import type { ChecklistItem, SectionStyle } from '../model'

/**
 * Zebra band per item: bullets share the band of the item above them, so a
 * parent and its bullet list read as one shaded block (like the Word original).
 * Returns true for shaded rows. The title counts as
 * a shaded row, so the first item is white; under the red title of an emergency box it is shaded. Notes sections are not striped.
 */
export function bands(items: ChecklistItem[], style?: SectionStyle): boolean[] {
  if (style === 'notes') return items.map(() => false) // reference text: no box, no stripes
  let n = -1
  return items.map((it) => {
    if (it.indent !== 1) n++
    return n % 2 === (style === 'emergency' ? 0 : 1)
  })
}
