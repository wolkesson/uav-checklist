<script lang="ts">
  import { appVersionLabel } from '../buildInfo'

  const label = appVersionLabel()
</script>

<!-- Faded version label, bottom right: text only. Not printed. -->
<span class="version-tag no-print" aria-label={`App version ${label}`}>{label}</span>

<style>
  .version-tag {
    font-family: var(--font-mono);
    position: fixed; z-index: 5;
    right: max(8px, env(safe-area-inset-right, 0px));
    bottom: max(6px, env(safe-area-inset-bottom, 0px));
    font-size: .72rem; color: var(--muted); opacity: .6;
    padding: 2px 4px; pointer-events: none; user-select: none; font-variant-numeric: tabular-nums;
  }
  @media print { .version-tag { display: none; } }
</style>
