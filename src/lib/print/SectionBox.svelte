<script lang="ts">
  import type { ChecklistSection, PrintableChecklist } from '../model'
  import Markup from '../components/Markup.svelte'
  import { CHANGE_BAR } from './geometry'
  import { bands } from './bands'

  let { section: s, from = 0, to = s.items.length, showTitle = true, marks }:
    { section: ChecklistSection; from?: number; to?: number; showTitle?: boolean; marks?: PrintableChecklist['marks'] } = $props()

  const shade = $derived(bands(s.items, s.style))
</script>

<div class="box {s.style ?? 'normal'}" style:--change-bar="{CHANGE_BAR}mm">
  {#if showTitle}<div class={['cl-row cl-title', { marked: marks?.sections.includes(s.id) }]}><span><Markup text={s.title} /></span></div>{/if}
  {#each s.items.slice(from, to) as item, j (item.id)}
    <div class={['cl-row', { marked: marks?.items.includes(item.id), shaded: shade[from + j], bullet: item.indent === 1, abort: item.type === 'abort', caution: item.type === 'caution', warning: item.type === 'warning', critical: item.type === 'critical' }]}>
      <span class={['text', { long: /\S{25}/.test(item.text) }]}><Markup text={item.text} /></span>
      {#if item.expected}<span class="value"><Markup text={item.expected} /></span>{/if}
    </div>
  {/each}
</div>

<style>
  .box { border: 0.5pt solid #000; background: #fff; color: #000; font-family: Arial, Helvetica, 'Liberation Sans', sans-serif; font-size: 10pt; line-height: 1.15; overflow-wrap: break-word; } /* Word's 'single' spacing for Arial */
  .box.info { border: 2.25pt solid #00b0f0; }
  .box.green { border: 2.25pt solid #92d050; }
  .box.emergency { border: 2.25pt solid #ff0000; }
  .box.notes { border: none; background: none; }
  .cl-row { display: flex; flex-wrap: nowrap; gap: 1mm; margin: 0; padding: 0 2mm; break-inside: avoid; }
  .cl-title { font-family: 'Arial Black', 'Arial', sans-serif; font-weight: 900; text-transform: uppercase; font-size: 10.5pt; padding-top: 0.3mm; padding-bottom: 0.2mm; }
  .normal .cl-title, .green .cl-title { background: #f2f2f2; }
  .info .cl-title { background: #00b0f0; color: #fff; }
  .emergency .cl-title { background: #ff0000; color: #fff; }
  /* Changed since the previous revision: a black bar just outside the box, over its border. A border, as
     browsers may leave out backgrounds when printing. */
  .marked { position: relative; }
  .marked::after { content: ''; position: absolute; top: 0; bottom: 0; right: 100%; border-left: calc(var(--change-bar) + var(--edge, 0.5pt)) solid #000; }
  .info, .green, .emergency { --edge: 2.25pt; }
  .notes { --edge: 0pt; }
  .shaded { background: #f2f2f2; }
  /* Value keeps its natural width (up to 75 %); the description wraps first, but not inside ordinary
     words: then the value wraps too. Very long words (web addresses) are broken. */
  .text { flex: 1 1000 auto; min-width: min-content; }
  .text.long { min-width: 0; }
  .value { flex: 0 1 auto; text-align: right; max-width: 75%; }
  .emergency .value { font-weight: 700; }
  .bullet .text { position: relative; padding-left: 6mm; }
  .bullet .text::before { content: '•'; position: absolute; left: 1.5mm; }
  .abort { background: #e04403; color: #fff; }
  .critical { color: #c00000; font-weight: 700; }
  .caution { background: #ffff00; color: #000; }
  .warning { background: #ffc7ce; color: #9c0006; font-weight: 700; }
  :global(.box sup) { font-size: 0.65em; line-height: 0; }
</style>
