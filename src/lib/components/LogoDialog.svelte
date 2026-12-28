<script lang="ts">
  import { ImageUp, Trash2 } from '@lucide/svelte'
  import { app, setLogo } from '../store.svelte'
  import { imageFileToLogo } from '../image'
  import { LOGO_MAX } from '../print/geometry'
  import { plainText } from '../markup'
  import ConfirmDialog from './ConfirmDialog.svelte'
  import IconButton from './IconButton.svelte'

  /**
   * The one logo for the printed header of every checklist (app menu → Logo, ADR 0008). While there are
   * several logos to choose from (older data, or an imported file), it asks for one instead.
   */
  let { open = $bindable(false) }: { open: boolean } = $props()

  const uid = $props.id()
  let dialog: HTMLDialogElement | undefined = $state()
  let logoInput: HTMLInputElement | undefined = $state()
  let error = $state('')
  let removeOpen = $state(false)
  /** The chosen option: 'current', 'none' or the number of a logo in app.logoChoices. */
  let picked = $state('')
  // The preview box is the printed logo box (LOGO_MAX) scaled up, so the logo keeps its printed proportions.
  const LOGO_PREVIEW_SCALE = 4 // px per mm
  const box = `width: ${LOGO_MAX.width * LOGO_PREVIEW_SCALE}px; height: ${LOGO_MAX.height * LOGO_PREVIEW_SCALE}px`

  $effect(() => {
    if (!dialog) return
    if (open && !dialog.open) {
      error = ''
      picked = app.logo ? 'current' : ''
      dialog.showModal()
    } else if (!open && dialog.open) {
      dialog.close()
    }
  })

  /** "Quad, Hexa and 3 more" */
  function names(titles: string[]): string {
    const shown = titles.slice(0, 3).map((t) => plainText(t) || '(no title)').join(', ')
    return titles.length > 3 ? `${shown} and ${titles.length - 3} more` : shown
  }

  async function onLogo(e: Event) {
    const input = e.currentTarget as HTMLInputElement
    const file = input.files?.[0]
    error = ''
    if (!file) return
    try {
      setLogo(await imageFileToLogo(file))
    } catch (err) {
      error = (err as Error).message === 'SVG too large'
        ? 'That SVG is larger than 300 kB. Simplify it or use a PNG.'
        : 'Could not read that image. Use SVG, PNG, JPG or GIF.'
    }
    input.value = ''
  }

  function choose(e: SubmitEvent) {
    e.preventDefault()
    if (!picked) { error = 'Choose a logo, or No logo.'; return }
    if (picked === 'current') setLogo(app.logo)
    else if (picked === 'none') setLogo(undefined)
    else setLogo(app.logoChoices?.[Number(picked)]?.logo)
    open = false
  }
</script>

{#snippet option(value: string, label: string, logo?: string)}
  <label class="option">
    <input type="radio" name="{uid}-logo" {value} bind:group={picked} />
    {#if logo}<span class="preview" style={box}><img src={logo} alt="" /></span>{/if}
    <span class="option-label">{label}</span>
  </label>
{/snippet}

<dialog bind:this={dialog} onclose={() => (open = false)} aria-labelledby="{uid}-title">
  {#if app.logoChoices}
    <form class="body" onsubmit={choose}>
      <h2 id="{uid}-title">Choose one logo</h2>
      <p class="hint" id="{uid}-hint">It is printed on every checklist. The logos you don't choose are removed from this device:
        back up all checklists first if you may need them.</p>
      <div class="options" role="radiogroup" aria-labelledby="{uid}-title" aria-describedby="{uid}-hint">
        {#if app.logo}{@render option('current', 'Current logo', app.logo)}{/if}
        {#each app.logoChoices as choice, i (choice.logo)}
          {@render option(String(i), choice.usedBy.length ? `From ${names(choice.usedBy)}` : 'Other logo', choice.logo)}
        {/each}
        {@render option('none', 'No logo')}
      </div>
      {#if error}<p class="error" role="alert">{error}</p>{/if}
      <div class="buttons">
        <button type="button" onclick={() => (open = false)}>Decide later</button>
        <button type="submit" class="primary">Use this logo</button>
      </div>
    </form>
  {:else}
    <div class="body">
      <h2 id="{uid}-title">Logo</h2>
      <p class="hint">Printed on every checklist, and included in exported files.</p>
      <div class="logo-col">
        <span class="label" id="{uid}-logo">Logo (printed header)</span>
        <div class={['logo-drop', { 'has-logo': !!app.logo }]} style={box}>
          <button type="button" class="logo-pick" aria-labelledby="{uid}-logo {uid}-logo-action" onclick={() => logoInput?.click()}>
            {#if app.logo}
              <img src={app.logo} alt="" />
              <span class="logo-hint overlay" id="{uid}-logo-action"><ImageUp size={20} aria-hidden="true" />Click to change</span>
            {:else}
              <span class="logo-hint" id="{uid}-logo-action"><ImageUp size={20} aria-hidden="true" />Click to upload</span>
            {/if}
          </button>
          {#if app.logo}
            <span class="logo-remove">
              <IconButton icon={Trash2} label="Remove logo" variant="danger" tipAlign="end" onclick={() => (removeOpen = true)} />
            </span>
          {/if}
        </div>
        <input bind:this={logoInput} type="file" accept="image/*" hidden onchange={onLogo} />
        {#if error}<p class="error" role="alert">{error}</p>{/if}
      </div>
      <div class="buttons">
        <button type="button" class="primary" onclick={() => (open = false)}>Close</button>
      </div>
    </div>
  {/if}
</dialog>

<ConfirmDialog
  bind:open={removeOpen}
  title="Remove the logo?"
  message="Printouts of all checklists will have no logo. This cannot be undone, but you can upload the logo again."
  confirmLabel="Remove logo"
  onconfirm={() => setLogo(undefined)}
/>

<style>
  dialog {
    width: min(460px, calc(100vw - 24px)); max-height: calc(100dvh - 24px); border: 1px solid var(--border); border-radius: 10px;
    padding: 18px; background: var(--bg); color: var(--fg); box-shadow: 0 10px 40px rgba(0, 0, 0, .35);
  }
  dialog::backdrop { background: rgba(0, 0, 0, .45); }
  .body { display: grid; gap: 12px; }
  h2 { font-size: 1.15rem; margin: 0; text-transform: none; letter-spacing: normal; }
  .hint { margin: 0; color: var(--muted); font-size: .9rem; }
  .label { font-size: .9rem; }
  .error { color: var(--danger); margin: 0; }
  .buttons { display: flex; flex-wrap: wrap; gap: 8px; justify-content: flex-end; }
  .buttons button { min-height: 40px; padding: 6px 18px; font-weight: 600; }

  .options { display: grid; gap: 8px; }
  .option {
    display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; min-height: 44px; padding: 8px 12px;
    border: 1px solid var(--border); border-radius: 8px; cursor: pointer;
  }
  .option:has(input:checked) { border-color: var(--accent-ink); box-shadow: inset 0 0 0 1px var(--accent-ink); }
  .option:focus-within { outline: 2px solid var(--focus); outline-offset: 2px; }
  .option input { width: 20px; height: 20px; min-height: 0; margin: 0; flex: none; accent-color: var(--accent-ink); }
  .option-label { min-width: 0; overflow-wrap: anywhere; font-size: .9rem; }
  .preview { display: flex; align-items: center; flex: none; max-width: 100%; padding: 2px; border-radius: 4px; background: #fff; }
  .preview img { max-width: 100%; max-height: 100%; display: block; }

  .logo-col { display: grid; gap: 4px; justify-items: start; }
  .logo-drop { position: relative; box-sizing: content-box; max-width: 100%; border: 2px dashed var(--border); border-radius: 6px; background: var(--card); }
  .logo-drop.has-logo { border-style: solid; background: #fff; }
  .logo-drop:hover, .logo-drop:focus-within { border-color: var(--accent-ink); }
  .logo-pick {
    position: absolute; inset: 0; width: 100%; height: 100%; min-height: 0; padding: 0; border: 0; border-radius: 4px;
    background: transparent; overflow: hidden; display: flex; align-items: center; justify-content: center;
  }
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
</style>
