import { describe, expect, it } from 'vitest'
import { parseFile, toFile } from './io'
import { isStep, itemType, newChecklist, SCHEMA_VERSION, setIndent, setItemType, type ChecklistItem, type ItemType, type SectionStyle } from './model'
import sample from '../../samples/quadcopter-basic.json'

describe('import/export', () => {
  it('round-trips a checklist', () => {
    const c = newChecklist('Test')
    expect(parseFile(JSON.stringify(toFile({ checklists: [c] }))).checklists).toEqual([c])
  })
  it('accepts the bundled sample', () => {
    expect(parseFile(JSON.stringify(sample)).checklists.length).toBeGreaterThan(0)
  })
  it('rejects non-checklist JSON', () => {
    expect(() => parseFile('{"foo":1}')).toThrow('Not a UAV checklist file')
  })
  it('rejects files from a newer schema', () => {
    const f = { ...toFile({ checklists: [] }), schemaVersion: SCHEMA_VERSION + 1 }
    expect(() => parseFile(JSON.stringify(f))).toThrow(/newer app version/)
  })
})

describe('schema migration', () => {
  it('loads schema v1 files (before print fields existed)', () => {
    const v1 = { kind: 'uav-checklist', schemaVersion: 1, exportedAt: '', checklists: [
      { id: 'a', title: 'Old', revision: 1, updatedAt: '', sections: [{ id: 's', title: 'S', items: [{ id: 'i', kind: 'check', text: 'X' }] }] },
    ] }
    expect(parseFile(JSON.stringify(v1)).checklists[0].title).toBe('Old')
  })
})

describe('schema v2 -> v3 (item type)', () => {
  const v2 = (items: object[]) => JSON.stringify({ kind: 'uav-checklist', schemaVersion: 2, exportedAt: '', checklists: [
    { id: 'a', title: 'T', revision: 1, updatedAt: '', sections: [{ id: 's', title: 'S', items }] },
  ] })
  it('turns level/critical/highlight into one type', () => {
    const [c] = parseFile(v2([
      { id: '1', kind: 'check', text: 'normal' },
      { id: '2', kind: 'check', text: 'bullet', level: 1 },
      { id: '3', kind: 'check', text: 'critical', critical: true },
      { id: '4', kind: 'check', text: 'abort', highlight: 'abort' },
    ])).checklists
    expect(c.sections[0].items.map(itemType)).toEqual(['check', 'check', 'critical', 'abort'])
    expect(c.sections[0].items.map((i) => i.indent)).toEqual([undefined, 1, undefined, undefined])
    expect(c.sections[0].items[1]).not.toHaveProperty('level')
  })
  it('keeps one type when old data had several (abort, then critical), and the indent', () => {
    const [c] = parseFile(v2([
      { id: '1', kind: 'check', text: 'x', level: 1, critical: true, highlight: 'abort' },
      { id: '2', kind: 'check', text: 'y', level: 1, critical: true },
    ])).checklists
    expect(c.sections[0].items.map((i) => i.type)).toEqual(['abort', 'critical'])
    expect(c.sections[0].items.map((i) => i.indent)).toEqual([1, 1])
  })
})

describe('schema v4 -> v5 (green and notes sections, note items)', () => {
  it('loads v4 files; abort rows become notes (no tick box)', () => {
    const v4 = { kind: 'uav-checklist', schemaVersion: 4, exportedAt: '', checklists: [
      { id: 'a', title: 'T', revision: 2, revisionDate: '2025-01-01', status: 'released', updatedAt: '', sections: [
        { id: 's', title: 'S', style: 'info', items: [
          { id: '1', kind: 'check', text: 'x', type: 'abort' },
          { id: '2', kind: 'check', text: 'y', type: 'critical' },
        ] },
      ] },
    ] }
    const [c] = parseFile(JSON.stringify(v4)).checklists
    expect(c.sections[0].style).toBe('info')
    expect(c.sections[0].items.map(itemType)).toEqual(['abort', 'critical'])
    expect(c.sections[0].items[0].kind).toBe('note')
    expect(c.status).toBe('released')
  })
})

describe('schema v5 -> v6 (SVG logos)', () => {
  it('loads v5 files unchanged, PNG logo included', () => {
    const logo = 'data:image/png;base64,iVBORw0KGgo='
    const v5 = { kind: 'uav-checklist', schemaVersion: 5, exportedAt: '', checklists: [
      { id: 'a', title: 'T', revision: 1, status: 'draft', updatedAt: '', logo, sections: [
        { id: 's', title: 'S', items: [{ id: '1', kind: 'check', text: 'x' }] },
      ] },
    ] }
    const { checklists: [c], logo: appLogo } = parseFile(JSON.stringify(v5))
    expect(appLogo).toBe(logo)
    expect(c.sections[0].items[0].text).toBe('x')
  })
})

describe('item types', () => {
  const ALL: ItemType[] = ['check', 'critical', 'note', 'caution', 'warning', 'abort']
  const item = (): ChecklistItem => ({ id: 'i', kind: 'check', text: 'x' })
  it('sets kind and type from one choice and reads it back', () => {
    for (const t of ALL) {
      const i = item()
      setItemType(i, t)
      expect(itemType(i)).toBe(t)
      expect(i.kind).toBe(['note', 'caution', 'warning', 'abort'].includes(t) ? 'note' : 'check')
    }
  })
  it('switching back to Check clears the type and keeps the indent', () => {
    const i = item()
    setIndent(i, true)
    setItemType(i, 'warning')
    setItemType(i, 'check')
    expect(i).toEqual({ ...item(), indent: 1 })
    setIndent(i, false)
    expect(i).toEqual(item())
  })
  it('gives tick boxes to check items only, and nothing in a Notes section', () => {
    const sec = (style?: SectionStyle) => ({ id: 's', title: 'S', style, items: [] })
    expect(ALL.map((t) => { const i = item(); setItemType(i, t); return isStep(sec('green'), i) }))
      .toEqual([true, true, false, false, false, false])
    expect(isStep(sec('notes'), item())).toBe(false)
  })
})

describe('schema v6 -> v7 (indent separate from type, yellow note is Caution)', () => {
  it('turns bullets into indented check items and yellow warnings into cautions', () => {
    const v6 = { kind: 'uav-checklist', schemaVersion: 6, exportedAt: '', checklists: [
      { id: 'a', title: 'T', revision: 1, status: 'draft', updatedAt: '', sections: [{ id: 's', title: 'S', items: [
        { id: '1', kind: 'check', text: 'Monitor' },
        { id: '2', kind: 'check', text: 'Warnings', type: 'bullet' },
        { id: '3', kind: 'note', text: 'Max hold', type: 'warning' },
        { id: '4', kind: 'note', text: 'Abort', type: 'abort' },
        { id: '5', kind: 'check', text: 'Arm', type: 'critical' },
      ] }] },
    ] }
    const [c] = parseFile(JSON.stringify(v6)).checklists
    const items = c.sections[0].items
    expect(items.map(itemType)).toEqual(['check', 'check', 'caution', 'abort', 'critical'])
    expect(items.map((i) => i.indent)).toEqual([undefined, 1, undefined, undefined, undefined])
    expect(items[1]).not.toHaveProperty('type')
  })
})

describe('schema v9 -> v10 (class)', () => {
  it('loads v9 files unchanged and keeps the class in new ones', () => {
    const c = { id: 'a', title: 'T', revision: 1, status: 'draft', updatedAt: '', sections: [] }
    const file = (schemaVersion: number, extra = {}) => JSON.stringify({ kind: 'uav-checklist', schemaVersion, exportedAt: '', checklists: [{ ...c, ...extra }] })
    expect(parseFile(file(9)).checklists).toEqual([c])
    expect(parseFile(file(10, { safetyClass: 'K2' })).checklists[0].safetyClass).toBe('K2')
    expect(() => parseFile(file(10, { safetyClass: 2 }))).toThrow('"safetyClass" must be text')
  })
})
