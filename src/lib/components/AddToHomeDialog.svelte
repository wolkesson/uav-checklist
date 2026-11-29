<script lang="ts">
  import { Share, SquarePlus, X } from '@lucide/svelte'

  /** How to add the app to the iOS / iPadOS home screen (iOS has no install prompt; see install.ts). */
  let { open = $bindable(false) }: { open: boolean } = $props()

  const uid = $props.id()
  let dialog: HTMLDialogElement | undefined = $state()

  $effect(() => {
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    else if (!open && dialog.open) dialog.close()
  })
</script>

<dialog bind:this={dialog} onclose={() => (open = false)} aria-labelledby="{uid}-title">
  <div class="head">
    <h2 id="{uid}-title">Add to Home Screen</h2>
    <button type="button" class="close" aria-label="Close" onclick={() => (open = false)}><X size={20} aria-hidden="true" /></button>
  </div>
  <p class="muted">Then the app opens full screen from its own icon and works offline in the field.</p>
  <ol>
    <li>Tap <span class="key"><Share size={18} aria-hidden="true" />Share</span>: in Safari's toolbar (bottom on iPhone, top on iPad),
      or next to the address in Chrome or Edge.</li>
    <li>Scroll down and tap <span class="key"><SquarePlus size={18} aria-hidden="true" />Add to Home Screen</span>.</li>
    <li>Tap <strong>Add</strong>.</li>
  </ol>
  <div class="actions"><button type="button" class="primary" onclick={() => (open = false)}>OK</button></div>
</dialog>

<style>
  dialog {
    width: min(460px, calc(100vw - 32px)); max-height: min(80vh, 640px); overflow: auto;
    border: 1px solid var(--border); border-radius: 10px; padding: 16px 20px 20px;
    background: var(--bg); color: var(--fg); box-shadow: 0 10px 40px rgba(0, 0, 0, .35);
  }
  dialog::backdrop { background: rgba(0, 0, 0, .45); }
  .head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  h2 { font-size: 1.15rem; margin: 0; text-transform: none; letter-spacing: normal; }
  .close { width: 40px; height: 40px; padding: 0; display: grid; place-items: center; }
  p { margin: 8px 0 0; }
  ol { margin: 14px 0 0; padding-left: 22px; display: grid; gap: 12px; line-height: 1.5; }
  .key {
    display: inline-flex; align-items: center; gap: 4px; padding: 1px 8px; border-radius: 6px;
    border: 1px solid var(--border); background: var(--card); font-weight: 600; white-space: nowrap; vertical-align: 1px;
  }
  .actions { display: flex; justify-content: flex-end; margin-top: 18px; }
  .actions button { min-width: 96px; min-height: 40px; font-weight: 600; }
  button:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
</style>
