<script lang="ts">
  import type { Checklist } from '../model'
  import type { FileContent } from '../io'
  import { app, exportChecklists } from '../store.svelte'
  import { findRevision, isDraft, type RevisionRef } from '../revision'
  import { plainText } from '../markup'
  import Markup from './Markup.svelte'
  import ModalDialog from './ModalDialog.svelte'

  /** App menu → Export checklists: which checklists go into the file, and which of their revisions. */
  let { open = $bindable(false), shown }: {
    open: boolean
    /** The checklist and revision open behind the dialog, chosen from the start. */
    shown?: { checklist: Checklist; rev: RevisionRef }
  } = $props()

  const uid = $props.id()
  type Mode = 'current' | 'history' | 'selected'
  let mode = $state<Mode>('current')
  let ticked = $state<Record<string, boolean>>({})
  /** The revision chosen per checklist, for mode 'selected'; the current one if absent. */
  let revisions = $state<Record<string, FileContent>>({})

  function reset() {
    mode = 'current'
    ticked = {}
    revisions = {}
    if (shown) {
      const { checklist: c, rev } = shown
      const r = findRevision(c, rev)
      ticked[c.id] = true
      if (r !== c) revisions[c.id] = r === c.draft ? 'draft' : r.revision || 0
      // Not the current released revision: export what is on the screen, not another one.
      if (r !== c || isDraft(c)) mode = 'selected'
    } else if (app.checklists.length === 1) {
      ticked[app.checklists[0].id] = true
    }
  }

  const options = (c: Checklist): { value: FileContent; label: string }[] => [
    ...(c.draft ? [{ value: 'draft' as const, label: `v${c.draft.revision} (draft)` }] : []),
    { value: 'current', label: `v${c.revision} (${isDraft(c) ? 'draft' : 'current'})` },
    ...(c.history ?? []).map((r) => ({ value: r.revision || 0, label: `v${r.revision} (superseded)` })),
  ]

  // A draft is only exported when chosen by name, so a never released checklist has nothing else to give.
  const available = (c: Checklist) => mode === 'selected' || !isDraft(c)
  const possible = $derived(app.checklists.filter(available))
  const chosen = $derived(possible.filter((c) => ticked[c.id]))
  const all = $derived(possible.length > 0 && chosen.length === possible.length)
  const draftsLeftOut = $derived(mode !== 'selected' && chosen.some((c) => c.draft))

  function tickAll(on: boolean) {
    for (const c of possible) ticked[c.id] = on
  }
  function onExport() {
    open = false
    exportChecklists(chosen.map((checklist) => ({ checklist, what: mode === 'selected' ? revisions[checklist.id] ?? 'current' : mode })))
  }
</script>

{#snippet choice(value: Mode, label: string)}
  <label><input type="radio" name="{uid}-mode" {value} bind:group={mode} />{label}</label>
{/snippet}

<ModalDialog bind:open title="Export checklists" onopen={reset}>
  <fieldset>
    <legend>What to export</legend>
    {@render choice('current', 'Current released version')}
    {@render choice('history', 'Full history (all released versions)')}
    {@render choice('selected', 'A selected revision')}
  </fieldset>
  <fieldset>
    <legend>Checklists</legend>
    {#if app.checklists.length > 1}
      <label class="all">
        <input type="checkbox" checked={all} indeterminate={chosen.length > 0 && !all} disabled={!possible.length}
          onchange={(e) => tickAll(e.currentTarget.checked)} />Select all
      </label>
    {/if}
    <ul>
      {#each app.checklists as c (c.id)}
        <li>
          <label class={{ off: !available(c) }}>
            <input type="checkbox" checked={available(c) && !!ticked[c.id]} disabled={!available(c)} onchange={(e) => (ticked[c.id] = e.currentTarget.checked)} />
            <span class="name"><Markup text={c.title} />
              {#if !available(c)}<span class="note">Never released, only a draft</span>
              {:else if mode === 'current'}<span class="note">v{c.revision}</span>
              {:else if mode === 'history'}<span class="note">{[c, ...(c.history ?? [])].map((r) => `v${r.revision}`).join(', ')}</span>{/if}
            </span>
          </label>
          {#if mode === 'selected' && ticked[c.id]}
            <select aria-label={`Revision of ${plainText(c.title)}`} bind:value={() => revisions[c.id] ?? 'current', (v) => (revisions[c.id] = v)}>
              {#each options(c) as o (o.value)}<option value={o.value}>{o.label}</option>{/each}
            </select>
          {/if}
        </li>
      {/each}
    </ul>
  </fieldset>
  {#if draftsLeftOut || possible.length < app.checklists.length}
    <p class="hint">Drafts are not included. To export one, choose “A selected revision”.</p>
  {/if}
  {#if chosen.length > 1}<p class="hint">The {chosen.length} checklists are saved in one file.</p>{/if}
  {#snippet buttons()}
    <button type="button" onclick={() => (open = false)}>Cancel</button>
    <button type="button" class="primary" disabled={!chosen.length} onclick={onExport}>Export</button>
  {/snippet}
</ModalDialog>

<style>
  fieldset { border: none; margin: 0; padding: 0; min-width: 0; }
  legend { padding: 0; font-weight: 600; }
  label { display: flex; align-items: center; gap: 10px; min-height: 44px; cursor: pointer; }
  input { width: 20px; height: 20px; min-height: 0; margin: 0; flex: none; accent-color: var(--accent-ink); }
  .all { border-bottom: 1px solid var(--border); }
  ul { list-style: none; margin: 0; padding: 0; }
  li { display: flex; flex-wrap: wrap; align-items: center; gap: 0 10px; }
  li label { flex: 1 1 200px; min-width: 0; }
  .off { cursor: default; color: var(--muted); }
  .name { min-width: 0; overflow-wrap: anywhere; }
  .note { display: block; color: var(--muted); font-size: .85rem; }
  select { font: inherit; color: inherit; background: var(--bg); border: 1px solid var(--border); border-radius: 6px; padding: 6px; min-height: 40px; max-width: 100%; }
  select:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
</style>
