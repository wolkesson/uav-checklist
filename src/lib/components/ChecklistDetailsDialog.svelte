<script lang="ts">
  import { CircleCheck, FilePlus, Lock, LockOpen, Pen } from '@lucide/svelte'
  import type { Revision } from '../model'
  import { touch } from '../store.svelte'
  import { isDraft } from '../revision'
  import IconButton from './IconButton.svelte'

  /**
   * Checklist details (⋯ menu → Checklist details): what is not a row of the list. Title, aircraft
   * and description; effectivity and class for print; revision with Release / New draft.
   * Read-only while the checklist is released.
   */
  let {
    open = $bindable(false),
    checklist: c,
    onbeforeedit,
    onEditRevision,
    onRelease,
    onNewDraft,
    superseded = false,
    draftExists = false,
  }: {
    open: boolean
    checklist: Revision
    /** Called before a change, so it can be undone. */
    onbeforeedit: () => void
    onEditRevision: () => void
    onRelease: () => void
    onNewDraft: () => void
    /** An earlier revision, replaced by a later one. */
    superseded?: boolean
    /** A draft is being prepared beside this released revision. */
    draftExists?: boolean
  } = $props()

  const uid = $props.id()
  let dialog: HTMLDialogElement | undefined = $state()
  let firstInput: HTMLInputElement | undefined = $state()
  const locked = $derived(!isDraft(c))

  $effect(() => {
    if (!dialog) return
    if (open && !dialog.open) {
      dialog.showModal()
      firstInput?.focus()
    } else if (!open && dialog.open) {
      dialog.close()
    }
  })
</script>

<dialog bind:this={dialog} onclose={() => (open = false)} aria-labelledby="{uid}-title">
  <div class="body" onfocusin={(e) => { if ((e.target as HTMLElement).matches('input, textarea')) onbeforeedit() }} oninput={() => touch(c)}>
    <h2 id="{uid}-title">Checklist details</h2>
    <label>Title <input bind:this={firstInput} bind:value={c.title} disabled={locked} /></label>
    <div class="aircraft">
      <label>Aircraft <input bind:value={c.aircraft} disabled={locked} placeholder="e.g. model / serial" /></label>
      <label>Class <input bind:value={c.safetyClass} disabled={locked} placeholder="e.g. K2" /></label>
    </div>
    <label>Description <textarea bind:value={c.description} disabled={locked} rows="2"></textarea></label>
    <label>Additional footer <input bind:value={c.effectivity} disabled={locked} placeholder="e.g. Effectivity: DJI Mavic 3 App 1.13.9" /></label>

    <p class="hint">The logo is the same for all checklists: <strong>Logo</strong> in the app menu (☰).</p>

    <div class="label">Revision</div>
    <div class={["rev-line", { released: locked, superseded }]} role="group" aria-label="Revision">
      <span class="badge">
        {#if locked}<Lock size={14} aria-hidden="true" />{superseded ? 'Superseded' : 'Released'}{:else}<LockOpen size={14} aria-hidden="true" />Draft{/if}
      </span>
      <span class="rev-text">v{c.revision} · {c.revisionDate ?? '—'}</span>
      {#if locked}
        <button type="button" class="rev-btn" onclick={onNewDraft}><FilePlus size={18} aria-hidden="true" />{draftExists && !superseded ? 'Edit draft' : 'New draft'}</button>
      {:else}
        <IconButton icon={Pen} label="Edit version and date" tipAlign="end" onclick={onEditRevision} />
        <button type="button" class="rev-btn release" onclick={onRelease}><CircleCheck size={18} aria-hidden="true" />Release</button>
      {/if}
    </div>

    {#if c.changeNote}<p class="hint note">{c.changeNote}</p>{/if}

    <div class="buttons">
      <button type="button" class="primary" onclick={() => (open = false)}>Close</button>
    </div>
  </div>
</dialog>

<style>
  dialog {
    width: min(520px, calc(100vw - 24px)); max-height: calc(100dvh - 24px); border: 1px solid var(--border); border-radius: 10px;
    padding: 18px; background: var(--bg); color: var(--fg); box-shadow: 0 10px 40px rgba(0, 0, 0, .35);
  }
  dialog::backdrop { background: rgba(0, 0, 0, .45); }
  .body { display: grid; gap: 10px; }
  h2 { font-size: 1.15rem; margin: 0; text-transform: none; letter-spacing: normal; }
  label { display: grid; gap: 4px; font-size: .9rem; }
  .label { font-size: .9rem; }
  .aircraft { display: grid; grid-template-columns: 1fr 5rem; gap: 10px; } /* Class is about three letters long. */
  .aircraft input { min-width: 0; width: 100%; }
  input { min-height: 40px; }
  input:disabled, textarea:disabled { background: var(--card); color: var(--fg); opacity: .75; }
  .hint { margin: 0; color: var(--muted); font-size: .85rem; }
  .buttons { display: flex; justify-content: flex-end; }
  .buttons button { min-height: 40px; padding: 6px 18px; font-weight: 600; }

  /* Revision: amber = draft, green = released. */
  .rev-line {
    display: flex; align-items: center; gap: 6px; min-height: 40px; padding: 0 0 0 10px; min-width: 0;
    border: 1px solid var(--draft-border); border-radius: 6px; background: var(--draft-bg);
  }
  .rev-line.released { border-color: var(--released-border); background: var(--released-bg); }
  .rev-line.superseded { border-color: var(--border); background: var(--card); }
  .note { white-space: pre-line; overflow-wrap: anywhere; }
  .badge { display: inline-flex; align-items: center; gap: 4px; font-size: .8rem; font-weight: 700; color: var(--draft-fg); white-space: nowrap; flex: none; }
  .released .badge { color: var(--released-fg); }
  .superseded .badge { color: var(--muted); }
  .rev-text { flex: 1; min-width: 0; font-family: var(--font-mono); font-size: .9rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .rev-btn { display: inline-flex; align-items: center; gap: 6px; min-height: 38px; padding: 6px 10px; white-space: nowrap; flex: none; }
  .rev-btn.release { background: var(--released-solid); border-color: var(--released-solid); color: #fff; font-weight: 600; }
  .rev-line :global(.icon-btn) { min-height: 38px; height: 38px; width: 38px; flex: none; }
  @media (max-width: 420px) { .rev-btn :global(svg) { display: none; } }
</style>
