<script lang="ts">
  import { nextRevision, type Conflict, type ConflictChoice } from '../revision'
  import { plainText } from '../markup'
  import ChangeList from './ChangeList.svelte'
  import ModalDialog from './ModalDialog.svelte'

  /** An imported file has a released version that is also released here, with other content: the user chooses. */
  let open = $state(false)
  let conflict = $state.raw<Conflict | null>(null)
  let settle: ((choice: ConflictChoice | null) => void) | undefined
  const c = $derived(conflict?.checklist)
  const v = $derived(conflict?.theirs.revision)
  const draft = $derived(c ? `draft v${nextRevision(c)}` : '')

  /** Resolves with the choice; rejects if the import is cancelled. */
  export function ask(found: Conflict): Promise<ConflictChoice> {
    conflict = found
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

<ModalDialog bind:open title={`Two versions of v${v ?? ''}: “${c ? plainText(c.title) : ''}”`} onclosed={() => settle?.(null)}>
  {#if conflict && c}
    <p>v{v} is already released here, and v{v} in the file is different. The file's version compared with yours:</p>
    <ChangeList from={conflict.mine} to={conflict.theirs} label="The file's version compared with yours" />
    <p>Your v{v} stays as it is. The file's version can be added as {draft}, to check and release.</p>
    {#if c.revision !== v}<p><strong>v{c.revision} is the current version here.</strong> A draft from the file does not have the changes made after v{v}.</p>{/if}
    {#if c.draft}<p><strong>You already have a draft, v{c.draft.revision}.</strong> Only one can be kept.</p>{/if}
    {#if conflict.fileDraft}<p class="hint">The file also has a draft, v{conflict.fileDraft.revision}. It is not imported if you add the file's v{v} as a draft.</p>{/if}
  {/if}
  {#snippet buttons()}
    <button type="button" onclick={() => settle?.(null)}>Cancel import</button>
    {#if c?.draft}
      <button type="button" class="danger" onclick={() => settle?.('draft')}>Replace my draft</button>
      <button type="button" class="primary" onclick={() => settle?.('keep')}>Keep only mine</button>
    {:else}
      <button type="button" onclick={() => settle?.('keep')}>Keep only mine</button>
      <button type="button" class="primary" onclick={() => settle?.('draft')}>Add as {draft}</button>
    {/if}
  {/snippet}
</ModalDialog>
