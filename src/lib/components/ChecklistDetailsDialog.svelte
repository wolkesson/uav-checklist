<script lang="ts">
  import { CircleCheck, FilePlus, ImageUp, Lock, LockOpen, Pen, Trash2 } from '@lucide/svelte'
  import type { Checklist } from '../model'
  import { touch } from '../store.svelte'
  import { imageFileToLogo } from '../image'
  import { LOGO_MAX } from '../print/geometry'
  import { isDraft } from '../revision'
  import IconButton from './IconButton.svelte'

  /**
   * Checklist details (⋯ menu → Checklist details): what is not a row of the list. Title, aircraft
   * and description; effectivity and logo for print; revision with Release / New draft.
   * Read-only while the checklist is released.
   */
  let {
    open = $bindable(false),
    checklist: c,
    onbeforeedit,
    onEditRevision,
    onRelease,
    onNewDraft,
  }: {
    open: boolean
    checklist: Checklist
    /** Called before a change, so it can be undone. */
    onbeforeedit: () => void
    onEditRevision: () => void
    onRelease: () => void
    onNewDraft: () => void
  } = $props()

  const uid = $props.id()
  let dialog: HTMLDialogElement | undefined = $state()
  let firstInput: HTMLInputElement | undefined = $state()
  let logoInput: HTMLInputElement | undefined = $state()
  let logoError = $state('')
  const locked = $derived(!isDraft(c))
  // The preview box is the printed logo box (LOGO_MAX) scaled up, so the logo keeps its printed proportions.
  const LOGO_PREVIEW_SCALE = 4 // px per mm

  $effect(() => {
    if (!dialog) return
    if (open && !dialog.open) {
      logoError = ''
      dialog.showModal()
      firstInput?.focus()
    } else if (!open && dialog.open) {
      dialog.close()
    }
  })

  async function onLogo(e: Event) {
    const input = e.currentTarget as HTMLInputElement
    const file = input.files?.[0]
    logoError = ''
    if (!file) return
    try {
      const logo = await imageFileToLogo(file)
      onbeforeedit()
      c.logo = logo
      touch(c)
    } catch (err) {
      logoError = (err as Error).message === 'SVG too large'
        ? 'That SVG is larger than 300 kB. Simplify it or use a PNG.'
        : 'Could not read that image. Use SVG, PNG, JPG or GIF.'
    }
    input.value = ''
  }
</script>

<dialog bind:this={dialog} onclose={() => (open = false)} aria-labelledby="{uid}-title">
  <div class="body" onfocusin={(e) => { if ((e.target as HTMLElement).matches('input, textarea')) onbeforeedit() }} oninput={() => touch(c)}>
    <h2 id="{uid}-title">Checklist details</h2>
    <label>Title <input bind:this={firstInput} bind:value={c.title} disabled={locked} /></label>
    <label>Aircraft <input bind:value={c.aircraft} disabled={locked} placeholder="e.g. model / serial" /></label>
    <label>Description <textarea bind:value={c.description} disabled={locked} rows="2"></textarea></label>
    <label>Effectivity (printed footer) <input bind:value={c.effectivity} disabled={locked} placeholder="e.g. Effectivity: DJI Mavic 3 App 1.13.9" /></label>

    <div class="logo-col">
      <span class="label" id="{uid}-logo">Logo (printed header)</span>
      <div class="logo-drop" class:has-logo={!!c.logo}
        style:width="{LOGO_MAX.width * LOGO_PREVIEW_SCALE}px" style:height="{LOGO_MAX.height * LOGO_PREVIEW_SCALE}px">
        <button type="button" class="logo-pick" disabled={locked} aria-labelledby="{uid}-logo {uid}-logo-action" onclick={() => logoInput?.click()}>
          {#if c.logo}
            <img src={c.logo} alt="" />
            <span class="logo-hint overlay" id="{uid}-logo-action"><ImageUp size={20} aria-hidden="true" />Click to change</span>
          {:else}
            <span class="logo-hint" id="{uid}-logo-action">{#if locked}No logo{:else}<ImageUp size={20} aria-hidden="true" />Click to upload{/if}</span>
          {/if}
        </button>
        {#if c.logo && !locked}
          <span class="logo-remove">
            <IconButton icon={Trash2} label="Remove logo" variant="danger" tipAlign="end" onclick={() => { onbeforeedit(); c.logo = undefined; touch(c) }} />
          </span>
        {/if}
      </div>
      <input bind:this={logoInput} type="file" accept="image/*" hidden onchange={onLogo} />
      {#if logoError}<p class="error" role="alert">{logoError}</p>{/if}
    </div>

    <div class="label">Revision</div>
    <div class="rev-line" class:released={locked} role="group" aria-label="Revision">
      <span class="badge">
        {#if locked}<Lock size={14} aria-hidden="true" />Released{:else}<LockOpen size={14} aria-hidden="true" />Draft{/if}
      </span>
      <span class="rev-text">v{c.revision} · {c.revisionDate ?? '—'}</span>
      {#if locked}
        <button type="button" class="rev-btn" onclick={onNewDraft}><FilePlus size={18} aria-hidden="true" />New draft</button>
      {:else}
        <IconButton icon={Pen} label="Edit version and date" tipAlign="end" onclick={onEditRevision} />
        <button type="button" class="rev-btn release" onclick={onRelease}><CircleCheck size={18} aria-hidden="true" />Release</button>
      {/if}
    </div>
    <p class="muted small">Formatting in any text: <code>*italic*</code>, <code>**bold**</code>, <code>__underline__</code>,
      a button <code>[Land]</code>, screen text <code>{'{'}Settings{'}'}</code>, a menu path <code>[Maps &gt; Elevation Database &gt; Download]</code>.
      A row's text and value are edited as you see them: the buttons under the text and Ctrl+B / I / U, Ctrl+K (button) and Ctrl+Shift+K (menu path: put the cursor anywhere in <code>Maps &gt; Download</code>) apply them, and show which are on at the cursor.</p>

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
  input { min-height: 40px; }
  input:disabled, textarea:disabled { background: var(--card); color: var(--fg); opacity: .75; }
  .error { color: var(--danger); margin: 0; }
  code { font-size: .85em; }
  .buttons { display: flex; justify-content: flex-end; }
  .buttons button { min-height: 40px; padding: 6px 18px; font-weight: 600; }

  .logo-col { display: grid; gap: 4px; justify-items: start; }
  .logo-drop { position: relative; box-sizing: content-box; max-width: 100%; border: 2px dashed var(--border); border-radius: 6px; background: var(--card); }
  .logo-drop.has-logo { border-style: solid; background: #fff; }
  .logo-drop:hover, .logo-drop:focus-within { border-color: var(--accent-ink); }
  .logo-drop:has(.logo-pick:disabled) { border-color: var(--border); }
  .logo-pick {
    position: absolute; inset: 0; width: 100%; height: 100%; min-height: 0; padding: 0; border: 0; border-radius: 4px;
    background: transparent; overflow: hidden; display: flex; align-items: center; justify-content: center;
  }
  .logo-pick:disabled { cursor: default; }
  .has-logo .logo-pick { justify-content: flex-start; } /* left-aligned, as in the printed header */
  .logo-pick:focus-visible { outline: 3px solid var(--focus); outline-offset: 4px; }
  .logo-pick img { max-width: 100%; max-height: 100%; display: block; }
  .logo-hint { display: inline-flex; align-items: center; gap: 6px; color: var(--muted); }
  .logo-hint.overlay {
    position: absolute; inset: 0; padding-left: 10px; justify-content: flex-start; background: rgb(36 34 31 / .78); color: #fff;
    opacity: 0; transition: opacity .15s;
  }
  .logo-remove { position: absolute; top: 50%; right: 5px; transform: translateY(-50%); opacity: 0; transition: opacity .15s; }
  .logo-drop:hover .overlay, .logo-drop:focus-within .overlay,
  .logo-drop:hover .logo-remove, .logo-drop:focus-within .logo-remove { opacity: 1; }
  @media (hover: none) { .logo-remove { opacity: 1; } }
  @media (prefers-reduced-motion: reduce) { .logo-hint.overlay, .logo-remove { transition: none; } }

  /* Revision: amber = draft, green = released. */
  .rev-line {
    display: flex; align-items: center; gap: 6px; min-height: 40px; padding: 0 0 0 10px; min-width: 0;
    border: 1px solid var(--draft-border); border-radius: 6px; background: var(--draft-bg);
  }
  .rev-line.released { border-color: var(--released-border); background: var(--released-bg); }
  .badge { display: inline-flex; align-items: center; gap: 4px; font-size: .8rem; font-weight: 700; color: var(--draft-fg); white-space: nowrap; flex: none; }
  .released .badge { color: var(--released-fg); }
  .rev-text { flex: 1; min-width: 0; font-family: var(--font-mono); font-size: .9rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .rev-btn { display: inline-flex; align-items: center; gap: 6px; min-height: 38px; padding: 6px 10px; white-space: nowrap; flex: none; }
  .rev-btn.release { background: var(--released-solid); border-color: var(--released-solid); color: #fff; font-weight: 600; }
  .rev-line :global(.icon-btn) { min-height: 38px; height: 38px; width: 38px; flex: none; }
  @media (max-width: 420px) { .rev-btn :global(svg) { display: none; } }
</style>
