<script lang="ts">
  import type { Checklist, Revision } from '../model'
  import type { RevisionRef } from '../revision'
  import { isDraft } from '../revision'
  import Markup from './Markup.svelte'
  import ModalDialog from './ModalDialog.svelte'

  /** Every revision of a checklist: the draft, the current one and the earlier ones. Choosing one opens it. */
  let { open = $bindable(false), checklist: c, shown, onopen }: {
    open: boolean
    checklist: Checklist
    /** The one open behind the dialog. */
    shown: Revision
    onopen: (rev: RevisionRef) => void
  } = $props()

  const rows = $derived<{ r: Revision; ref: RevisionRef; state: string; tone: string }[]>([
    ...(c.draft ? [{ r: c.draft, ref: 'draft' as const, state: 'Draft', tone: 'draft' }] : []),
    { r: c, ref: undefined, state: isDraft(c) ? 'Draft' : 'Current', tone: isDraft(c) ? 'draft' : 'current' },
    ...(c.history ?? []).map((r) => ({ r, ref: r.revision || 0, state: 'Superseded', tone: 'old' })),
  ])
</script>

<ModalDialog bind:open title="Revisions">
  <ul>
    {#each rows as { r, ref, state, tone } (r)}
      <li>
        <button type="button" aria-current={r === shown} onclick={() => { open = false; onopen(ref) }}>
          <span class="head"><strong>v{r.revision}</strong> <span class={['state', tone]}>{state}</span> <span class="date">{r.revisionDate ?? '—'}</span></span>
          {#if r.changeNote}<span class="note"><Markup text={r.changeNote} /></span>{/if}
        </button>
      </li>
    {/each}
  </ul>
  {#if !c.history?.length}<p class="hint">Earlier released versions are kept here once a new one is released.</p>{/if}
  {#snippet buttons()}
    <button type="button" class="primary" onclick={() => (open = false)}>Close</button>
  {/snippet}
</ModalDialog>

<style>
  ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
  li button { width: 100%; min-height: 44px; display: grid; gap: 4px; text-align: left; padding: 8px 12px; border: 1px solid var(--border); border-radius: 8px; background: none; }
  li button:hover { background: color-mix(in srgb, var(--accent) 14%, transparent); }
  li button[aria-current="true"] { border-color: var(--accent-ink); box-shadow: inset 0 0 0 1px var(--accent-ink); }
  li button:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
  .head { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; }
  .state { font-size: .8rem; font-weight: 700; color: var(--muted); }
  .state.draft { color: var(--draft-fg); }
  .state.current { color: var(--released-fg); }
  .date { margin-left: auto; font-family: var(--font-mono); font-size: .85rem; }
  .note { font-size: .9rem; color: var(--muted); white-space: pre-line; overflow-wrap: anywhere; }
</style>
