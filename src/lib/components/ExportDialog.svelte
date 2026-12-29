<script lang="ts">
  import type { Checklist } from '../model'
  import { exportChecklist } from '../store.svelte'
  import ModalDialog from './ModalDialog.svelte'

  /** Asks whether the earlier revisions go into the file. Only needed when there are any. */
  let { open = $bindable(false), checklist: c }: { open: boolean; checklist: Checklist | null } = $props()
  let withHistory = $state(false)
  const n = $derived(c?.history?.length ?? 0)
</script>

<ModalDialog bind:open title={`Export v${c?.revision}`} onopen={() => (withHistory = false)}>
  <p>The file has the current version, v{c?.revision}.{#if c?.draft}{' '}The draft is not included: open it to export it.{/if}</p>
  <label><input type="checkbox" bind:checked={withHistory} />Include {n === 1 ? '1 earlier revision' : `${n} earlier revisions`}</label>
  {#snippet buttons()}
    <button type="button" onclick={() => (open = false)}>Cancel</button>
    <button type="button" class="primary" onclick={() => { open = false; if (c) exportChecklist(c, withHistory ? 'history' : 'current') }}>Export</button>
  {/snippet}
</ModalDialog>

<style>
  label { display: flex; align-items: center; gap: 10px; min-height: 44px; }
  input { width: 20px; height: 20px; min-height: 0; margin: 0; flex: none; accent-color: var(--accent-ink); }
</style>
