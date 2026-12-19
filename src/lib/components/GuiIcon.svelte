<script lang="ts">
  /**
   * Icons for the two GUI formats, drawn in Lucide's style (24 px grid, 2 px round strokes):
   * "ABC" in a frame for a GUI button, "ABC" alone for screen text / a menu path.
   * Lucide has no such icon; the owner chose this look (docs/ui-guidelines.md, Icons).
   */
  let { framed = false, size = 24, 'aria-hidden': hidden = true }: {
    framed?: boolean
    size?: number | string
    'aria-hidden'?: boolean | 'true'
  } = $props()
</script>

<svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
  stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden={hidden} class="gui-icon">
  {#if framed}<rect x="1.5" y="5" width="21" height="14" rx="3" />{/if}
  <!-- Smaller letters (and strokes) inside the frame. -->
  <g transform={framed ? 'translate(12 12) scale(.6) translate(-12 -12)' : undefined}>
    <path d="M2 16 4.5 8 7 16M3 13.5h3" />
    <path d="M9.5 12H12a2 2 0 0 0 0-4H9.5v8h3a2 2 0 0 0 0-4h-3" />
    <path d="M21.5 9.2a3.2 4 0 1 0 0 5.6" />
  </g>
</svg>
