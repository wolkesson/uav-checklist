<script lang="ts">
  import type { PrintableChecklist } from '../model'
  import Markup from '../components/Markup.svelte'
  import { revisionMark } from '../revision'
  import { LOGO_MAX } from './geometry'
  let { checklist: c, logo }: { checklist: PrintableChecklist; logo?: string } = $props()
  const mark = $derived(revisionMark(c))
</script>

<div class="page-header">
  <div class="logo">{#if logo}<img src={logo} alt="Logo" style:max-width="{LOGO_MAX.width}mm" style:max-height="{LOGO_MAX.height}mm" />{/if}</div>
  <div class="title"><Markup text={c.title} /></div>
  <div class="rev">
    {#if c.safetyClass}<div class="safety-class">{c.safetyClass}</div>{/if}
    <div>{#if mark}<span class="draft">{mark}</span>{' '}{/if}v{c.revision}</div>
  </div>
</div>

<style>
  .page-header { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; height: 100%; gap: 3mm; font-family: Arial, Helvetica, sans-serif; color: #000; }
  .logo img { display: block; }
  .title { font-family: 'Arial Black', Arial, sans-serif; font-weight: 900; font-size: 12pt; text-align: center; }
  .rev { text-align: right; font-size: 10.5pt; line-height: 1.15; white-space: nowrap; }
  .draft { color: #c00000; font-weight: 700; }
  .safety-class { max-width: 40mm; margin-left: auto; font-weight: 700; overflow: hidden; text-overflow: ellipsis; }
</style>
