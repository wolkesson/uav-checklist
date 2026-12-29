import { describe, expect, it } from 'vitest'
import type { ChecklistItem } from '../model'
import { bands } from './bands'

const items = [0, 1, 0, 0].map((indent, i) => ({ id: String(i), kind: 'check', text: 'x', ...(indent && { indent }) }) as ChecklistItem)

describe('row shading', () => {
  it('starts white under a grey or blue title, and bullets follow their parent', () => {
    for (const style of [undefined, 'normal', 'green', 'info'] as const) expect(bands(items, style)).toEqual([false, false, true, false])
  })
  it('starts grey under the red title of an emergency box', () => expect(bands(items, 'emergency')).toEqual([true, true, false, true]))
  it('leaves notes white', () => expect(bands(items, 'notes')).toEqual([false, false, false, false]))
})
