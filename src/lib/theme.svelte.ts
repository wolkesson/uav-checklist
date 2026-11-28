/**
 * Light / dark theme. The system setting is the default; the theme switch in the header stores
 * a choice only while it differs from the system, so switching back to the system's theme
 * returns to "follow the system" (and later system changes apply again).
 */
export type Theme = 'light' | 'dark'
const KEY = 'uav-checklist-theme'

/** The theme to show: a stored choice wins, otherwise the system setting. */
export function resolveTheme(stored: string | null, systemDark: boolean): Theme {
  return stored === 'light' || stored === 'dark' ? stored : systemDark ? 'dark' : 'light'
}

/** What to store after switching away from `current`: the new theme, or null to follow the system. */
export function choiceAfterToggle(current: Theme, systemDark: boolean): Theme | null {
  const next: Theme = current === 'dark' ? 'light' : 'dark'
  return next === (systemDark ? 'dark' : 'light') ? null : next
}

// Storage can be unavailable (private mode, blocked site data): the switch still works for the session.
function readChoice(): string | null {
  try { return localStorage.getItem(KEY) } catch { return null }
}
function writeChoice(t: Theme | null) {
  try { if (t) localStorage.setItem(KEY, t); else localStorage.removeItem(KEY) } catch { /* session only */ }
}

const media = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : undefined
let choice = readChoice()

export const theme = $state({ current: resolveTheme(choice, !!media?.matches) })

function apply() {
  theme.current = resolveTheme(choice, !!media?.matches)
  document.documentElement.dataset.theme = theme.current
  // Browser UI (address bar, PWA title bar) follows the header colour.
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme.current === 'dark' ? '#0e0d0b' : '#24221f')
}

export function toggleTheme() {
  choice = choiceAfterToggle(theme.current, !!media?.matches)
  writeChoice(choice as Theme | null)
  apply()
}

/** Call once before mounting the app, so the first paint already has the right colours. */
export function initTheme() {
  apply()
  media?.addEventListener('change', apply)
}
