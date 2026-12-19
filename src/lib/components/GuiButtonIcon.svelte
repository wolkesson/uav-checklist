<script lang="ts">
  import GuiIcon from './GuiIcon.svelte'
  /** "ABC" in a frame: the GUI button format (GuiIcon.svelte). */
  let props: { size?: number | string; 'aria-hidden'?: boolean | 'true' } = $props()
</script>

<GuiIcon framed {...props} />
