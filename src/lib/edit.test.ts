import { describe, expect, it } from 'vitest'
import { addItemAfter, blockOf, canMoveItem, isEmptyItem, moveItemBy, moveSectionBy, restore, snapshotOf, UndoStack } from './edit'
import { newChecklist, type ChecklistItem, type ChecklistSection } from './model'

const it_ = (text: string, indent?: 1): ChecklistItem => ({ id: text, kind: 'check', text, expected: '', ...(indent ? { indent } : {}) })
const sec = (id: string, ...items: ChecklistItem[]): ChecklistSection => ({ id, title: id, items })
const texts = (ss: ChecklistSection[]) => ss.map((s) => s.items.map((i) => i.text + (i.indent ? "'" : '')).join('')).join('|')

describe('blockOf', () => {
  it('takes indented rows along with a top-level item', () => {
    expect(blockOf([it_('A'), it_('b', 1), it_('c', 1), it_('D')], 0)).toEqual([0, 3])
    expect(blockOf([it_('A'), it_('b', 1), it_('D')], 1)).toEqual([1, 2])
    expect(blockOf([it_('A'), it_('b', 1), it_('D')], 2)).toEqual([2, 3])
  })
})

describe('moveItemBy', () => {
  it('moves a top-level item over whole groups, with its indented rows', () => {
    const ss = [sec('1', it_('A'), it_('b', 1), it_('C'), it_('d', 1))]
    expect(moveItemBy(ss, 'C', -1)).toBe(true)
    expect(texts(ss)).toBe("Cd'Ab'")
    expect(moveItemBy(ss, 'C', 1)).toBe(true)
    expect(texts(ss)).toBe("Ab'Cd'")
  })
  it('moves an indented row one row', () => {
    const ss = [sec('1', it_('A'), it_('b', 1), it_('c', 1))]
    moveItemBy(ss, 'c', -1)
    expect(texts(ss)).toBe("Ac'b'")
  })
  it('crosses into the previous / next section at the edges', () => {
    const ss = [sec('1', it_('A')), sec('2', it_('B'), it_('c', 1))]
    expect(moveItemBy(ss, 'B', -1)).toBe(true)
    expect(texts(ss)).toBe("ABc'|")
    expect(moveItemBy(ss, 'B', 1)).toBe(true)
    expect(texts(ss)).toBe("A|Bc'")
    expect(moveItemBy(ss, 'B', 1)).toBe(false)
    expect(moveItemBy(ss, 'A', -1)).toBe(false)
  })
})

describe('canMoveItem', () => {
  it('is false only at the very start / end, across sections', () => {
    const ss = [sec('1', it_('A'), it_('b', 1)), sec('2')]
    expect(canMoveItem(ss, 'A', -1)).toBe(false)
    expect(canMoveItem(ss, 'A', 1)).toBe(true) // into the empty section below
    expect(canMoveItem(ss, 'b', -1)).toBe(true)
    ss[0].items = [it_('A')]; ss[1].items = [it_('B')]
    expect(canMoveItem(ss, 'B', 1)).toBe(false)
  })
})

describe('addItemAfter', () => {
  it('adds after a group for a top-level item, indented after an indented row', () => {
    const s = sec('1', it_('A'), it_('b', 1), it_('C'))
    const n = addItemAfter(s, 0)
    expect(s.items.indexOf(n)).toBe(2)
    expect(n.indent).toBeUndefined()
    const m = addItemAfter(s, 1)
    expect(s.items.indexOf(m)).toBe(2)
    expect(m.indent).toBe(1)
    expect(isEmptyItem(m)).toBe(true)
  })
  it('appends when no row is given', () => {
    const s = sec('1', it_('A'))
    expect(s.items.indexOf(addItemAfter(s, -1))).toBe(1)
  })
})

describe('moveSectionBy', () => {
  it('moves sections and stops at the ends', () => {
    const ss = [sec('1'), sec('2')]
    expect(moveSectionBy(ss, '1', -1)).toBe(false)
    expect(moveSectionBy(ss, '1', 1)).toBe(true)
    expect(ss.map((s) => s.id).join('')).toBe('21')
  })
})

describe('undo', () => {
  it('restores the state before a change and skips states equal to the current one', () => {
    const c = newChecklist('T')
    const undo = new UndoStack()
    undo.push(snapshotOf(c))
    c.title = 'Changed'
    c.revisionDatePinned = true
    undo.push(snapshotOf(c)) // e.g. focus without typing
    const s = undo.pop(snapshotOf(c))!
    restore(c, s)
    expect(c.title).toBe('T')
    expect('revisionDatePinned' in c).toBe(false)
    expect(undo.pop(snapshotOf(c))).toBeUndefined()
  })
  it('keeps at most the limit', () => {
    const u = new UndoStack(2)
    u.push('a'); u.push('b'); u.push('c')
    expect(u.size).toBe(2)
  })
})
