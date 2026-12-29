<script lang="ts">
  import type { Snippet } from 'svelte'

  /** The frame of a dialog: title, content and buttons at the bottom right. Escape closes it. */
  let { open = $bindable(false), title, onopen, onclosed, children, buttons }: {
    open: boolean
    title: string
    /** Called each time before it opens, e.g. to clear its fields. */
    onopen?: () => void
    /** Called each time it has closed, however that happened. */
    onclosed?: () => void
    children: Snippet
    buttons: Snippet
  } = $props()

  const uid = $props.id()
  let dialog: HTMLDialogElement | undefined = $state()

  $effect(() => {
    if (!dialog) return
    if (open && !dialog.open) {
      onopen?.()
      dialog.showModal()
    } else if (!open && dialog.open) {
      dialog.close()
    }
  })
</script>

<dialog bind:this={dialog} onclose={() => { open = false; onclosed?.() }} aria-labelledby="{uid}-title">
  <h2 id="{uid}-title">{title}</h2>
  <div class="content">{@render children()}</div>
  <div class="buttons">{@render buttons()}</div>
</dialog>

<style>
  dialog {
    width: min(520px, calc(100vw - 24px)); max-height: calc(100dvh - 24px); border: 1px solid var(--border); border-radius: 10px;
    padding: 18px; background: var(--bg); color: var(--fg); box-shadow: 0 10px 40px rgba(0, 0, 0, .35);
  }
  dialog::backdrop { background: rgba(0, 0, 0, .45); }
  h2 { font-size: 1.15rem; margin: 0 0 12px; text-transform: none; letter-spacing: normal; overflow-wrap: anywhere; }
  .content { display: grid; gap: 12px; min-width: 0; }
  .content :global(p) { margin: 0; overflow-wrap: anywhere; }
  .content :global(.hint) { color: var(--muted); font-size: .9rem; }
  .buttons { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; margin-top: 16px; }
  .buttons :global(button) { min-height: 40px; padding: 6px 16px; font-weight: 600; }
</style>
