import { mount } from 'svelte'
// Fonts are bundled with the app (no CDN, works airgapped; docs/brand.md). Variable weights.
import '@fontsource-variable/inter/wght.css'
import '@fontsource-variable/inter/wght-italic.css'
import '@fontsource-variable/jetbrains-mono/wght.css'
import './fonts-arrows.css' // all four arrows in one design (after the faces above)
import './app.css'
import App from './App.svelte'
import { initTheme } from './lib/theme.svelte'

initTheme()

const app = mount(App, {
  target: document.getElementById('app')!,
})

export default app
