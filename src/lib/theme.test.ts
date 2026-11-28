import { describe, expect, it } from 'vitest'
import { choiceAfterToggle, resolveTheme } from './theme.svelte'

describe('theme', () => {
  it('follows the system unless a valid choice is stored', () => {
    expect(resolveTheme(null, false)).toBe('light')
    expect(resolveTheme(null, true)).toBe('dark')
    expect(resolveTheme('dark', false)).toBe('dark')
    expect(resolveTheme('light', true)).toBe('light')
    expect(resolveTheme('purple', true)).toBe('dark')
  })
  it('stores a choice only while it differs from the system', () => {
    expect(choiceAfterToggle('light', false)).toBe('dark') // light system, switch to dark: remember
    expect(choiceAfterToggle('dark', false)).toBeNull() // back to the system theme: follow the system again
    expect(choiceAfterToggle('dark', true)).toBe('light')
    expect(choiceAfterToggle('light', true)).toBeNull()
  })
})
