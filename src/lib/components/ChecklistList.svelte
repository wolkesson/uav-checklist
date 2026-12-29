<script lang="ts">
  import { Play, Plus, SquarePen, Printer, Share, Trash2 } from '@lucide/svelte'
  import { app, backup, exportChecklist, removeChecklist } from '../store.svelte'
  import type { Checklist } from '../model'
  import { plainText } from '../markup'
  import Markup from './Markup.svelte'
  import IconButton from './IconButton.svelte'
  import ConfirmDialog from './ConfirmDialog.svelte'
  import MenuButton from './MenuButton.svelte'
  import ExportDialog from './ExportDialog.svelte'

  let { onNew, onEdit, onRun, onPrint, importError = '', importNotes = [] }: {
    onNew: () => void; onEdit: (id: string) => void; onRun: (id: string) => void; onPrint: (id: string) => void
    /** Why the last import (from the app menu) failed, if it did. */
    importError?: string
    /** What the last import did. */
    importNotes?: string[]
  } = $props()
  let toDelete = $state<Checklist | null>(null)
  let confirmOpen = $state(false)
  let toExport = $state<Checklist | null>(null)
  let exportOpen = $state(false)
  function onExport(c: Checklist) {
    if (!c.history?.length) return exportChecklist(c)
    toExport = c
    exportOpen = true
  }
  const others = $derived((toDelete?.history?.length ?? 0) + (toDelete?.draft ? 1 : 0))

  const lastBackupText = $derived(backup.last
    ? new Date(backup.last).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
    : 'never')

  function askDelete(c: Checklist) {
    toDelete = c
    confirmOpen = true
  }
</script>

<!-- Title left, a quick New checklist (+) right. Import, back up and the rest are in the app menu (☰). -->
<div class="list-head">
  <h1>Checklists</h1>
  <IconButton icon={Plus} label="New checklist" variant="primary" tipAlign="end" onclick={onNew} />
</div>
{#if importError}<p class="error import-error" role="alert">{importError}</p>{/if}
<!-- Always in the page, so screen readers announce what is put in it. -->
<div role="status">{#if importNotes.length}<p class="import-notes">{importNotes.join('\n')}</p>{/if}</div>

{#if app.checklists.length === 0}
  <p class="muted">No checklists yet. Create one or import a file.</p>
{:else}
  <ul class="cards">
    {#each app.checklists as c (c.id)}
      <li class="card">
        <!-- Tapping the checklist runs it (the only way on narrow screens, where the Run button is hidden). -->
        <button type="button" class="card-main" aria-label={`Run ${plainText(c.title)}`} onclick={() => onRun(c.id)}>
          <strong><Markup text={c.title} /></strong>
          <span class="muted small">{c.aircraft || '—'} · v{c.revision}{#if c.status !== 'released'}{' · '}<span class="draft-tag">Draft</span>{:else if c.draft}{' · '}<span class="draft-tag">Draft v{c.draft.revision}</span>{/if} · {c.sections.reduce((n, s) => n + s.items.length, 0)} items</span>
        </button>
        <div class="actions">
          <span class="run-btn"><IconButton icon={Play} label="Run checklist" variant="primary" onclick={() => onRun(c.id)} /></span>
          <IconButton icon={SquarePen} label="Edit checklist" onclick={() => onEdit(c.id)} />
          <MenuButton label="Checklist actions" items={[
            { label: 'Print or export PDF / Word', icon: Printer, onselect: () => onPrint(c.id) },
            { label: 'Export checklist file', icon: Share, onselect: () => onExport(c) },
            { label: 'Delete checklist', icon: Trash2, danger: true, onselect: () => askDelete(c) },
          ]} />
        </div>
      </li>
    {/each}
  </ul>
{/if}

<!-- Data lives in this browser only (ADR 0001): make backing up easy to find. Import restores a backup. -->
{#if app.checklists.length}
  <div class="backup">
    <p class="muted small">Saved in this browser only. Last backup: {lastBackupText}. Back up and import from the menu.</p>
  </div>
{/if}

<ConfirmDialog
  bind:open={confirmOpen}
  title={`Delete “${toDelete ? plainText(toDelete.title) : ''}”?`}
  message={`${others ? `The checklist and all its ${others + 1} revisions are` : 'The checklist is'} removed from this device and cannot be restored. ${others ? 'Back up all checklists' : 'Export it'} first if you may need it again.`}
  confirmLabel="Delete checklist"
  onconfirm={() => toDelete && removeChecklist(toDelete.id)}
/>

<ExportDialog bind:open={exportOpen} checklist={toExport} />

<style>
  .import-error { white-space: pre-line; overflow-wrap: anywhere; } /* one line per file */
  .import-notes { white-space: pre-line; overflow-wrap: anywhere; margin: 0 0 16px; padding: 10px 14px; border: 1px solid var(--border); border-radius: 8px; background: var(--card); }
  .list-head { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; margin: 4px 0 16px; }
  .list-head h1 { flex: 1; margin: 0; font-size: 1.5rem; letter-spacing: -.01em; }
  .card { flex-wrap: nowrap; padding: 0; }
  .card-main {
    flex: 1; min-width: 0; display: grid; gap: 2px; text-align: left;
    background: none; border: none; border-radius: 8px; padding: 12px; cursor: pointer;
  }
  .card-main:hover { background: color-mix(in srgb, var(--accent) 14%, transparent); }
  .card-main:focus-visible { outline: 2px solid var(--focus); outline-offset: -2px; }
  .card-main strong, .card-main span { overflow-wrap: anywhere; }
  .actions { flex: none; padding-right: 12px; }
  /* Narrow screens: tap the checklist to run it; no separate Run button. */
  @media (max-width: 520px) { .run-btn { display: none; } }
  .backup { margin-top: 16px; }
  .backup p { margin: 0; }
  .draft-tag { color: var(--draft-fg); font-weight: 700; }
</style>
