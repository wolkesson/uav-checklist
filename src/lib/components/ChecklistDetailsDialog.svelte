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
  let closeButton: HTMLButtonElement | undefined = $state()
  const locked = $derived(!isDraft(c))

  /** Where the tip that says why nothing can be changed is shown, if it is: a CSS position. */
  let tipAt = $state('')
  /** Shown on an attempt to change a locked field: a click or tap in it, typing or pasting. Reading and copying don't count. */
  function onAttempt(e: Event) {
    const field = e.target as HTMLElement
    if (!locked || !field.matches('input, textarea')) return
    if (e instanceof KeyboardEvent && (e.ctrlKey || e.metaKey || e.altKey || !(e.key.length === 1 || ['Backspace', 'Delete', 'Enter'].includes(e.key)))) return
    // Under the field, or above it in the lower half, so it never covers Close or leaves the dialog.
    const height = (e.currentTarget as HTMLElement).offsetHeight
    const below = field.offsetTop + field.offsetHeight / 2 < height / 2
    tipAt = below ? `top: ${field.offsetTop + field.offsetHeight + 6}px` : `bottom: ${height - field.offsetTop + 6}px`
  }

  $effect(() => {
    if (!dialog) return
    if (open && !dialog.open) {
      dialog.showModal()
      // Locked: nothing to type, so start at Close.
      if (locked) closeButton?.focus()
      else firstInput?.focus()
    } else if (!open && dialog.open) {
      dialog.close()
    }
  })
</script>

<dialog bind:this={dialog} onclose={() => { open = false; tipAt = '' }} aria-labelledby="{uid}-title">
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div class="body" onclick={onAttempt} onkeydown={onAttempt} onpaste={onAttempt} onfocusout={() => (tipAt = '')}
    onfocusin={(e) => { if (!locked && (e.target as HTMLElement).matches('input, textarea')) onbeforeedit() }} oninput={() => touch(c)}>
    <h2 id="{uid}-title">Checklist details</h2>
    <label>Title <input bind:this={firstInput} bind:value={c.title} readonly={locked} /></label>
    <div class="aircraft">
      <label>Aircraft <input bind:value={c.aircraft} readonly={locked} placeholder="e.g. model / serial" /></label>
      <label>Class <input bind:value={c.safetyClass} readonly={locked} placeholder="e.g. K2" /></label>
    </div>
    <label>Description <textarea bind:value={c.description} readonly={locked} rows="2"></textarea></label>
    <label>Additional footer <input bind:value={c.effectivity} readonly={locked} placeholder="e.g. Effectivity: DJI Mavic 3 App 1.13.9" /></label>

    <!-- Always in the page, so screen readers announce what is put in it. -->
    <div role="status" class="tip-region">
      {#if tipAt}<div class="tip" style={tipAt}>v{c.revision} is {superseded ? 'superseded' : 'released'}, so its details can't be changed. Start or open a draft under <strong>Revisions</strong>.</div>{/if}
    </div>

    <div class="buttons">
      <button type="button" class="primary" bind:this={closeButton} onclick={() => (open = false)}>Close</button>
    </div>
  </div>
</dialog>

<style>
  dialog {
    width: min(520px, calc(100vw - 24px)); max-height: calc(100dvh - 24px); border: 1px solid var(--border); border-radius: 10px;
    padding: 18px; background: var(--bg); color: var(--fg); box-shadow: 0 10px 40px rgba(0, 0, 0, .35);
  }
  dialog::backdrop { background: rgba(0, 0, 0, .45); }
  .body { position: relative; display: grid; gap: 10px; }
  h2 { font-size: 1.15rem; margin: 0; text-transform: none; letter-spacing: normal; }
  label { display: grid; gap: 4px; font-size: .9rem; }
  .aircraft { display: grid; grid-template-columns: 1fr 5rem; gap: 10px; } /* Class is about three letters long. */
  .aircraft input { min-width: 0; width: 100%; }
  input { min-height: 40px; }
  input:read-only, textarea:read-only { background: var(--card); color: var(--fg); opacity: .75; cursor: default; }
  .tip-region { display: contents; }
  .tip {
    position: absolute; left: 0; right: 0; z-index: 20; pointer-events: none; padding: 8px 10px; border-radius: 5px;
    background: var(--tip-bg); color: var(--tip-fg); font-size: .85rem; line-height: 1.35;
  }
  .buttons { display: flex; justify-content: flex-end; }
  .buttons button { min-height: 40px; padding: 6px 18px; font-weight: 600; }

</style>
