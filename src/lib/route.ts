import type { RevisionRef } from './revision'

// View <-> URL hash, so the browser Back button returns from a checklist view to the list.
// Run and print show the current revision, or with `rev` the draft or an earlier one: #/run/<id>/v3
export type View = { name: 'list' } | { name: 'import' } | { name: 'edit'; id: string } | { name: 'run' | 'print'; id: string; rev?: RevisionRef }

export function parseHash(hash: string): View {
  // Reviewing Word files; the files themselves are only in memory (wordImport.svelte.ts).
  if (hash === '#/import') return { name: 'import' }
  const m = /^#\/(edit|run|print)\/([^/]+)(?:\/(draft|v\d+))?$/.exec(hash)
  if (!m) return { name: 'list' }
  const name = m[1] as 'edit' | 'run' | 'print'
  const id = decodeURIComponent(m[2])
  if (name === 'edit' || !m[3]) return { name, id }
  return { name, id, rev: m[3] === 'draft' ? 'draft' : Number(m[3].slice(1)) }
}

export function formatHash(v: View): string {
  if (v.name === 'import') return '#/import'
  if (v.name === 'list') return ''
  const rev = v.name === 'edit' || v.rev === undefined ? '' : v.rev === 'draft' ? '/draft' : `/v${v.rev}`
  return `#/${v.name}/${encodeURIComponent(v.id)}${rev}`
}
