<script lang="ts">
  import type { Revision } from '../model'
  import { touch } from '../store.svelte'
  import { isDraft } from '../revision'

  /**
   * Checklist details (⋯ menu → Checklist details): what is not a row of the list. Title, aircraft
   * and description; effectivity and class for print. Read-only for a released revision;
   * drafts and releases are handled in RevisionsDialog.svelte.
   */
  let {
    open = $bindable(false),
    checklist: c,
    onbeforeedit,
    superseded = false,
  }: {
    open: boolean
    checklist: Revision
    /** Called before a change, so it can be undone. */
    onbeforeedit: () => void
    /** An earlier revision, replaced by a later one. */
    superseded?: boolean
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
    {#if locked}<p class="hint">v{c.revision} is {superseded ? 'superseded' : 'released'}, so its details can't be changed. Start or open a draft under <strong>Revisions</strong>.</p>{/if}
    <label>Title <input bind:this={firstInput} bind:value={c.title} disabled={locked} /></label>
    <div class="aircraft">
      <label>Aircraft <input bind:value={c.aircraft} disabled={locked} placeholder="e.g. model / serial" /></label>
      <label>Class <input bind:value={c.safetyClass} disabled={locked} placeholder="e.g. K2" /></label>
    </div>
    <label>Description <textarea bind:value={c.description} disabled={locked} rows="2"></textarea></label>
    <label>Additional footer <input bind:value={c.effectivity} disabled={locked} placeholder="e.g. Effectivity: DJI Mavic 3 App 1.13.9" /></label>

    <p class="hint">The logo is the same for all checklists: <strong>Logo</strong> in the app menu (☰).</p>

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
  .aircraft { display: grid; grid-template-columns: 1fr 5rem; gap: 10px; } /* Class is about three letters long. */
  .aircraft input { min-width: 0; width: 100%; }
  input { min-height: 40px; }
  input:disabled, textarea:disabled { background: var(--card); color: var(--fg); opacity: .75; }
  .hint { margin: 0; color: var(--muted); font-size: .85rem; }
  .buttons { display: flex; justify-content: flex-end; }
  .buttons button { min-height: 40px; padding: 6px 18px; font-weight: 600; }

</style>
