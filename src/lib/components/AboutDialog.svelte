<script lang="ts">
  import { Copy } from '@lucide/svelte'
  import ModalDialog from './ModalDialog.svelte'
  import { appVersionLabel } from '../buildInfo'

  /** About the app: its version (branch and commit too on previews), to read or copy into a problem report. */
  let { open = $bindable(false) }: { open: boolean } = $props()

  const label = appVersionLabel()
  // Browsers offer the clipboard only on https, localhost and files; elsewhere the version can be selected.
  const canCopy = !!navigator.clipboard
  let status = $state('')

  async function copy() {
    try {
      await navigator.clipboard.writeText(`UAV Checklist ${label}`)
      status = 'Version copied.'
    } catch {
      status = 'Could not copy. Select the version and copy it instead.'
    }
  }
</script>

<ModalDialog bind:open title="About UAV Checklist" onopen={() => (status = '')}>
  <p>Version <span class="version">{label}</span></p>
  <p>Works offline. Your checklists stay on this device.</p>
  <p class="hint">Open source, MIT licence.</p>
  <p class="hint status" role="status">{status}</p>
  {#snippet buttons()}
    {#if canCopy}<button type="button" class="copy" onclick={copy}><Copy size={18} aria-hidden="true" />Copy version</button>{/if}
    <button type="button" class="primary" onclick={() => (open = false)}>Close</button>
  {/snippet}
</ModalDialog>

<style>
  .version { font-family: var(--font-mono); font-variant-numeric: tabular-nums; user-select: all; }
  .status { min-height: 1.5em; }
  .copy { display: inline-flex; align-items: center; gap: 6px; }
</style>
