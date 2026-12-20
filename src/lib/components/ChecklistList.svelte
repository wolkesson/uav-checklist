<script lang="ts">
  import { DatabaseBackup, Play, Plus, SquarePen, Printer, Share, Trash2, Upload } from '@lucide/svelte'
  import { app, backup, backUpAll, removeChecklist, importChecklists } from '../store.svelte'
  import { download, parseFile, safeFilename } from '../io'
  import type { Checklist } from '../model'
  import { plainText } from '../markup'
  import Markup from './Markup.svelte'
  import IconButton from './IconButton.svelte'
  import ConfirmDialog from './ConfirmDialog.svelte'
  import MenuButton from './MenuButton.svelte'

  let { onNew, onEdit, onRun, onPrint }:
    { onNew: () => void; onEdit: (id: string) => void; onRun: (id: string) => void; onPrint: (id: string) => void } = $props()
  let error = $state('')
  let toDelete = $state<Checklist | null>(null)
  let confirmOpen = $state(false)

  async function onImport(e: Event) {
    const input = e.currentTarget as HTMLInputElement
    error = ''
    try {
      for (const f of input.files ?? []) importChecklists(parseFile(await f.text()))
    } catch (err) {
      error = (err as Error).message
    }
    input.value = ''
  }

  const lastBackupText = $derived(backup.last
    ? new Date(backup.last).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
    : 'never')

  function askDelete(c: Checklist) {
    toDelete = c
    confirmOpen = true
  }
</script>

<!-- Title left, actions right (docs/brand.md). Back up all is under the list. -->
<div class="list-head">
  <h1>Checklists</h1>
  <div class="head-actions">
    <label class="button icon-text">
      <Upload size={20} aria-hidden="true" />Import
      <input type="file" accept=".json,application/json" multiple hidden onchange={onImport} />
    </label>
    <button class="primary icon-text" onclick={onNew}><Plus size={20} aria-hidden="true" />New checklist</button>
  </div>
</div>
{#if error}<p class="error" role="alert">{error}</p>{/if}

{#if app.checklists.length === 0}
  <p class="muted">No checklists yet. Create one or import a file.</p>
{:else}
  <ul class="cards">
    {#each app.checklists as c (c.id)}
      <li class="card">
        <!-- Tapping the checklist runs it (the only way on narrow screens, where the Run button is hidden). -->
        <button type="button" class="card-main" aria-label={`Run ${plainText(c.title)}`} onclick={() => onRun(c.id)}>
          <strong><Markup text={c.title} /></strong>
          <span class="muted small">{c.aircraft || '—'} · v{c.revision}{#if c.status !== 'released'} · <span class="draft-tag">Draft</span>{/if} · {c.sections.reduce((n, s) => n + s.items.length, 0)} items</span>
        </button>
        <div class="actions">
          <span class="run-btn"><IconButton icon={Play} label="Run checklist" variant="primary" onclick={() => onRun(c.id)} /></span>
          <IconButton icon={SquarePen} label="Edit checklist" onclick={() => onEdit(c.id)} />
          <MenuButton label="Checklist actions" items={[
            { label: 'Print or export PDF / Word', icon: Printer, onselect: () => onPrint(c.id) },
            { label: 'Export checklist file', icon: Share, onselect: () => download([c], safeFilename(c.title)) },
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
    <p class="muted small">Saved in this browser only. Last backup: {lastBackupText}. Import restores a backup.</p>
    <button class="icon-text" onclick={backUpAll}><DatabaseBackup size={20} aria-hidden="true" />Back up all</button>
  </div>
{/if}

<ConfirmDialog
  bind:open={confirmOpen}
  title={`Delete “${toDelete ? plainText(toDelete.title) : ''}”?`}
  message="The checklist is removed from this device and cannot be restored. Export it first if you may need it again."
  confirmLabel="Delete checklist"
  onconfirm={() => toDelete && removeChecklist(toDelete.id)}
/>

<style>
  .list-head { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; margin: 4px 0 16px; }
  .list-head h1 { flex: 1; margin: 0; font-size: 1.5rem; letter-spacing: -.01em; }
  .head-actions { display: flex; gap: 8px; }
  .icon-text { display: inline-flex; align-items: center; gap: 8px; min-height: 40px; padding: 0 16px; font-weight: 600; border-radius: 8px; }
  .button.icon-text:focus-within { outline: 2px solid var(--focus); outline-offset: 2px; }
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
  .backup { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 12px; margin-top: 16px; }
  .backup p { margin: 0; }
  .draft-tag { color: var(--draft-fg); font-weight: 700; }
</style>
