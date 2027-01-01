<script lang="ts">
  import { CircleCheck, FilePlus, Pen, Trash2 } from '@lucide/svelte'
  import type { Checklist, Revision } from '../model'
  import type { RevisionRef } from '../revision'
  import { isDraft } from '../revision'
  import Markup from './Markup.svelte'
  import ConfirmDialog from './ConfirmDialog.svelte'
  import IconButton from './IconButton.svelte'
  import ModalDialog from './ModalDialog.svelte'

  /**
   * Every revision of a checklist, and all that is done with them: choosing one opens it, a draft is released,
   * corrected or deleted, a new draft starts from any released one, and an earlier one can be deleted.
   */
  let { open = $bindable(false), checklist: c, shown, onopen, ondelete, onrelease, oncorrect, ondeletedraft, onnewdraft }: {
    open: boolean
    checklist: Checklist
    /** The one open behind the dialog. */
    shown: Revision
    onopen: (rev: RevisionRef) => void
    /** Deletes an earlier revision (already confirmed). */
    ondelete: (revision: number) => void
    // These ask first, in a dialog of their own.
    onrelease: () => void
    /** Version and date of the draft. */
    oncorrect: () => void
    ondeletedraft: () => void
    onnewdraft: (from: RevisionRef) => void
  } = $props()

  let deleteOpen = $state(false)
  let toDelete = $state(0)

  const rows = $derived<{ r: Revision; ref: RevisionRef; state: string; tone: string }[]>([
    ...(c.draft ? [{ r: c.draft, ref: 'draft' as const, state: 'Draft', tone: 'draft' }] : []),
    { r: c, ref: undefined, state: isDraft(c) ? 'Draft' : 'Current', tone: isDraft(c) ? 'draft' : 'current' },
    ...(c.history ?? []).map((r) => ({ r, ref: r.revision || 0, state: 'Superseded', tone: 'old' })),
  ])
  /** As wide as the longest version, so that state and date line up as columns. */
  const versionWidth = $derived(Math.max(...rows.map(({ r }) => `v${r.revision}`.length)) + 0.5)
</script>

<ModalDialog bind:open title="Revisions">
  <ul>
    {#each rows as { r, ref, state, tone } (r)}
      <li>
        <button type="button" class="open" aria-current={r === shown} onclick={() => { open = false; onopen(ref) }}>
          <span class="head"><strong style:min-width="{versionWidth}ch">v{r.revision}</strong> <span class={['state', tone]}>{state}</span> <span class="date">{r.revisionDate ?? '—'}</span></span>
          {#if r.changeNote}<span class="note"><Markup text={r.changeNote} /></span>{/if}
        </button>
        <div class="buttons-of">
          {#if isDraft(r)}
            <button type="button" class="text-btn release" onclick={onrelease}><CircleCheck size={18} aria-hidden="true" />Release v{r.revision}</button>
            <IconButton icon={Pen} label="Edit version and date" tipAlign="end" onclick={oncorrect} />
            {#if r !== c}<IconButton icon={Trash2} label={`Delete draft v${r.revision}`} variant="danger" tipAlign="end" onclick={ondeletedraft} />{/if}
          {:else if r === c && !c.draft}
            <button type="button" class="text-btn" onclick={() => onnewdraft(undefined)}><FilePlus size={18} aria-hidden="true" />New draft</button>
          {/if}
          {#if typeof ref === 'number'}
            <IconButton icon={FilePlus} label={`New draft from v${r.revision}`} tipAlign="end" onclick={() => onnewdraft(ref)} />
            <IconButton icon={Trash2} label={`Delete v${r.revision}`} variant="danger" tipAlign="end" onclick={() => { toDelete = ref; deleteOpen = true }} />
          {/if}
        </div>
      </li>
    {/each}
  </ul>
  {#if !c.history?.length}<p class="hint">Earlier released versions are kept here once a new one is released.</p>{/if}
  {#snippet buttons()}
    <button type="button" class="primary" onclick={() => (open = false)}>Close</button>
  {/snippet}
</ModalDialog>

<ConfirmDialog
  bind:open={deleteOpen}
  title={`Delete v${toDelete}?`}
  message={`v${toDelete} is removed from this device and cannot be restored. The other versions are not affected. Export it first if you may need it again.`}
  confirmLabel={`Delete v${toDelete}`}
  onconfirm={() => ondelete(toDelete)}
/>

<style>
  ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
  /* The frame holds the revision and its buttons, also when they wrap to a line of their own. */
  li { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 4px 8px; padding: 4px; border: 1px solid var(--border); border-radius: 8px; }
  li:has(.open[aria-current="true"]) { border-color: var(--accent-ink); box-shadow: inset 0 0 0 1px var(--accent-ink); }
  .buttons-of { display: flex; gap: 8px; } /* they wrap together */
  .buttons-of:not(:has(:global(button))) { display: none; }
  .text-btn { display: inline-flex; align-items: center; gap: 6px; min-height: 40px; white-space: nowrap; }
  .text-btn.release { background: var(--released-solid); border-color: var(--released-solid); color: #fff; font-weight: 600; }
  .text-btn:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
  .open { flex: 1 1 auto; min-width: 0; min-height: 44px; display: grid; gap: 4px; text-align: left; padding: 6px 8px; border: none; border-radius: 5px; background: none; }
  .open:hover { background: color-mix(in srgb, var(--accent) 14%, transparent); }
  .open:focus-visible { outline: 2px solid var(--focus); outline-offset: -2px; }
  .head { display: flex; align-items: center; gap: 8px; }
  /* Wide enough for the longest, "Superseded". */
  .state { min-width: 6.2em; font-size: .8rem; font-weight: 700; color: var(--muted); }
  .state.draft { color: var(--draft-fg); }
  .state.current { color: var(--released-fg); }
  .date { white-space: nowrap; font-family: var(--font-mono); font-size: .85rem; }
  .note { width: 0; min-width: 100%; /* a long note doesn't push the buttons down */ font-size: .9rem; color: var(--muted); white-space: pre-line; overflow-wrap: anywhere; }
</style>
