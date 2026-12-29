<script lang="ts">
  import type { Checklist } from '../model'
  import Markup from '../components/Markup.svelte'
  import { LOGO_MAX } from './geometry'
  import { isDraft, revisionText } from '../revision'
  let { checklist: c, logo }: { checklist: Checklist; logo?: string } = $props()
</script>

<div class="page-header">
  <div class="logo">{#if logo}<img src={logo} alt="Logo" style:max-width="{LOGO_MAX.width}mm" style:max-height="{LOGO_MAX.height}mm" />{/if}</div>
  <div class="title"><Markup text={c.title} /></div>
  <div class="rev">
    {#if c.safetyClass}<div class="safety-class">{c.safetyClass}</div>{/if}
    <div>{#if isDraft(c)}<span class="draft">DRAFT</span>{' '}{/if}{revisionText(c)}</div>
  </div>
</div>

<style>
  .draft { color: #c00000; font-weight: 700; }
  /* One line each, so both fit in the header; a long title wraps instead. */
  .rev { white-space: nowrap; line-height: 1.15; }
  .safety-class { max-width: 40mm; margin-left: auto; font-weight: 700; overflow: hidden; text-overflow: ellipsis; }
  .page-header { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; height: 100%; gap: 3mm; font-family: Arial, Helvetica, sans-serif; color: #000; }
  .logo img { display: block; }
  .title { font-family: 'Arial Black', Arial, sans-serif; font-weight: 900; font-size: 12pt; text-align: center; }
  .rev { text-align: right; font-size: 10.5pt; }
</style>
