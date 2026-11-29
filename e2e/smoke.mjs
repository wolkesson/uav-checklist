#!/usr/bin/env node
// Browser smoke test of the production build, run with the production
// Content-Security-Policy from public/_headers applied (the local preview server
// does not send it, Cloudflare does). Usage: npm run e2e  (builds first)
import { chromium, devices } from 'playwright'
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'

const PORT = 4179
const BASE = `http://127.0.0.1:${PORT}/`
const csp = readFileSync(new URL('../public/_headers', import.meta.url), 'utf8')
  .match(/Content-Security-Policy:\s*(.+)/)[1].trim()
// 2x1 px PNG: a generated test logo, so no real logo is ever needed in the repo.
// Generated test SVG logo (viewBox only, plus a script and an event handler that must be removed).
const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 50" onload="alert(1)"><script>alert(2)</script><rect width="200" height="50" fill="#1f6feb"/><circle cx="25" cy="25" r="18" fill="#ffc72c"/></svg>')
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAAEUlEQVR4nGP4z8DwnwEIGAEAHPAD/dK8i6IAAAAASUVORK5CYII=', 'base64')

const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--host', '127.0.0.1', '--strictPort'], {
  stdio: 'ignore', shell: process.platform === 'win32',
})
const fail = (msg) => { console.error('FAIL:', msg); process.exitCode = 1 }

try {
  for (let i = 0; i < 40; i++) {
    try { if ((await fetch(BASE)).ok) break } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 250))
  }
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {})
  // Reduced motion: rows move instantly instead of sliding, so positions are stable to measure.
  const ctx = await browser.newContext({ acceptDownloads: true, reducedMotion: 'reduce' })
  await ctx.route(`${BASE}**`, async (route) => {
    const r = await route.fetch()
    await route.fulfill({ response: r, headers: { ...r.headers(), 'content-security-policy': csp } })
  })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  // The previews test simulates GitHub being unreachable; that failed request is expected.
  page.on('console', (m) => m.type() === 'error' && !m.location()?.url?.includes('api.github.com') && errors.push(m.text()))

  await page.goto(BASE)

  // Bundled fonts (no CDN) load under the production CSP: Inter for text, JetBrains Mono for values.
  const fontsOk = await page.evaluate(async () => {
    await document.fonts.ready
    await Promise.all([document.fonts.load('16px "Inter Variable"'), document.fonts.load('16px "JetBrains Mono Variable"')])
    return document.fonts.check('16px "Inter Variable"') && document.fonts.check('16px "JetBrains Mono Variable"')
  })
  if (!fontsOk) fail('bundled fonts (Inter, JetBrains Mono) did not load')

  // Version label, bottom right: starts with the app version from package.json.
  const version = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version
  const tag = page.locator('.version-tag')
  if (!(await tag.isVisible()) || !(await tag.textContent()).startsWith(`v${version}`)) fail(`version label missing or wrong: ${await tag.textContent()}`)

  // Tapping the version 10 times lists the previews (GitHub answer simulated; the production CSP must allow it).
  let githubAnswer = 'ok'
  await ctx.route('https://api.github.com/**', (route) => githubAnswer === 'ok'
    ? route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([
        { number: 99, title: 'Test PR', html_url: 'https://github.com/x/pull/99', head: { ref: 'feat/test-thing' } }]) })
    : route.abort())
  for (let i = 0; i < 10; i++) await tag.click()
  const previews = page.getByRole('dialog', { name: 'Available versions' })
  await previews.getByRole('link', { name: /#99 Test PR/ }).waitFor({ timeout: 5000 }).catch(() => fail('previews list did not show the open pull request'))
  if ((await previews.getByRole('link', { name: /#99 Test PR/ }).getAttribute('href')) !== 'https://feat-test-thing-uav-checklist.henrik-wolkesson.workers.dev') fail('wrong preview address')
  await previews.getByRole('button', { name: 'Close' }).click()
  githubAnswer = 'offline'
  for (let i = 0; i < 10; i++) await tag.click()
  await previews.getByRole('alert').waitFor({ timeout: 5000 }).catch(() => fail('no message when GitHub cannot be reached'))
  await page.keyboard.press('Escape')

  // Checklist list: Run and Edit buttons, the rest in a ⋯ menu; tapping the checklist runs it;
  // delete (from the menu) asks for confirmation.
  const card = page.locator('.card').first()
  for (const name of ['Run checklist', 'Edit checklist', 'Checklist actions']) {
    if (!(await card.getByRole('button', { name, exact: true }).count())) fail(`list button "${name}" missing`)
  }
  await card.getByRole('button', { name: 'Checklist actions' }).click()
  for (const name of ['Print or export PDF / Word', 'Export checklist file', 'Delete checklist']) {
    if (!(await page.getByRole('menuitem', { name }).count())) fail(`list menu item "${name}" missing`)
  }
  await page.keyboard.press('Escape')
  await card.locator('.card-main').click()
  await page.locator('.progress').waitFor({ timeout: 3000 }).catch(() => fail('tapping a checklist did not run it'))
  await page.getByRole('button', { name: 'Back to checklists' }).click()
  const openDelete = async () => {
    await page.locator('.card').first().getByRole('button', { name: 'Checklist actions' }).click()
    await page.getByRole('menuitem', { name: 'Delete checklist' }).click()
  }
  const before = await page.locator('.card').count()
  await openDelete()
  const dialog = page.getByRole('dialog')
  await dialog.waitFor({ timeout: 3000 }).catch(() => fail('delete did not open a confirmation dialog'))
  if (!(await dialog.getByRole('button', { name: 'Cancel' }).evaluate((b) => b === document.activeElement))) fail('Cancel is not focused in the delete dialog')
  await page.keyboard.press('Escape')
  if ((await page.locator('.card').count()) !== before) fail('Escape in the delete dialog removed the checklist')
  await openDelete()
  await dialog.getByRole('button', { name: 'Delete checklist' }).click()
  if ((await page.locator('.card').count()) !== before - 1) fail('confirming delete did not remove the checklist')

  await page.getByRole('button', { name: 'New checklist' }).click()
  await page.getByLabel('Title', { exact: true }).fill('Smoke test')
  if (!(await page.getByRole('button', { name: 'Logo Click to upload' }).count())) fail('logo upload area missing')
  await page.locator('input[type=file][accept="image/*"]').setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: PNG })
  await page.locator('.logo-pick img').waitFor({ timeout: 5000 }).catch(() => fail('logo upload did not show the logo'))
  if (!(await page.getByRole('button', { name: 'Logo Click to change' }).count())) fail('logo area does not offer to change the logo')
  // Remove logo sits inside the preview area and appears on hover.
  const remove = page.locator('.logo-drop').getByRole('button', { name: 'Remove logo' })
  if (!(await remove.count())) fail('Remove logo is not inside the logo area')
  await page.locator('.logo-drop').hover()
  await remove.click({ timeout: 3000 }).catch(() => fail('Remove logo not clickable on hover'))
  await page.getByRole('button', { name: 'Logo Click to upload' }).waitFor({ timeout: 3000 }).catch(() => fail('removing the logo did not empty the area'))
  // Re-upload as SVG: kept as SVG (not turned into PNG), cleaned, and given a size from its viewBox.
  // Print preview, PDF and Word below then all use the SVG logo.
  await page.locator('input[type=file][accept="image/*"]').setInputFiles({ name: 'logo.svg', mimeType: 'image/svg+xml', buffer: SVG })
  await page.locator('.logo-pick img').waitFor({ timeout: 5000 }).catch(() => fail('uploading an SVG logo failed'))
  await page.waitForFunction(() => document.querySelector('.logo-pick img')?.getAttribute('src')?.startsWith('data:image/svg+xml'), null, { timeout: 5000 })
    .catch(() => fail('SVG logo was not kept as SVG'))
  const svgText = await page.locator('.logo-pick img').evaluate((img) => atob(img.getAttribute('src').split(',')[1]))
  if (/<script|onload/i.test(svgText)) fail('SVG logo still contains a script or event handler')
  if (!/width="\d+"/.test(svgText) || !/height="240"/.test(svgText)) fail(`SVG logo did not get a size from its viewBox: ${svgText.slice(0, 120)}`)

  // Editor: an item is exactly one type, chosen in a dropdown.
  const firstType = page.getByLabel('Item type').first()
  if ((await firstType.inputValue()) !== 'normal') fail('new item should be Normal')
  await firstType.selectOption('critical')
  if ((await firstType.inputValue()) !== 'critical') fail('item type did not change to Critical')
  for (const label of ['Subitem', 'Await']) if (!(await firstType.locator('option', { hasText: label }).count())) fail(`item type "${label}" missing`)
  await firstType.selectOption('await')
  if ((await firstType.inputValue()) !== 'await') fail('item type did not change to Await')
  await firstType.selectOption('critical')
  {
    // Critical: red bold text and a red tick box in Run mode, red bold in print.
    await page.locator('.item .text').first().fill('Critical step')
    await page.getByRole('button', { name: 'Run checklist', exact: true }).click()
    const li = page.locator('.run li.critical').first()
    const look = await li.evaluate((e) => {
      const t = getComputedStyle(e.querySelector('.text')); const b = getComputedStyle(e.querySelector('input'))
      return { color: t.color, weight: t.fontWeight, box: b.borderTopColor, icon: !!e.querySelector('svg') }
    })
    if (look.color !== look.box || Number(look.weight) < 700 || look.icon) fail(`critical item in Run mode should be bold red with a red tick box and no icon: ${JSON.stringify(look)}`)
    await page.getByRole('button', { name: 'Back to checklists' }).click()
    await page.locator('.card').first().getByRole('button', { name: 'Edit checklist' }).click()
    await page.getByRole('button', { name: 'Print or export PDF / Word' }).click()
    const row = page.locator('.sheet .cl-row.critical').first()
    await row.waitFor({ timeout: 5000 }).catch(() => fail('critical row missing in print'))
    const p = await row.evaluate((e) => ({ color: getComputedStyle(e).color, weight: getComputedStyle(e).fontWeight }))
    if (p.color !== 'rgb(192, 0, 0)' || Number(p.weight) < 700) fail(`critical item in print should be bold red: ${JSON.stringify(p)}`)
    await page.goBack() // back to the list (as tested at the end)
    await page.locator('.card').first().getByRole('button', { name: 'Edit checklist' }).click()
    await page.locator('.item .text').first().fill('')
  }
  await firstType.selectOption('normal')
  for (const name of ['Back to checklists', 'Run checklist', 'Add item', 'Add section', 'Delete item', 'Section actions']) {
    if (!(await page.getByRole('button', { name, exact: true }).count())) fail(`editor button "${name}" missing`)
  }

  // Reordering items: drag, keyboard and the tap menu (no arrows any more).
  const texts = page.locator('.item .text')
  await texts.first().fill('A')
  await page.getByRole('button', { name: 'Add item' }).click()
  await texts.nth(1).fill('B')
  await page.getByRole('button', { name: 'Add item' }).click()
  await texts.nth(2).fill('C')
  const order = async () => (await texts.evaluateAll((els) => els.map((e) => e.value))).join('')
  if (await page.getByRole('button', { name: /^Move item (up|down)$/ }).count()) fail('item arrow buttons should be gone')
  const handles = page.locator('.item .handle button')

  await handles.nth(0).focus()
  await page.keyboard.press('ArrowDown')
  if ((await order()) !== 'BAC') fail(`keyboard reorder: expected BAC, got ${await order()}`)

  const from = await handles.nth(2).boundingBox() // drag C to the top
  const to = await handles.nth(0).boundingBox()
  await page.mouse.move(from.x + 20, from.y + 20)
  await page.mouse.down()
  for (let i = 1; i <= 10; i++) await page.mouse.move(from.x + 20, from.y + 20 + ((to.y - 15 - from.y) * i) / 10)
  await page.mouse.up()
  if ((await order()) !== 'CBA') fail(`drag reorder: expected CBA, got ${await order()}`)

  await handles.nth(0).click() // tap without dragging opens the move menu
  await page.getByRole('button', { name: 'Move down', exact: true }).click()
  if ((await order()) !== 'BCA') fail(`menu reorder: expected BCA, got ${await order()}`)

  // Sub-items move with their parent: make C a sub-item under B, then move B down past A.
  await page.getByLabel('Item type').nth(1).selectOption('subitem')
  await handles.nth(0).focus()
  await page.keyboard.press('ArrowDown')
  if ((await order()) !== 'ABC') fail(`group move: expected ABC (B kept its sub-item C), got ${await order()}`)
  if ((await page.getByLabel('Item type').nth(2).inputValue()) !== 'subitem') fail('C is no longer a sub-item after the group move')
  // Dragging A to the bottom lands after the whole B group, never between B and its sub-item.
  const a = await handles.nth(0).boundingBox()
  const last = await handles.nth(2).boundingBox()
  await page.mouse.move(a.x + 20, a.y + 20)
  await page.mouse.down()
  for (let i = 1; i <= 10; i++) await page.mouse.move(a.x + 20, a.y + 20 + ((last.y + 40 - a.y) * i) / 10)
  await page.mouse.up()
  if ((await order()) !== 'BCA') fail(`drag past a group: expected BCA, got ${await order()}`)

  // Moving items between sections: keyboard at the edge of a section, and dragging.
  await page.getByRole('button', { name: 'Add section' }).click()
  const sec = (n) => page.locator('.section').nth(n)

  // Box style dropdown (keyboard): choose Red · emergency; the section gets its colour class.
  const styleBtn = sec(1).getByRole('button', { name: /^Box style:/ })
  await styleBtn.focus()
  await page.keyboard.press('ArrowDown') // opens the list on the current option
  await page.keyboard.press('End') // Notes
  await page.keyboard.press('ArrowUp') // Red · emergency
  await page.keyboard.press('Enter')
  if ((await styleBtn.getAttribute('aria-label')) !== 'Box style: Red · emergency') fail(`box style dropdown: got ${await styleBtn.getAttribute('aria-label')}`)
  if (!(await sec(1).evaluate((e) => e.classList.contains('style-emergency')))) fail('section did not take the emergency colour')
  // Box style dropdown (mouse): back to Normal.
  await styleBtn.click()
  await page.getByRole('listbox', { name: 'Box style' }).getByRole('option', { name: 'Normal' }).click()
  if ((await styleBtn.getAttribute('aria-label')) !== 'Box style: Normal') fail('box style dropdown did not change back to Normal')

  // Section menu: no drag handle or delete button on sections; Move up/down via the menu.
  if (await sec(0).locator('.section-head .handle').count()) fail('sections should not have a drag handle')
  const titleOf = async (n) => sec(n).getByLabel('Section title').inputValue()
  await sec(0).getByLabel('Section title').fill('First')
  await sec(1).getByLabel('Section title').fill('Second')
  await sec(0).getByRole('button', { name: 'Section actions' }).click()
  if (!(await page.getByRole('menuitem', { name: 'Move up' }).isDisabled())) fail('Move up should be disabled for the first section')
  await page.getByRole('menuitem', { name: 'Move down' }).click()
  if ((await titleOf(0)) !== 'Second' || (await titleOf(1)) !== 'First') fail('section menu Move down did not move the section')
  // Keyboard: the menu button keeps focus after the move; Arrow Down opens the menu.
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter') // first enabled item: Move up
  if ((await titleOf(0)) !== 'First') fail('section menu by keyboard did not move the section up')
  const textsOf = async (n) => (await sec(n).locator('.item .text').evaluateAll((els) => els.map((e) => e.value || '_'))).join('')
  const dragTo = async (handle, y) => {
    const h = await handle.boundingBox()
    await page.mouse.move(h.x + 20, h.y + 20)
    await page.mouse.down()
    for (let i = 1; i <= 12; i++) await page.mouse.move(h.x + 20, h.y + 20 + ((y - h.y - 20) * i) / 12)
    await page.mouse.up()
  }
  // A is the last item of section 1: Arrow Down moves it to the top of section 2.
  await sec(0).locator('.item .handle button').nth(2).focus()
  await page.keyboard.press('ArrowDown')
  if ((await textsOf(0)) !== 'BC' || (await textsOf(1)) !== 'A_') fail(`keyboard to next section: got ${await textsOf(0)} / ${await textsOf(1)}`)
  // Drag B with its sub-item C to the end of section 2.
  const lastRow = await sec(1).locator('.item').last().boundingBox()
  await dragTo(sec(0).locator('.item .handle button').first(), lastRow.y + lastRow.height + 2)
  if ((await textsOf(0)) !== '' || (await textsOf(1)) !== 'A_BC') fail(`drag group to other section: got ${await textsOf(0)} / ${await textsOf(1)}`)
  if ((await sec(1).getByLabel('Item type').nth(3).inputValue()) !== 'subitem') fail('C lost its sub-item type when moved between sections')
  // Drag A into the now empty section 1.
  const empty = await sec(0).locator('.items').boundingBox()
  await dragTo(sec(1).locator('.item .handle button').first(), empty.y + empty.height / 2)
  if ((await textsOf(0)) !== 'A' || (await textsOf(1)) !== '_BC') fail(`drag into empty section: got ${await textsOf(0)} / ${await textsOf(1)}`)

  // Revision: a new checklist is a draft; version/date can be corrected (and the date is then pinned);
  // Release asks first and locks everything; New draft unlocks with the next version.
  const revLine = page.getByRole('group', { name: 'Revision' })
  if (!(await revLine.textContent()).includes('Draft')) fail('a new checklist should be a draft')
  await revLine.getByRole('button', { name: 'Edit version and date' }).click()
  const revDialog = page.getByRole('dialog', { name: 'Edit version and date' })
  await revDialog.getByRole('spinbutton', { name: 'Version' }).fill('12')
  await revDialog.getByLabel('Date', { exact: true }).fill('2026-11-20')
  await revDialog.getByRole('button', { name: 'Save' }).click()
  await page.getByLabel('Title', { exact: true }).fill('Smoke test edited')
  if (!(await revLine.textContent()).includes('v12 · 2026-11-20')) fail(`edited version/date not kept: ${await revLine.textContent()}`)
  await revLine.getByRole('button', { name: 'Release' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Release v12' }).click()
  if (!(await revLine.textContent()).includes('Released')) fail('Release did not release the checklist')
  if (!(await page.getByLabel('Title', { exact: true }).isDisabled())) fail('a released checklist should be read-only')
  if (await page.getByRole('button', { name: 'Add item' }).count()) fail('a released checklist should hide Add item')
  await revLine.getByRole('button', { name: 'New draft' }).click()
  if (!(await revLine.textContent()).includes('v13')) fail(`New draft should start v13: ${await revLine.textContent()}`)
  if (await page.getByLabel('Title', { exact: true }).isDisabled()) fail('a new draft should be editable')

  // Warning notes and Notes sections: shown in print, but no tick boxes when running (checked at the end).
  await sec(0).getByLabel('Item type').first().selectOption('warning')
  await sec(1).getByRole('button', { name: /^Box style/ }).click()
  await page.getByRole('option', { name: 'Notes' }).click()
  if (!(await sec(1).getByRole('button', { name: 'Box style: Notes' }).count())) fail('section style did not change to Notes')

  await page.getByRole('button', { name: 'Print or export PDF / Word' }).click()
  await page.locator('.sheet').first().waitFor({ timeout: 5000 }).catch(() => fail('print preview rendered no pages'))
  if (!(await page.locator('.sheet .page-header img').count())) fail('logo missing from printed header')
  if (!(await page.locator('.sheet .page-header .draft').count())) fail('DRAFT missing from the printed header of a draft')
  if (!(await page.locator('.sheet .cl-row.warning').count())) fail('warning row not highlighted in print')
  if (!(await page.locator('.sheet .box.notes').count())) fail('notes section not printed without a box')

  if (!(await page.getByRole('button', { name: 'Print', exact: true }).count())) fail('Print button missing')
  // Export PDF downloads a real PDF directly (no print dialog).
  const [pdf] = await Promise.all([
    page.waitForEvent('download', { timeout: 15000 }),
    page.getByRole('button', { name: 'Export PDF' }).click(),
  ]).catch(() => [null])
  if (!pdf || !pdf.suggestedFilename().endsWith('.pdf')) fail('Export PDF did not download a .pdf')
  else {
    const head = (await import('node:fs')).readFileSync(await pdf.path()).subarray(0, 5).toString()
    if (head !== '%PDF-') fail(`Export PDF file is not a PDF (starts with ${JSON.stringify(head)})`)
    // The SVG logo is embedded as a (PNG) image.
    if (!(await import('node:fs')).readFileSync(await pdf.path()).includes('/Subtype /Image')) fail('PDF has no logo image')
  }
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 10000 }),
    page.getByRole('button', { name: 'Export Word' }).click(),
  ]).catch(() => [null])
  if (!download || !download.suggestedFilename().endsWith('.docx')) fail('Word export did not download a .docx')
  else {
    // The SVG logo goes into Word as SVG with a PNG fallback (file names in the zip are plain text).
    const docx = (await import('node:fs')).readFileSync(await download.path()).toString('latin1')
    if (!/media\/[^"]*\.svg/.test(docx) || !/media\/[^"]*\.png/.test(docx)) fail('Word file is missing the SVG logo or its PNG fallback')
  }

  // Browser Back returns to the list from print (opened via the editor) and from edit.
  await page.goBack()
  await page.getByRole('button', { name: 'New checklist' }).waitFor({ timeout: 3000 }).catch(() => fail('Back from print did not return to the list'))
  await page.locator('.card').first().getByRole('button', { name: 'Edit checklist' }).click()
  await page.goBack()
  await page.getByRole('button', { name: 'New checklist' }).waitFor({ timeout: 3000 }).catch(() => fail('Back from edit did not return to the list'))
  if (!page.url().startsWith(BASE)) fail(`Back left the app: ${page.url()}`)

  // Run: the warning note (A) and the Notes section (_, B, C) have no tick boxes, so nothing is to do.
  await page.locator('.card').first().getByRole('button', { name: 'Run checklist' }).click()
  const ticks = await page.locator('.run input[type=checkbox]').count()
  if (ticks !== 0) fail(`notes and Notes sections should have no tick boxes, found ${ticks}`)
  if (!(await page.locator('.run .warning').count())) fail('warning row not shown when running')
  if (!(await page.locator('.progress').textContent()).startsWith('0 / 0')) fail(`progress should count steps only: ${await page.locator('.progress').textContent()}`)
  await page.getByRole('button', { name: 'Back to checklists' }).click()

  // Await: a check item (tick box, counted) shown with an hourglass when running.
  await page.getByRole('button', { name: 'New checklist' }).click()
  await page.getByLabel('Item to check').first().fill('Wait for GNSS 3D fix')
  await page.getByLabel('Item type').first().selectOption('await')
  await page.getByRole('button', { name: 'Run checklist' }).click()
  if ((await page.locator('.run li.await input[type=checkbox]').count()) !== 1 || !(await page.locator('.run li.await .await-icon').count())) fail('Await item should have a tick box and an hourglass when running')
  if (!(await page.locator('.progress').textContent()).startsWith('0 / 1')) fail(`Await should count as a step: ${await page.locator('.progress').textContent()}`)
  await page.getByRole('button', { name: 'Back to checklists' }).click()

  // Light switch: follows the system by default; a choice is kept after reload; switching back
  // to the system's theme follows the system again.
  const themeOf = () => page.evaluate(() => document.documentElement.dataset.theme)
  if ((await themeOf()) !== 'light') fail(`theme should follow the (light) system setting, got ${await themeOf()}`)
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark', null, { timeout: 3000 }).catch(() => fail('theme did not follow a system change to dark'))
  await page.emulateMedia({ colorScheme: 'light' })
  await page.getByRole('button', { name: 'Switch to dark mode' }).click()
  if ((await themeOf()) !== 'dark') fail('theme switch did not turn on dark mode')
  await page.reload()
  if ((await themeOf()) !== 'dark') fail('dark mode was not kept after reload')
  await page.getByRole('button', { name: 'Switch to light mode' }).click()
  if ((await themeOf()) !== 'light') fail('theme switch did not turn dark mode off')
  if ((await page.evaluate(() => localStorage.getItem('uav-checklist-theme'))) !== null) fail('back on the system theme, no choice should be stored')

  // Home screen icons: PNGs generated from favicon.svg (iOS ignores SVG icons).
  const touchHref = await page.locator('link[rel="apple-touch-icon"]').getAttribute('href')
  const touch = await page.request.get(new URL(touchHref, BASE).href)
  const touchPng = await touch.body()
  if (!touch.ok() || touch.headers()['content-type'] !== 'image/png' || touchPng.readUInt32BE(16) !== 180 || touchPng.readUInt32BE(20) !== 180) fail('apple-touch-icon is not a 180 x 180 PNG')
  const manifest = await (await page.request.get(new URL(await page.locator('link[rel="manifest"]').getAttribute('href'), BASE).href)).json()
  for (const size of ['192x192', '512x512']) if (!manifest.icons.some((i) => i.sizes === size && i.type === 'image/png')) fail(`manifest has no ${size} PNG icon`)
  if (await page.getByRole('button', { name: 'Add to Home Screen' }).count()) fail('Add to Home Screen should only show on iOS')

  // iPhone (not installed): the header offers the steps to add the app to the home screen.
  const ios = await browser.newContext({ ...devices['iPhone 13'] })
  await ios.route(`${BASE}**`, async (route) => {
    const r = await route.fetch()
    await route.fulfill({ response: r, headers: { ...r.headers(), 'content-security-policy': csp } })
  })
  const phone = await ios.newPage()
  phone.on('pageerror', (e) => errors.push(e.message))
  await phone.goto(BASE)
  await phone.getByRole('button', { name: 'Add to Home Screen' }).click({ timeout: 5000 }).catch(() => fail('no Add to Home Screen button on iPhone'))
  const addDialog = phone.getByRole('dialog', { name: 'Add to Home Screen' })
  await addDialog.waitFor({ timeout: 3000 }).catch(() => fail('Add to Home Screen steps did not open'))
  await addDialog.getByRole('button', { name: 'OK' }).click()
  if (await addDialog.isVisible()) fail('Add to Home Screen dialog did not close')
  await ios.close()

  if (errors.length) fail('browser errors:\n  ' + errors.join('\n  '))
  await browser.close()
  if (!process.exitCode) console.log('e2e smoke test passed (bundled fonts, version label and previews list, list icons and menu, tap to run, delete confirmation, editor icons, revision draft/release, item type incl. subitem and await, critical in red, notes (warning) and Notes sections, reorder by drag/keyboard/menu with sub-item groups and across sections, logo upload (PNG and SVG), print preview, PDF and Word export, Back button, light switch, home screen icons and iOS Add to Home Screen, CSP applied)')
} finally {
  server.kill()
}
