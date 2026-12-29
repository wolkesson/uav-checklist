<script lang="ts">
  import { useOtherDraft, draftOf, type Merge } from '../revision'
  import { plainText } from '../markup'
  import ChangeList from './ChangeList.svelte'
  import ModalDialog from './ModalDialog.svelte'

  /** An imported file has a draft of a checklist that already has another one here: the user chooses. */
  let open = $state(false)
  let merge = $state.raw<Merge | null>(null)
  let settle: ((m: Merge | null) => void) | undefined
  const mine = $derived(merge && draftOf(merge.checklist))

  /** Resolves with the choice; rejects if the import is cancelled. */
  export function ask(m: Merge): Promise<Merge> {
    merge = m
    open = true
    return new Promise((resolve, reject) => {
      settle = (choice) => {
        settle = undefined
        open = false
        if (choice) resolve(choice)
        else reject(new Error('You cancelled the import.'))
      }
    })
  }
</script>

<ModalDialog bind:open title={`Two drafts of “${mine ? plainText(mine.title) : ''}”`} onclosed={() => settle?.(null)}>
  {#if merge?.otherDraft && mine}
    <p>You have a draft, v{mine.revision}, and so does the file, v{merge.otherDraft.revision}. Only one can be kept. The file's draft compared with yours:</p>
    <ChangeList from={mine} to={merge.otherDraft} label="The file's draft compared with yours" />
    <p class="hint">Released versions are not affected.</p>
  {/if}
  {#snippet buttons()}
    <button type="button" onclick={() => settle?.(null)}>Cancel import</button>
    <button type="button" class="danger" onclick={() => merge && settle?.(useOtherDraft(merge))}>Replace my draft</button>
    <button type="button" class="primary" onclick={() => merge && settle?.({ ...merge, otherDraft: undefined, notes: [...merge.notes, 'your own draft was kept'] })}>Keep my draft</button>
  {/snippet}
</ModalDialog>
