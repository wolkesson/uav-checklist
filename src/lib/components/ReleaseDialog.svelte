<script lang="ts">
  import { CircleCheck } from '@lucide/svelte'
  import type { Checklist } from '../model'
  import { draftOf } from '../revision'
  import ChangeList from './ChangeList.svelte'
  import ModalDialog from './ModalDialog.svelte'

  /** Releasing a draft: shows what changed since the released revision and takes an optional note. */
  let { open = $bindable(false), checklist: c, onrelease }: {
    open: boolean; checklist: Checklist; onrelease: (note: string) => void
  } = $props()

  const uid = $props.id()
  let note = $state('')
  const draft = $derived(draftOf(c) ?? c)
</script>

<ModalDialog bind:open title={`Release v${draft.revision}?`} onopen={() => (note = '')}>
  {#if draft !== c}
    <p>It replaces v{c.revision}, which stays in the revision list. Changes since v{c.revision}:</p>
    {#if open}<ChangeList from={c} to={draft} label={`Changes since v${c.revision}`} />{/if}
  {/if}
  <label for="{uid}-note">What changed and why (optional)
    <textarea id="{uid}-note" rows="2" bind:value={note}></textarea>
  </label>
  <p class="hint">A released version can't be edited. To change it later, Edit starts a new draft (v{draft.revision + 1}).</p>
  {#snippet buttons()}
    <button type="button" onclick={() => (open = false)}>Cancel</button>
    <button type="button" class="primary" onclick={() => { open = false; onrelease(note) }}><CircleCheck size={18} aria-hidden="true" />Release v{draft.revision}</button>
  {/snippet}
</ModalDialog>

<style>
  label { display: grid; gap: 4px; font-size: .9rem; }
  button { display: inline-flex; align-items: center; gap: 6px; }
</style>
