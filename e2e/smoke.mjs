#!/usr/bin/env node
// Browser smoke test of the production build, run with the production
// Content-Security-Policy from public/_headers applied (the local preview server
// does not send it, Cloudflare does). Usage: npm run e2e  (builds first)
import { chromium, devices } from 'playwright'
import { spawn } from 'node:child_process'
import { bullet, cell, fakeDocx, p as para, row, table, title } from './fake-docx.ts'
import { readFileSync } from 'node:fs'
import { checklistAction } from './actions.mjs'
import { guardNetwork, isInBrowser, NO_DNS_ARGS } from './network-guard.mjs'

const PORT = 4179
const BASE = `http://127.0.0.1:${PORT}/`
const csp = readFileSync(new URL('../public/_headers', import.meta.url), 'utf8')
  .match(/Content-Security-Policy:\s*(.+)/)[1].trim()
// 2x1 px PNG: a generated test logo, so no real logo is ever needed in the repo.
// Generated test SVG logo (viewBox only, plus a script and an event handler that must be removed).
const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 50" onload="alert(1)"><script>alert(2)</script><rect width="200" height="50" fill="#1f6feb"/><circle cx="25" cy="25" r="18" fill="#ffc72c"/></svg>')
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAAEUlEQVR4nGP4z8DwnwEIGAEAHPAD/dK8i6IAAAAASUVORK5CYII=', 'base64')

// Vite is started directly, not through npx and a shell: on Windows kill() would leave it running.
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(PORT), '--host', '127.0.0.1', '--strictPort'], {
  stdio: 'ignore',
})
const fail = (msg) => { console.error('FAIL:', msg); process.exitCode = 1 }

try {
  for (let i = 0; i < 40; i++) {
    try { if ((await fetch(BASE)).ok) break } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 250))
  }
  const browser = await chromium.launch({ args: NO_DNS_ARGS, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) })
  // Reduced motion: rows move instantly instead of sliding, so positions are stable to measure.
  const ctx = await browser.newContext({ acceptDownloads: true, reducedMotion: 'reduce' })
  // No request may leave the app's own server (the local preview server here), ADR 0005.
  const ownFiles = (url) => url.startsWith(BASE) || isInBrowser(url)
  const blocked = await guardNetwork(ctx, ownFiles)
  await ctx.route(`${BASE}**`, async (route) => {
    const r = await route.fetch()
    await route.fulfill({ response: r, headers: { ...r.headers(), 'content-security-policy': csp } })
  })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))

  await page.goto(BASE)

  // Bundled fonts (no CDN) load under the production CSP: Inter for text, JetBrains Mono for values.
  const fontsOk = await page.evaluate(async () => {
    await document.fonts.ready
    await Promise.all([document.fonts.load('16px "Inter Variable"'), document.fonts.load('16px "JetBrains Mono Variable"')])
    return document.fonts.check('16px "Inter Variable"') && document.fonts.check('16px "JetBrains Mono Variable"')
  })
  if (!fontsOk) fail('bundled fonts (Inter, JetBrains Mono) did not load')

  // The app version is in About (last in the app menu), not on the page.
  const version = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version
  if ((await page.locator('body').innerText()).includes(`v${version}`)) fail('the app version should only be in About')
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.getByRole('button', { name: 'Menu', exact: true }).click()
  await page.getByRole('menuitem').last().click()
  const about = page.getByRole('dialog', { name: 'About UAV Checklist' })
  await about.waitFor({ timeout: 3000 }).catch(() => fail('About is not last in the app menu, or did not open'))
  const shownVersion = await about.locator('.version').textContent()
  if (!shownVersion.startsWith(`v${version}`)) fail(`app version in About: ${shownVersion}`)
  await about.getByRole('button', { name: 'Copy version' }).click()
  await about.getByText('Version copied.').waitFor({ timeout: 3000 }).catch(() => fail('Copy version did not confirm'))
  const copied = await page.evaluate(() => navigator.clipboard.readText())
  if (copied !== `UAV Checklist ${shownVersion}`) fail(`copied version: ${copied}`)
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/about.png` })
  await about.getByRole('button', { name: 'Close' }).click()
  await about.waitFor({ state: 'hidden', timeout: 3000 }).catch(() => fail('About did not close'))

  // Checklist list: Run and Edit buttons, the rest in a ⋯ menu; tapping the checklist runs it;
  // delete (from the menu) asks for confirmation.
  const card = page.locator('.card').first()
  for (const name of ['Run checklist', 'Edit checklist', 'Checklist actions']) {
    if (!(await card.getByRole('button', { name, exact: true }).count())) fail(`list button "${name}" missing`)
  }
  await card.getByRole('button', { name: 'Checklist actions' }).click()
  for (const name of ['Print or export PDF / Word', 'Delete checklist']) {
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

  // New checklist: opens in edit mode with its details (title, aircraft) in a dialog.
  await page.getByRole('button', { name: 'New checklist' }).click()
  const details = page.getByRole('dialog', { name: 'Checklist details' })
  await details.waitFor({ timeout: 3000 }).catch(() => fail('a new checklist should open its details'))
  await details.getByLabel('Title', { exact: true }).fill('Smoke test')
  if (await details.getByText(/Draft|v1\b/).count()) fail('revisions belong in the Revisions dialog, not in the details')
  await details.getByRole('button', { name: 'Close' }).click()
  // While editing there is only Undo and Done editing: the other actions come back after that.
  const inBar = await page.locator('.editbar').getByRole('button').evaluateAll((bs) => bs.map((b) => b.getAttribute('aria-label') ?? b.textContent.trim()))
  if (inBar.join('|') !== 'Undo|Done editing') fail(`the edit bar should have only Undo and Done editing: ${inBar.join('|')}`)
  await page.getByRole('button', { name: 'Done editing', exact: true }).click()
  // Revision: a new checklist is a draft; version/date can be corrected (the date is then pinned).
  await checklistAction(page, 'Revisions')
  const revisions = page.getByRole('dialog', { name: 'Revisions' })
  const revLine = revisions.getByRole('listitem').first()
  if (!(await revLine.textContent()).includes('Draft')) fail('a new checklist should be a draft')
  await revLine.getByRole('button', { name: 'Edit version and date' }).click()
  const revDialog = page.getByRole('dialog', { name: 'Edit version and date' })
  await revDialog.getByRole('spinbutton', { name: 'Version' }).fill('12')
  await revDialog.getByLabel('Date', { exact: true }).fill('2026-11-20')
  await revDialog.getByRole('button', { name: 'Save' }).click()
  if (!/v12\s*Draft\s*2026-11-20/.test(await revLine.textContent())) fail(`edited version/date not kept: ${await revLine.textContent()}`)
  if (await revLine.getByRole('button', { name: /^Delete/ }).count()) fail('a draft that is the whole checklist is deleted with the checklist, not here')
  await revisions.getByRole('button', { name: 'Close' }).click()
  await page.getByRole('button', { name: 'Edit', exact: true }).click()
  await page.getByRole('button', { name: 'Checklist details' }).click() // the title
  await details.getByLabel('Title', { exact: true }).fill('Smoke test edited')
  await details.getByRole('button', { name: 'Close' }).click()

  // One logo for all checklists, in the app menu (LogoDialog.svelte); not in a checklist's details.
  await page.getByRole('button', { name: 'Menu', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Logo' }).click()
  const logoDlg = page.getByRole('dialog', { name: 'Logo', exact: true })
  await logoDlg.waitFor({ timeout: 3000 }).catch(() => fail('Logo in the app menu did not open its dialog'))
  const logoBtn = (action) => logoDlg.getByRole('button', { name: `Logo ${action}` })
  if (!(await logoBtn('Click to upload').count())) fail('logo upload area missing')
  await logoDlg.locator('input[type=file][accept="image/*"]').setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: PNG })
  await logoDlg.locator('.logo-pick img').waitFor({ timeout: 5000 }).catch(() => fail('logo upload did not show the logo'))
  if (!(await logoBtn('Click to change').count())) fail('logo area does not offer to change the logo')
  // Remove logo sits inside the preview area and appears on hover.
  const remove = logoDlg.locator('.logo-drop').getByRole('button', { name: 'Remove logo' })
  if (!(await remove.count())) fail('Remove logo is not inside the logo area')
  await logoDlg.locator('.logo-drop').hover()
  await remove.click({ timeout: 3000 }).catch(() => fail('Remove logo not clickable on hover'))
  await page.getByRole('dialog', { name: 'Remove the logo?' }).getByRole('button', { name: 'Remove logo' }).click()
  await logoBtn('Click to upload').waitFor({ timeout: 3000 }).catch(() => fail('removing the logo did not empty the area'))
  // Re-upload as SVG: kept as SVG (not turned into PNG), cleaned, and given a size from its viewBox.
  // Print preview, PDF and Word below then all use the SVG logo.
  await logoDlg.locator('input[type=file][accept="image/*"]').setInputFiles({ name: 'logo.svg', mimeType: 'image/svg+xml', buffer: SVG })
  await logoDlg.locator('.logo-pick img').waitFor({ timeout: 5000 }).catch(() => fail('uploading an SVG logo failed'))
  await page.waitForFunction(() => document.querySelector('.logo-pick img')?.getAttribute('src')?.startsWith('data:image/svg+xml'), null, { timeout: 5000 })
    .catch(() => fail('SVG logo was not kept as SVG'))
  const svgText = await logoDlg.locator('.logo-pick img').evaluate((img) => atob(img.getAttribute('src').split(',')[1]))
  if (/<script|onload/i.test(svgText)) fail('SVG logo still contains a script or event handler')
  if (!/width="\d+"/.test(svgText) || !/height="240"/.test(svgText)) fail(`SVG logo did not get a size from its viewBox: ${svgText.slice(0, 120)}`)
  await logoDlg.getByRole('button', { name: 'Close' }).click()

  // Edit mode keeps the Run layout: an amber bar with Undo and Done editing; tap a row to edit it.
  for (const name of ['Undo', 'Checklist details', 'Done editing', 'Add item', 'Add section']) {
    if (!(await page.getByRole('button', { name, exact: true }).count())) fail(`edit mode button "${name}" missing`)
  }
  if (!(await page.locator('.editbar').textContent()).includes('Editing v12')) fail('edit bar should say Editing v12')
  const rowBtn = (n, sec = 0) => page.locator('.sec').nth(sec).locator('.row-grab').nth(n)
  const itemText = page.getByLabel('Item text')
  // The tick box of the row being edited is the item type dropdown (TypeSelect.svelte).
  const itemType = page.locator('.active-editor').getByRole('button', { name: /^Item type:/ })
  const pickType = async (name) => {
    await itemType.click()
    await page.getByRole('listbox', { name: 'Item type' }).getByRole('option', { name, exact: true }).click()
    if ((await itemType.getAttribute('aria-label')) !== `Item type: ${name}`) fail(`item type did not change to ${name}`)
  }
  await rowBtn(0).click()
  if (!(await itemText.evaluate((e) => e === document.activeElement))) fail('tapping a row should put the cursor in its text')
  if ((await itemType.getAttribute('aria-label')) !== 'Item type: Check') fail('new item should be a Check item')
  await pickType('Critical')
  // WYSIWYG text: the field shows the formatting and stores markup (data-markup). Shortcuts and the
  // buttons under the text toggle the selection's format; the buttons show the format at the cursor.
  const md = () => itemText.getAttribute('data-markup')
  const selectIn = (text, field = itemText) => field.evaluate((root, text) => {
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const i = n.textContent.indexOf(text)
      if (i < 0) continue
      const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + text.length)
      getSelection().removeAllRanges(); getSelection().addRange(r)
      return true
    }
    return false
  }, text)
  const fmtBtn = (name) => page.getByRole('toolbar', { name: 'Formatting' }).getByRole('button', { name: new RegExp(`^${name}`) })
  const isPressed = async (name) => (await fmtBtn(name).getAttribute('aria-pressed')) === 'true'
  {
    await itemText.fill('Press Land now')
    await selectIn('Land')
    await page.keyboard.press('Control+k')
    if ((await md()) !== 'Press [Land] now') fail(`Ctrl+K should make a GUI button: ${await md()}`)
    if (!(await itemText.locator('.gui-btn').count())) fail('the GUI button should show as a button while editing')
    if (!(await isPressed('GUI button'))) fail('GUI button should show as pressed for the selected button')
    await page.keyboard.press('Control+k')
    if ((await md()) !== 'Press Land now') fail(`Ctrl+K again should turn the button back into text: ${await md()}`)
    await page.keyboard.press('Control+k')
    await selectIn('now')
    await fmtBtn('Bold').click()
    if ((await md()) !== 'Press [Land] **now**') fail(`Bold button: ${await md()}`)
    if (!(await itemText.evaluate((e) => e === document.activeElement))) fail('the cursor should stay in the text after a formatting button')
    if (!(await isPressed('Bold')) || (await isPressed('Italic'))) fail('Bold (only) should show as pressed for bold text')
    await fmtBtn('Bold').click()
    if ((await md()) !== 'Press [Land] now') fail(`Bold button again should remove bold: ${await md()}`)
    await page.keyboard.press('End')
    await page.keyboard.press('Control+u')
    await page.keyboard.type('ok')
    if ((await md()) !== 'Press [Land] now__ok__') fail(`Ctrl+U then typing: ${await md()}`)
    if (!(await isPressed('Underline'))) fail('Underline should show as pressed while typing underlined')
    await page.keyboard.press('Control+u')
    await page.keyboard.type(' 5*3 [x]')
    if ((await md()) !== 'Press [Land] now__ok__ 5\\*3 \\[x\\]') fail(`typed marks should be kept as characters: ${await md()}`)
    // Superscript is no longer offered.
    if (await fmtBtn('Superscript').count()) fail('there should be no superscript button')
    // Menu path with the caret anywhere in "a > b": no selection needed (hard on a phone).
    await itemText.fill('Safety > Obs. avoidance')
    await selectIn('Obs')
    await page.evaluate(() => getSelection().collapseToStart())
    await fmtBtn('Screen text').click()
    if ((await md()) !== '[Safety > Obs. avoidance]') fail(`Menu path at the caret should take the whole path: ${await md()}`)
    // Undo in the row: restores the text and keeps the row open; Ctrl+Z too.
    await fmtBtn('Undo').click()
    if (!(await itemText.isVisible()) || (await md()) !== 'Safety > Obs. avoidance') fail(`Undo in the row: ${await md()}`)
    await itemText.focus()
    await page.keyboard.press('End')
    await page.keyboard.type('!')
    await page.keyboard.press('Control+z')
    if ((await md()) !== 'Safety > Obs. avoidance') fail(`Ctrl+Z in the text should undo typing: ${await md()}`)
    // Pasting nothing (e.g. a picture on the clipboard) keeps the selected text.
    await selectIn('Safety')
    await itemText.evaluate((e) => e.dispatchEvent(new ClipboardEvent('paste', { clipboardData: new DataTransfer(), bubbles: true, cancelable: true })))
    if ((await md()) !== 'Safety > Obs. avoidance') fail(`an empty paste deleted the selection: ${await md()}`)
    // A lone word is screen text: {Safety}; pressing again turns it back into text.
    await itemText.fill('Tap the Safety tab')
    await selectIn('Safety')
    await page.evaluate(() => getSelection().collapseToStart())
    await fmtBtn('Screen text').click()
    if ((await md()) !== 'Tap the {Safety} tab') fail(`screen text for a lone word: ${await md()}`)
    if (!(await isPressed('Screen text'))) fail('Screen text should show as pressed for screen text')
    await fmtBtn('Screen text').click()
    if ((await md()) !== 'Tap the Safety tab') fail(`Screen text again should turn it back into text: ${await md()}`)
    // The value can be formatted too, except bold (it is bold already).
    const value = page.getByLabel('Expected value')
    await value.fill('Set to auto')
    await selectIn('auto', value)
    await page.keyboard.press('Control+i')
    if ((await value.getAttribute('data-markup')) !== 'Set to *auto*') fail(`italic in the value: ${await value.getAttribute('data-markup')}`)
    if (!(await fmtBtn('Bold').isDisabled())) fail('Bold should be disabled in the value field')
    await value.fill('')
    // Symbol menu (before the move arrows): inserts at the cursor. With the mouse the cursor stays in
    // the field; from the keyboard the menu takes focus and the symbol still lands where the cursor was.
    const symbolBtn = page.getByRole('button', { name: 'Insert symbol' })
    const symbol = (name) => page.getByRole('menuitem', { name })
    await itemText.fill('Wait 5 s')
    await selectIn(' 5')
    await page.evaluate(() => getSelection().collapseToStart())
    await symbolBtn.click()
    if (!(await itemText.evaluate((e) => e === document.activeElement))) fail('opening the Symbol menu with the mouse should keep the cursor in the text')
    const names = await page.getByRole('menuitem').allTextContents()
    const expected = ['⌛\uFE0EHourglass (wait)', '²Squared', '°Degree', '↑Arrow up', '↓Arrow down', '←Arrow left', '→Arrow right']
    if (JSON.stringify(names) !== JSON.stringify(expected)) fail(`Symbol menu items: ${JSON.stringify(names)}`)
    await symbol('Hourglass (wait)').click()
    if ((await md()) !== 'Wait\u231B\uFE0E 5 s') fail(`hourglass at the cursor: ${await md()}`)
    if (!(await itemText.evaluate((e) => e === document.activeElement))) fail('the cursor should stay in the text after inserting a symbol')
    await page.keyboard.type('!')
    if ((await md()) !== 'Wait\u231B\uFE0E! 5 s') fail(`typing after the symbol: ${await md()}`)
    await fmtBtn('Undo').click()
    if ((await md()) !== 'Wait 5 s') fail(`Undo after a symbol: ${await md()}`)
    // Keyboard: select "5", open with Enter, pick with the arrow keys; the symbol replaces the selection.
    await itemText.focus()
    await selectIn('5')
    await symbolBtn.focus()
    await page.keyboard.press('Enter')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    if ((await md()) !== 'Wait ² s') fail(`Symbol menu from the keyboard: ${await md()}`)
    // Same, when the field redraws on blur and focus leaves in the same tick as the selection was made
    // (seen on CI): the cursor is saved on blur, and the redraw's selection doesn't overwrite it.
    await itemText.fill('Wait 5 s')
    await itemText.press('End')
    await itemText.press('ArrowLeft')
    await itemText.evaluate((root) => {
      root.appendChild(document.createElement('br')) // a DOM the field redraws on blur
      const n = root.firstChild; const r = document.createRange(); r.setStart(n, 5); r.setEnd(n, 6)
      getSelection().removeAllRanges(); getSelection().addRange(r)
      document.querySelector('[aria-label="Insert symbol"]').focus()
    })
    await page.keyboard.press('Enter')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    if ((await md()) !== 'Wait ² s') fail(`Symbol menu after a redraw on blur: ${await md()}`)
    // Into the value, the field used last.
    await value.fill('Alt ')
    await value.focus()
    await page.keyboard.press('End')
    await symbolBtn.click()
    await symbol('Arrow up').click()
    if ((await value.getAttribute('data-markup')) !== 'Alt ↑') fail(`symbol in the value: ${await value.getAttribute('data-markup')}`)
    await value.fill('')
  }
  // Text for the next checks: a button and a menu path made with the shortcuts.
  await itemText.fill('Critical step: press Land in Mode > Auto')
  await selectIn('Land')
  await page.keyboard.press('Control+k')
  await selectIn('Mode > Auto')
  await page.keyboard.press('Control+Shift+K')
  if ((await md()) !== 'Critical step: press [Land] in [Mode > Auto]') fail(`menu path by Ctrl+Shift+K: ${await md()}`)
  {
    // Critical: red bold text and a red tick box in Run mode, red bold in print. Ticks stay through edit mode.
    await page.getByRole('button', { name: 'Done editing', exact: true }).click()
    const li = page.locator('.run li.critical').first()
    const look = await li.evaluate((e) => {
      const t = getComputedStyle(e.querySelector('.text')); const b = getComputedStyle(e.querySelector('input'))
      return { color: t.color, weight: t.fontWeight, box: b.borderTopColor, icon: !!e.querySelector('svg') }
    })
    if (look.color !== look.box || Number(look.weight) < 700 || look.icon) fail(`critical item in Run mode should be bold red with a red tick box and no icon: ${JSON.stringify(look)}`)
    await li.locator('input').check()
    await page.getByRole('button', { name: 'Edit', exact: true }).click()
    if ((await page.locator('.run .tickbox.on').count()) !== 1) fail('the tick should show (not tickable) in edit mode')
    await page.getByRole('button', { name: 'Done editing', exact: true }).click()
    if (!(await li.locator('input').isChecked())) fail('the tick was lost after editing')
    await checklistAction(page, 'Print or export PDF / Word')
    const row = page.locator('.sheet .cl-row.critical').first()
    await row.waitFor({ timeout: 5000 }).catch(() => fail('critical row missing in print'))
    const p = await row.evaluate((e) => ({ color: getComputedStyle(e).color, weight: getComputedStyle(e).fontWeight }))
    if (p.color !== 'rgb(192, 0, 0)' || Number(p.weight) < 700) fail(`critical item in print should be bold red: ${JSON.stringify(p)}`)
    // GUI markup: [Land] is a framed button, [Mode > Auto] a menu path with ›, in print as on screen.
    const btn = row.locator('.gui-btn')
    if ((await btn.textContent()) !== 'Land' || (await btn.evaluate((e) => getComputedStyle(e).borderTopStyle)) !== 'solid') fail('GUI button missing or not framed in print')
    if ((await row.locator('.gui-menu').allTextContents()).join('|') !== 'Mode|Auto' || !(await row.locator('.gui-sep').textContent()).includes('›')) fail('menu path not shown in print')
    await page.goBack() // back to the checklist, then the list (as tested at the end)
    await page.locator('.progress').waitFor({ timeout: 3000 })
    await page.goBack()
    await page.locator('.card').first().getByRole('button', { name: 'Edit checklist' }).click()
  }

  // Typing rows: Enter adds a row below; an empty row is removed when it is left; Escape closes.
  await rowBtn(0).click()
  // Item type by keyboard: Arrow Down opens on the current type (Critical), Arrow Up, Enter; Escape in
  // the open list closes only the list, not the row.
  await itemType.focus()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Escape')
  if (!(await page.locator('.active-editor').count())) fail('Escape in the item type list closed the row')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('Enter')
  if ((await itemType.getAttribute('aria-label')) !== 'Item type: Check') fail(`item type by keyboard: got ${await itemType.getAttribute('aria-label')}`)
  await itemText.fill('A')
  await page.keyboard.press('Enter')
  await itemText.fill('B')
  await page.keyboard.press('Enter')
  await itemText.fill('C')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  const rowsOf = (n) => page.locator('.sec').nth(n).locator('li[data-sortable-item]')
  const textsOf = async (n) => (await rowsOf(n).evaluateAll((els) => els.map((e) =>
    e.querySelector('.rich')?.textContent ?? (e.querySelector('.placeholder') ? '_' : e.querySelector('.text').textContent.trim())))).join('')
  const order = () => textsOf(0)
  if ((await order()) !== 'ABC') fail(`Enter should add rows: expected ABC, got ${await order()}`)
  if (!(await rowBtn(2).evaluate((e) => e === document.activeElement))) fail('Escape should return focus to the row')

  // Reordering rows: the row is its own handle. Drag it (mouse), Alt + Arrow keys, or the ⋯ menu of the row being edited.
  if (await page.locator('.handle').count()) fail('rows should have no separate drag handles')
  const handles = page.locator('.sec').nth(0).locator('li [data-handle-id]')
  await handles.nth(0).focus()
  await page.keyboard.press('Alt+ArrowDown')
  if ((await order()) !== 'BAC') fail(`keyboard reorder: expected BAC, got ${await order()}`)
  const dragTo = async (handle, y) => {
    const h = await handle.boundingBox()
    await page.mouse.move(h.x + 20, h.y + 20)
    await page.mouse.down()
    for (let i = 1; i <= 12; i++) await page.mouse.move(h.x + 20, h.y + 20 + ((y - h.y - 20) * i) / 12)
    await page.mouse.up()
  }
  await dragTo(handles.nth(2), (await handles.nth(0).boundingBox()).y - 15) // drag C to the top
  if ((await order()) !== 'CBA') fail(`drag reorder: expected CBA, got ${await order()}`)
  await handles.nth(0).click() // a click without dragging edits the row
  // Arrow buttons in the row being edited; focus stays on the arrow.
  {
    // Desktop: one tool line in this order: indent, formatting | move up / down | undo, delete, done.
    const tools = [page.getByRole('button', { name: /^(Indent under|Remove indent)/ }), fmtBtn('Bold'), fmtBtn('Screen text'),
      page.getByRole('button', { name: 'Move up', exact: true }), fmtBtn('Undo'),
      page.getByRole('button', { name: 'Delete item' }), page.getByRole('button', { name: 'Done with this item' })]
    const boxes = []
    for (const t of tools) boxes.push(await t.boundingBox())
    const oneLine = boxes.every((b) => b && Math.abs(b.y + b.height / 2 - (boxes[0].y + boxes[0].height / 2)) < 3)
    const inOrder = boxes.every((b, i) => !i || b.x > boxes[i - 1].x)
    if (!oneLine || !inOrder) fail(`desktop row tools should be one line: indent, formatting | move | undo, delete, done: ${JSON.stringify(boxes.map((b) => b && [Math.round(b.x), Math.round(b.y)]))}`)
  }
  await page.getByRole('button', { name: 'Move down', exact: true }).click()
  if ((await order()) !== 'BCA') fail(`arrow reorder: expected BCA, got ${await order()}`)
  if (!(await page.getByRole('button', { name: 'Move down', exact: true }).evaluate((e) => e === document.activeElement))) fail('focus should stay on Move down after a move')
  await page.keyboard.press('Escape')

  // Indented rows move with the row above: indent C under B (indent button), then move B down past A.
  await rowBtn(1).click()
  await page.getByRole('button', { name: 'Indent under the row above' }).click()
  if (!(await page.getByRole('button', { name: 'Remove indent' }).count())) fail('an indented row should offer Remove indent')
  await page.getByRole('button', { name: 'Done with this item' }).click()
  if (await page.locator('.active-editor').count()) fail('Done with this item should close the row editor')
  await handles.nth(0).focus()
  await page.keyboard.press('Alt+ArrowDown')
  if ((await order()) !== 'ABC') fail(`group move: expected ABC (B kept its indented C), got ${await order()}`)
  if (!(await rowsOf(0).nth(2).evaluate((e) => e.classList.contains('bullet')))) fail('C is no longer indented after the group move')
  // Dragging A to the bottom lands after the whole B group, never between B and its indented row.
  const lastBox = await handles.nth(2).boundingBox()
  await dragTo(handles.nth(0), lastBox.y + 40)
  if ((await order()) !== 'BCA') fail(`drag past a group: expected BCA, got ${await order()}`)
  // Narrow screens: the arrows too (no ⋯ menu), inside the screen; a top-level row jumps over a whole group.
  const wide = page.viewportSize()
  await page.setViewportSize({ width: 390, height: wide.height })
  await rowBtn(2).click()
  if (await page.getByRole('button', { name: 'Item actions' }).count()) fail('there should be no ⋯ menu in the row')
  const upBox = await page.getByRole('button', { name: 'Move up', exact: true }).boundingBox()
  const doneBox = await page.getByRole('button', { name: 'Done with this item' }).boundingBox()
  if (!upBox || doneBox.x + doneBox.width > 390 || Math.abs(upBox.y - doneBox.y) > 2) fail('on a narrow screen the arrows and Done should share one line inside the screen')
  await page.getByRole('button', { name: 'Move up', exact: true }).click()
  if ((await order()) !== 'ABC') fail(`Move up in the row: expected ABC, got ${await order()}`)
  await page.setViewportSize(wide)
  // Undo puts it back. Delete always asks; Undo brings the row back.
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  if ((await order()) !== 'BCA') fail(`Undo: expected BCA, got ${await order()}`)
  await rowBtn(2).click()
  await page.getByRole('button', { name: 'Delete item', exact: true }).click()
  const delDlg = page.getByRole('dialog', { name: 'Delete item?' })
  await delDlg.getByRole('button', { name: 'Cancel' }).click()
  if ((await order()) !== 'BCA') fail(`Cancel delete: expected BCA, got ${await order()}`)
  await page.getByRole('button', { name: 'Delete item', exact: true }).click()
  await delDlg.getByRole('button', { name: 'Delete item' }).click()
  if ((await order()) !== 'BC') fail(`Delete item: expected BC, got ${await order()}`)
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  if ((await order()) !== 'BCA') fail(`Undo after delete: expected BCA, got ${await order()}`)

  // Sections: Add section opens its heading for editing; box style, title and Move up / down.
  await page.getByRole('button', { name: 'Add section' }).click()
  const secEdit = page.locator('.sec-edit')
  {
    const t = page.getByLabel('Section title')
    if ((await t.inputValue()) !== '' || (await t.getAttribute('placeholder')) !== 'New section') fail('a new section should start with an empty title and a New section placeholder')
    if (!(await t.evaluate((e) => e === document.activeElement))) fail('Add section should put the cursor in the title')
  }
  const styleBtn = secEdit.getByRole('button', { name: /^Box style:/ })
  await styleBtn.focus()
  await page.keyboard.press('ArrowDown') // opens the list on the current option
  await page.keyboard.press('End') // Notes
  await page.keyboard.press('ArrowUp') // Emergency
  await page.keyboard.press('Enter')
  if ((await styleBtn.getAttribute('aria-label')) !== 'Box style: Emergency') fail(`box style dropdown: got ${await styleBtn.getAttribute('aria-label')}`)
  if (!(await page.locator('.sec').nth(1).locator('ul.run').evaluate((e) => e.classList.contains('sec-emergency')))) fail('section did not take the emergency colour')
  await styleBtn.click()
  await page.getByRole('listbox', { name: 'Box style' }).getByRole('option', { name: 'Normal' }).click()
  if ((await styleBtn.getAttribute('aria-label')) !== 'Box style: Normal') fail('box style dropdown did not change back to Normal')
  await page.getByLabel('Section title').fill('Second')
  await page.locator('.head-btn').first().click()
  await page.getByLabel('Section title').fill('First')
  const titles = () => page.locator('.sec').evaluateAll((els) => els.map((e) => e.querySelector('.sec-title')?.value ?? e.querySelector('.head-btn').textContent.replace('(edit section)', '').trim()).join('|'))
  const sectionMenu = page.getByRole('button', { name: 'Section actions' })
  await sectionMenu.click()
  if (!(await page.getByRole('menuitem', { name: 'Move section up' }).isDisabled())) fail('Move section up should be disabled for the first section')
  await page.getByRole('menuitem', { name: 'Move section down' }).click()
  if ((await titles()) !== 'Second|First') fail(`Move section down: got ${await titles()}`)
  if (!(await sectionMenu.evaluate((e) => e === document.activeElement))) fail('focus should return to the section menu after a move')
  await page.keyboard.press('ArrowUp') // opens the menu on its last item
  await page.keyboard.press('Enter') // Move section up
  if ((await titles()) !== 'First|Second') fail(`Move section up: got ${await titles()}`)
  await page.getByLabel('Section title').press('Escape')

  // Moving rows between sections: keyboard at the edge of a section, and dragging.
  // A is the last row of section 1: Arrow Down moves it to the top of section 2 (which has an empty row).
  await page.locator('.sec').nth(0).locator('li [data-handle-id]').nth(2).focus()
  await page.keyboard.press('Alt+ArrowDown')
  if ((await textsOf(0)) !== 'BC' || (await textsOf(1)) !== 'A_') fail(`keyboard to next section: got ${await textsOf(0)} / ${await textsOf(1)}`)
  // Drag B with its indented C to the end of section 2.
  const lastRow = await rowsOf(1).last().boundingBox()
  await dragTo(page.locator('.sec').nth(0).locator('li [data-handle-id]').first(), lastRow.y + lastRow.height + 2)
  if ((await textsOf(0)) !== '' || (await textsOf(1)) !== 'A_BC') fail(`drag group to other section: got ${await textsOf(0)} / ${await textsOf(1)}`)
  if (!(await rowsOf(1).nth(3).evaluate((e) => e.classList.contains('bullet')))) fail('C lost its indent when moved between sections')
  // Drag A into the now empty section 1.
  const empty = await page.locator('.sec').nth(0).locator('ul.run').boundingBox()
  await dragTo(page.locator('.sec').nth(1).locator('li [data-handle-id]').first(), empty.y + empty.height / 2)
  if ((await textsOf(0)) !== 'A' || (await textsOf(1)) !== '_BC') fail(`drag into empty section: got ${await textsOf(0)} / ${await textsOf(1)}`)

  // The app menu opens over the sticky bar of the open checklist, not behind it.
  // Phone width: on a wide window the bar does not reach the menu.
  await page.setViewportSize({ width: 465, height: 800 })
  await page.getByRole('button', { name: 'Menu', exact: true }).click()
  const covered = await page.getByRole('menuitem').evaluateAll((items) => items.filter((e) => {
    const r = e.getBoundingClientRect()
    return !e.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))
  }).map((e) => e.textContent.trim()))
  if (covered.length) fail(`app menu items hidden behind the page: ${covered.join(', ')}`)
  await page.keyboard.press('Escape')
  await page.setViewportSize(wide)

  // Release (Revisions) asks first, locks the list and leaves edit mode; Edit then asks to start the next draft.
  for (const name of [/^Release/, /^Delete draft/, /^New draft/]) if (await page.locator('.sticky-head').getByRole('button', { name }).count()) fail(`${name} should be in the Revisions dialog only`)
  if (await page.locator('.change-bar, .gone').count()) fail('a checklist that was never released has no changes to show')
  await page.getByRole('button', { name: 'Done editing', exact: true }).click()
  await checklistAction(page, 'Revisions')
  await revLine.getByRole('button', { name: 'Release v12' }).click()
  await page.getByRole('dialog', { name: 'Release v12?' }).getByRole('button', { name: 'Release v12' }).click()
  if (await page.locator('dialog[open]').count()) fail('releasing should close the dialogs')
  if (!(await page.getByRole('button', { name: 'Edit', exact: true }).count())) fail('Release should end edit mode')
  await checklistAction(page, 'Checklist details')
  const why = details.getByText("v12 is released, so its details can't be changed")
  if (await why.count()) fail('the tip about locked details should wait for an attempt to change them')
  await details.getByLabel('Title', { exact: true }).click()
  await why.waitFor({ timeout: 3000 }).catch(() => fail('clicking a locked detail should say why it is locked'))
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/locked.png` })
  await page.keyboard.press('Tab')
  if (await why.count()) fail('the tip about locked details should go when the field is left')
  await page.keyboard.type('x')
  if (!(await why.count()) || (await details.getByLabel('Aircraft', { exact: true }).inputValue()).includes('x')) fail('typing in a locked detail should change nothing and say why')
  if (process.env.SHOTS) {
    await page.setViewportSize({ width: 360, height: 640 })
    await details.getByLabel('Additional footer').click()
    await page.screenshot({ path: `${process.env.SHOTS}/locked-phone.png` })
    await page.setViewportSize({ width: 1280, height: 720 })
  }
  if (!(await details.getByLabel('Title', { exact: true }).evaluate((e) => e.readOnly))) fail('a released checklist should be read-only')
  await details.getByRole('button', { name: 'Close' }).click()
  await page.getByRole('button', { name: 'Edit', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Start draft v13' }).click()
    .catch(() => fail('Edit on a released checklist should offer to start draft v13'))
  if (!(await page.locator('.editbar').textContent()).includes('Editing v13')) fail('Start draft did not open edit mode on v13')
  // The draft is beside the released version (ADR 0009), which is still what runs.
  await page.getByRole('button', { name: 'Done editing', exact: true }).click()
  await page.getByText('v12 is the version to use').waitFor({ timeout: 3000 }).catch(() => fail('a draft should say which version to use'))
  await page.getByRole('button', { name: 'Open v12' }).click()
  await page.getByText('Draft v13 is being prepared').waitFor({ timeout: 3000 }).catch(() => fail('the released version should mention the draft'))
  await page.getByRole('button', { name: 'Edit', exact: true }).click()
  if (!(await page.locator('.editbar').textContent()).includes('Editing v13')) fail('Edit should open the draft that exists')

  // Changes since the released version show while editing: a bar with details, and removed rows struck through.
  {
    const bars = page.locator('.change-bar')
    const gone = page.locator('.run li.gone')
    if (await bars.count() || await gone.count()) fail('a draft without changes should have no marks')
    const victim = (await rowsOf(1).last().locator('.text').textContent()).trim()
    await rowsOf(1).last().locator('.row-grab').click()
    await page.getByRole('button', { name: 'Delete item' }).click()
    await page.getByRole('dialog', { name: 'Delete item?' }).getByRole('button', { name: 'Delete item' }).click()
    if ((await gone.locator('.text del').allTextContents()).join() !== victim) fail(`the removed row ${victim} should be struck through in its place`)
    if (!(await gone.locator('.text del').evaluate((e) => getComputedStyle(e).textDecorationLine.includes('line-through')))) fail('a removed row should have a line through it')
    if (await gone.locator('button:not(.change-bar)').count()) fail('a removed row should not be editable')
    await gone.getByRole('button', { name: 'Change: Item removed' }).waitFor({ timeout: 3000 }).catch(() => fail('a removed row should have a bar'))
    await rowBtn(0).click()
    await itemText.fill('A new text')
    await page.keyboard.press('Escape')
    const bar = rowsOf(0).locator('.change-bar')
    await bar.waitFor({ timeout: 3000 }).catch(() => fail('a changed row should have a bar'))
    if ((await bars.count()) !== 2 || (await bar.getAttribute('aria-label')) !== 'Change: Text was A') fail(`only the changed and the removed row should have a bar: ${await bars.evaluateAll((b) => b.map((x) => x.getAttribute('aria-label')))}`)
    const tip = bar.locator('.tip')
    if (await tip.isVisible()) fail('the details of a change should wait for the pointer')
    await bar.hover()
    if (!(await tip.isVisible())) fail('hovering the bar should show the details')
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/edit-changes.png` })
    await page.mouse.move(600, 5)
    if (await tip.isVisible()) fail('the details should go when the pointer leaves the bar')
    await page.getByRole('button', { name: 'Undo', exact: true }).click()
    await page.getByRole('button', { name: 'Undo', exact: true }).click()
    if (await bars.count() || await gone.count()) fail('Undo should take the marks away too')
  }

  // Caution notes and Notes sections: shown in print, but no tick boxes when running (checked at the end).
  await rowBtn(0).click()
  await pickType('Caution')
  await page.locator('.head-btn').nth(1).click()
  await secEdit.getByRole('button', { name: /^Box style/ }).click()
  await page.getByRole('option', { name: 'Notes' }).click()
  if (!(await secEdit.getByRole('button', { name: 'Box style: Notes' }).count())) fail('section style did not change to Notes')
  await page.getByRole('button', { name: 'Done editing', exact: true }).click()

  await checklistAction(page, 'Print or export PDF / Word')
  await page.locator('.sheet').first().waitFor({ timeout: 5000 }).catch(() => fail('print preview rendered no pages'))
  if (!(await page.locator('.sheet .page-header img').count())) fail('logo missing from printed header')
  if (!(await page.locator('.sheet .page-header .draft').count())) fail('DRAFT missing from the printed header of a draft')
  if (!(await page.locator('.sheet .cl-row.caution').count())) fail('caution row not highlighted in print')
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

  // Back in Print returns to where it was opened (the draft in Run here), and from there to the list.
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await page.getByText('Draft v13, not released').waitFor({ timeout: 3000 }).catch(() => fail('Back from print did not return to the draft'))
  if (!(await page.getByRole('button', { name: 'Edit', exact: true }).isVisible())) fail('Back from print should return to Run')
  await page.goBack()
  await page.getByRole('button', { name: 'New checklist' }).waitFor({ timeout: 3000 }).catch(() => fail('Back from the draft after printing did not return to the list'))
  await page.locator('.card').first().getByRole('button', { name: 'Edit checklist' }).click()
  await page.goBack()
  await page.getByRole('button', { name: 'New checklist' }).waitFor({ timeout: 3000 }).catch(() => fail('Back from edit did not return to the list'))
  if (!page.url().startsWith(BASE)) fail(`Back left the app: ${page.url()}`)

  // Run: the caution note (A) and the Notes section (_, B, C) have no tick boxes, so nothing is to do.
  // They are in the draft; Run opens the released version, which has a link to it.
  await page.locator('.card').first().getByRole('button', { name: 'Run checklist' }).click()
  await page.getByRole('button', { name: 'Open draft v13' }).click()
  await page.getByText('v12 is the version to use').waitFor({ timeout: 3000 }).catch(() => fail('Open draft did not open the draft'))
  const ticks = await page.locator('.run input[type=checkbox]').count()
  if (ticks !== 0) fail(`notes and Notes sections should have no tick boxes, found ${ticks}`)
  if (!(await page.locator('.run .caution').count())) fail('caution row not shown when running')
  if (!(await page.locator('.progress').textContent()).startsWith('0 / 0')) fail(`progress should count steps only: ${await page.locator('.progress').textContent()}`)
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
  // App menu (☰ in the header): New, Import, Export, Back up, Logo, About; the light switch stays outside it.
  await page.getByRole('button', { name: 'Menu', exact: true }).click()
  const menuNames = await page.getByRole('menu', { name: 'Menu' }).getByRole('menuitem').allTextContents()
  if (menuNames.join('|') !== 'New checklist|Import checklists|Export checklists|Back up all checklists|Logo|About UAV Checklist') fail(`app menu items: ${menuNames.join('|')}`)
  await page.keyboard.press('Escape')
  if (!(await page.locator('header').getByRole('button', { name: /^Switch to (dark|light) mode$/ }).count())) fail('the light switch should stay in the header')
  if (await page.getByRole('button', { name: 'Add to Home Screen' }).count()) fail('Add to Home Screen should only show on iOS')

  // Word import: one file at a time, reviewed before anything is saved (invented content only).
  {
    const word = (name, header) => ({
      name, mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      buffer: Buffer.from(fakeDocx(table('Black', row(title('Before flight')), row('Lens\tCLEAN'), row(cell(para('Limits') + bullet('Range\tSET'))), row(cell('Go on\tHOLD', '92D050'))),
        { header, logo: PNG, comments: 'Ask Kim about this' })),
    })
    const chooseFiles = async (...files) => {
      await page.getByRole('button', { name: 'Menu', exact: true }).click()
      const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('menuitem', { name: 'Import checklists' }).click()])
      await fc.setFiles(files)
    }
    const review = page.getByRole('heading', { name: 'Review Word import' })
    const importWord = async (file) => {
      await chooseFiles(file)
      await review.waitFor({ timeout: 5000 }).catch(() => fail('Word import review did not open'))
    }
    const cards = await page.locator('.card').count()
    await chooseFiles({ name: 'bad.docx', mimeType: '', buffer: Buffer.from('not a Word file') })
    await page.getByRole('alert').filter({ hasText: 'bad.docx' }).waitFor({ timeout: 5000 }).catch(() => fail('unreadable Word file not reported'))
    await chooseFiles(word('one.docx', '\tWORD-1\tv1'), word('two.docx', '\tWORD-2\tv1'))
    await page.getByRole('alert').filter({ hasText: 'one Word file at a time' }).waitFor({ timeout: 5000 }).catch(() => fail('choosing two Word files should say to choose one'))
    if ((await review.count()) || (await page.locator('.card').count()) !== cards) fail('choosing two Word files should import neither')
    await importWord(word('one.docx', '\tWORD-1\tK4\tv4'))
    if (await page.getByRole('alert').count()) fail('an earlier import error should go away')
    if (!(await page.getByText('Ask Kim about this').isVisible())) fail('Word comment not listed in the review')
    if (!(await page.getByRole('img', { name: 'Logo from the Word file' }).evaluate((img) => img.src.startsWith('data:image/png') && img.naturalWidth > 0))) fail('logo from the Word file not shown')
    if ((await page.getByLabel('Class', { exact: true }).inputValue()) !== 'K4') fail('class not read from the Word header')
    // Only the uncertain row is shown, with its neighbours: here the row before, as it is the last one.
    const reviewed = (await page.locator('.rows li .text').allTextContents()).map((t) => t.replace(' (note)', ''))
    if (reviewed.length !== 2 || reviewed[1] !== 'Go on') fail(`review should show the uncertain row and the one before: ${reviewed.join(' | ')}`)
    if (!(await page.locator('.rows .hidden-rows').count())) fail('review should say that rows are left out')
    if (!(await page.getByText(/All \d+ rows are imported/).isVisible())) fail('review should say that all rows are imported')
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/word.png`, fullPage: true })
    await page.getByRole('combobox', { name: 'Item type of Go on' }).selectOption('note')
    await page.getByLabel('Title').fill('Word one')
    await page.getByRole('button', { name: 'Import as draft' }).click()
    await page.locator('.card').filter({ hasText: 'Word one' }).waitFor({ timeout: 3000 }).catch(() => fail('the Word checklist was not imported'))
    // The logo in the Word file never replaces the user's own without asking.
    const wordLogo = page.getByRole('status').filter({ hasText: 'An imported file has another logo' })
    await wordLogo.waitFor({ timeout: 3000 }).catch(() => fail('another logo in a Word file should ask which one to use'))
    await wordLogo.getByRole('button', { name: 'Choose logo' }).click()
    const wordPick = page.getByRole('dialog', { name: 'Choose one logo' })
    if (!(await wordPick.getByRole('radio', { name: 'From Word one' }).count())) fail('the logo from the Word file is not offered')
    if (!(await wordPick.getByRole('radio', { name: 'Current logo' }).isChecked())) fail('the current logo should be preselected after a Word import')
    await wordPick.getByRole('button', { name: 'Use this logo' }).click()
    await importWord(word('two.docx', '\tWORD-2\tv1'))
    await page.goBack() // Back cancels
    await page.getByRole('heading', { name: 'Checklists' }).waitFor({ timeout: 3000 }).catch(() => fail('Back did not leave the Word review'))
    if ((await page.locator('.card').count()) !== cards + 1) fail('exactly one Word checklist should have been imported')
    // A reload during the review saves nothing and returns to the list.
    await importWord(word('three.docx', '\tWORD-3\tv1'))
    await page.reload()
    await page.getByRole('heading', { name: 'Checklists' }).waitFor({ timeout: 3000 }).catch(() => fail('reload during the Word review did not return to the list'))
    if ((await page.locator('.card').count()) !== cards + 1) fail('a reload during the review should not import anything')
    const imported = page.locator('.card').filter({ hasText: 'Word one' })
    if (!(await imported.textContent()).includes('v4')) fail('imported Word checklist not saved with its version')
    await imported.locator('.card-main').click()
    if ((await page.locator('.run input[type=checkbox]').count()) !== 2) fail('type chosen in the review was not kept, or a heading got a tick box')
    await checklistAction(page, 'Checklist details')
    const dlg = page.getByRole('dialog', { name: 'Checklist details' })
    await dlg.getByLabel('Class', { exact: true }).fill('K2')
    await dlg.getByLabel('Aircraft', { exact: true }).fill('Quad')
    await dlg.getByRole('button', { name: 'Close' }).click()
    await page.getByText(/^Quad · K2 · v4 · DRAFT$/).waitFor({ timeout: 3000 }).catch(() => fail('the class should be between the aircraft and the version under the title'))
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/class.png` })
    await checklistAction(page, 'Print or export PDF / Word')
    const head = page.locator('.sheet .page-header').first()
    await head.waitFor({ timeout: 5000 }).catch(() => fail('print preview of the Word checklist rendered no pages'))
    if ((await head.locator('.safety-class').textContent()) !== 'K2') fail('class not printed')
    if (!(await head.evaluate((h) => [...h.querySelectorAll('.rev, .safety-class')].every((e) => e.getBoundingClientRect().bottom <= h.getBoundingClientRect().bottom + 1)))) fail('the class does not fit in the header')
    await page.goBack()
    await page.getByText(/^Quad · K2 · v4 · DRAFT$/).waitFor({ timeout: 3000 }).catch(() => fail('Back did not return to the checklist after printing'))
    await page.goBack()
    await page.getByRole('heading', { name: 'Checklists' }).waitFor({ timeout: 3000 }).catch(() => fail('Back did not return to the list after printing'))
  }

  // iPhone (not installed): the header offers the steps to add the app to the home screen.
  const ios = await browser.newContext({ ...devices['iPhone 13'] })
  const blockedIos = await guardNetwork(ios, ownFiles)
  await ios.route(`${BASE}**`, async (route) => {
    const r = await route.fetch()
    await route.fulfill({ response: r, headers: { ...r.headers(), 'content-security-policy': csp } })
  })
  const phone = await ios.newPage()
  phone.on('pageerror', (e) => errors.push(e.message))
  await phone.goto(BASE)
  await phone.getByRole('button', { name: 'Menu', exact: true }).click()
  await phone.getByRole('menuitem', { name: 'Add to Home Screen' }).click({ timeout: 5000 }).catch(() => fail('no Add to Home Screen in the menu on iPhone'))
  const addDialog = phone.getByRole('dialog', { name: 'Add to Home Screen' })
  await addDialog.waitFor({ timeout: 3000 }).catch(() => fail('Add to Home Screen steps did not open'))
  await addDialog.getByRole('button', { name: 'OK' }).click()
  if (await addDialog.isVisible()) fail('Add to Home Screen dialog did not close')

  // Touch (phone): tap edits a row, a quick swipe scrolls and moves nothing, hold then drag moves it.
  {
    const run = await phone.locator('.card-main').first()
    await run.click()
    await phone.getByRole('button', { name: 'Edit', exact: true }).click()
    await phone.getByRole('dialog').getByRole('button', { name: /^Start draft/ }).click()
    const rows = phone.locator('.sec').first().locator('li[data-sortable-item]')
    // Formatting buttons are finger-sized (44 px) on a touch screen.
    await rows.first().locator('.row-grab').click()
    const fmtH = await phone.getByRole('toolbar', { name: 'Formatting' }).getByRole('button').first().evaluate((e) => e.getBoundingClientRect().height)
    if (fmtH < 44) fail(`formatting buttons should be 44 px on touch screens, are ${fmtH}`)
    // iOS Safari zooms in on a focused field under 16 px and stays zoomed (width no longer fits):
    // every text field is at least 16 px on touch screens: the row being edited and Checklist details.
    const smallFields = (scope) => scope.locator('input:not([type=checkbox]):not([type=file]), textarea, select, [contenteditable]')
      .evaluateAll((els) => els.filter((e) => e.getClientRects().length && parseFloat(getComputedStyle(e).fontSize) < 16)
        .map((e) => `${e.tagName.toLowerCase()}[${e.getAttribute('aria-label') ?? e.closest('label')?.textContent.trim().slice(0, 20) ?? ''}] ${getComputedStyle(e).fontSize}`))
    const rowSmall = await smallFields(phone.locator('main'))
    if (rowSmall.length) fail(`fields under 16 px on a phone (iOS zooms in): ${rowSmall.join(', ')}`)
    await phone.getByRole('button', { name: 'Checklist details', exact: true }).first().click()
    const phoneDetails = phone.getByRole('dialog', { name: 'Checklist details' })
    await phoneDetails.waitFor({ timeout: 3000 }).catch(() => fail('Checklist details did not open on a phone'))
    const detailsSmall = await smallFields(phoneDetails)
    if (detailsSmall.length) fail(`Checklist details fields under 16 px on a phone (iOS zooms in): ${detailsSmall.join(', ')}`)
    await phone.keyboard.press('Escape')
    await phoneDetails.waitFor({ state: 'hidden', timeout: 3000 }).catch(() => fail('Checklist details did not close on a phone'))
    if (!(await phone.locator('.active-editor').count())) await rows.first().locator('.row-grab').click()
    // …in a bar floating above the row, clear of iOS's Cut / Copy / Paste menu under the selection.
    const barBottom = await phone.getByRole('toolbar', { name: 'Formatting' }).evaluate((e) => e.getBoundingClientRect().bottom)
    const textTop = await phone.getByLabel('Item text').evaluate((e) => e.getBoundingClientRect().top)
    if (barBottom > textTop) fail(`on touch screens the formatting bar should float above the text (bar bottom ${barBottom}, text top ${textTop})`)
    // The Symbol button sits in that bar, second to last (just before Undo), finger-sized.
    const barOrder = await phone.getByRole('toolbar', { name: 'Formatting' }).evaluate((bar) =>
      [...bar.querySelectorAll('button[aria-label]')].filter((b) => b.getClientRects().length)
        .map((b) => ({ name: b.getAttribute('aria-label'), x: b.getBoundingClientRect().left, h: b.getBoundingClientRect().height }))
        .sort((p, q) => p.x - q.x))
    const order = barOrder.map((b) => b.name.split(' (')[0])
    if (order.at(-2) !== 'Insert symbol' || order.at(-1) !== 'Undo') fail(`floating bar on a phone should end with Symbol, Undo: ${order.join(', ')}`)
    if (barOrder.find((b) => b.name === 'Insert symbol').h < 44) fail('the Symbol button should be 44 px on touch screens')
    // Its menu opens on the side that fits the screen.
    await phone.getByRole('button', { name: 'Insert symbol' }).click()
    const menuBox = await phone.getByRole('menu', { name: 'Insert symbol' }).boundingBox()
    const vw = phone.viewportSize().width
    if (!menuBox || menuBox.x < 0 || menuBox.x + menuBox.width > vw) fail(`the Symbol menu should fit on a phone screen: ${JSON.stringify(menuBox)} in ${vw}`)
    await phone.getByRole('button', { name: 'Insert symbol' }).click()
    await phone.getByRole('button', { name: 'Done with this item' }).click()
    const names = () => rows.evaluateAll((els) => els.map((e) => e.querySelector('.text')?.textContent.trim().slice(0, 8)).join('|'))
    const before = await names()
    const cdp = await ios.newCDPSession(phone)
    const touchAt = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })
    const box = await rows.last().locator('.row-grab').boundingBox()
    const x = box.x + 40; const y = box.y + box.height / 2
    // Quick swipe: no hold, so nothing is lifted.
    await touchAt('touchStart', x, y)
    for (let i = 1; i <= 5; i++) await touchAt('touchMove', x, y - i * 20)
    await touchAt('touchEnd')
    if ((await names()) !== before) fail(`a quick swipe moved a row: ${await names()}`)
    // Hold, then drag the last row of the section to the top (the swipe scrolled: measure again).
    await phone.waitForTimeout(800) // let the swipe's scroll finish
    await phone.evaluate(() => scrollTo(0, 0))
    const top = await rows.first().boundingBox()
    const held = await rows.last().locator('.row-grab').boundingBox()
    const y2 = held.y + held.height / 2
    await touchAt('touchStart', x, y2)
    await phone.waitForTimeout(550)
    if (!(await rows.last().evaluate((e) => e.classList.contains('dragging')))) fail('holding a row did not lift it for dragging')
    for (let i = 1; i <= 10; i++) await touchAt('touchMove', x, y2 + ((top.y - 10 - y2) * i) / 10)
    await touchAt('touchEnd')
    const after = await names()
    if (after === before || after.split('|')[0] !== before.split('|').at(-1)) fail(`hold and drag did not move the row to the top: ${after}`)
    if (await phone.locator('.active-editor').count()) fail('a drag should not also open the row for editing')
    await rows.nth(1).locator('.row-grab').tap()
    await phone.locator('.active-editor').waitFor({ timeout: 3000 }).catch(() => fail('tapping a row on a phone did not edit it'))
  }
  // Detach the CSP route first: the service worker may still be precaching, and closing
  // under an in-flight route.fulfill throws "Fetch response has been disposed".
  await ios.unrouteAll({ behavior: 'ignoreErrors' })
  await ios.close()

  // Logo size (image.ts): a logo is stored no larger than it can print (40 x 10 mm at 600 dpi),
  // photo-like logos as JPEG; logos stored by older versions are shrunk; PDF and Word still export.
  {
    const lctx = await browser.newContext({ acceptDownloads: true, reducedMotion: 'reduce' })
    const blockedLogo = await guardNetwork(lctx, ownFiles)
    await lctx.route(`${BASE}**`, async (route) => {
      const r = await route.fetch()
      await route.fulfill({ response: r, headers: { ...r.headers(), 'content-security-policy': csp } })
    })
    const p = await lctx.newPage()
    p.on('pageerror', (e) => errors.push(e.message))
    await p.goto(BASE)
    // A big photo-like logo (gradient + noise) and a very wide flat one, drawn in the page.
    const makeLogo = (w, h, photo) => p.evaluate(([w, h, photo]) => {
      const c = Object.assign(document.createElement('canvas'), { width: w, height: h })
      const g = c.getContext('2d')
      if (photo) {
        const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#0a3d91'); gr.addColorStop(1, '#f2a900')
        g.fillStyle = gr; g.fillRect(0, 0, w, h)
        for (let i = 0; i < 300; i++) { g.fillStyle = `hsla(${i * 7},70%,50%,.2)`; g.beginPath(); g.arc((i * 97) % w, (i * 53) % h, h / 6, 0, 7); g.fill() }
      }
      g.fillStyle = '#123'; g.font = `bold ${h * 0.6}px sans-serif`; g.fillText('Logo test', w * 0.05, h * 0.75)
      return c.toDataURL('image/png')
    }, [w, h, photo])
    const size = (url) => p.evaluate(async (u) => { const i = new Image(); i.src = u; await i.decode(); return [i.naturalWidth, i.naturalHeight] }, url)
    const storedLogo = () => p.evaluate(() => JSON.parse(localStorage.getItem('uav-checklist:v1')).logo)

    await p.getByRole('button', { name: 'New checklist' }).click()
    await p.getByRole('dialog', { name: 'Checklist details' }).getByLabel('Title', { exact: true }).fill('Logo size')
    await p.keyboard.press('Escape')
    await p.getByRole('button', { name: 'Menu', exact: true }).click()
    await p.getByRole('menuitem', { name: 'Logo' }).click()
    const dlg = p.getByRole('dialog', { name: 'Logo', exact: true })
    const photo = await makeLogo(3000, 1000, true)
    await dlg.locator('input[type=file][accept="image/*"]').setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: Buffer.from(photo.split(',')[1], 'base64') })
    await dlg.locator('.logo-pick img').waitFor({ timeout: 5000 })
    await p.waitForTimeout(200)
    let logo = await storedLogo()
    const [pw, ph] = await size(logo)
    if (pw > 945 || ph > 236) fail(`a large logo should be stored at most 945 x 236 px, is ${pw} x ${ph}`)
    if (!logo.startsWith('data:image/jpeg')) fail('a photo-like logo should be stored as JPEG')
    if (logo.length > photo.length / 4) fail(`the stored logo should be much smaller (${logo.length} vs ${photo.length} chars)`)
    const wide = await makeLogo(4000, 300, false)
    await dlg.locator('input[type=file][accept="image/*"]').setInputFiles({ name: 'wide.png', mimeType: 'image/png', buffer: Buffer.from(wide.split(',')[1], 'base64') })
    await p.waitForFunction((before) => JSON.parse(localStorage.getItem('uav-checklist:v1')).logo !== before, logo)
    logo = await storedLogo()
    const [ww, wh] = await size(logo)
    if (ww > 945 || !logo.startsWith('data:image/png')) fail(`a wide flat logo should be a PNG at most 945 px wide, is ${ww} x ${wh} ${logo.slice(0, 16)}`)
    await p.keyboard.press('Escape')

    // A logo stored by an older version (full size): shrunk in the background when the app opens.
    await p.evaluate((big) => {
      const d = JSON.parse(localStorage.getItem('uav-checklist:v1'))
      delete d.logo
      d.schemaVersion = 7 // each checklist had its own logo
      d.checklists.find((c) => c.title === 'Logo size').logo = big
      localStorage.setItem('uav-checklist:v1', JSON.stringify(d))
    }, photo)
    await p.reload()
    await p.waitForFunction((n) => (JSON.parse(localStorage.getItem('uav-checklist:v1')).logo?.length ?? Infinity) < n / 4, photo.length, { timeout: 5000 })
      .catch(() => fail('a large stored logo was not shrunk when the app opened'))

    // Older data with different logos: none is used until the user chooses one; the choice survives a reload.
    await p.evaluate((other) => {
      const d = JSON.parse(localStorage.getItem('uav-checklist:v1'))
      const mine = d.checklists.find((c) => c.title === 'Logo size')
      mine.logo = d.logo
      d.checklists.push({ ...mine, id: 'other', title: 'Other logo', logo: other })
      delete d.logo
      d.schemaVersion = 7
      localStorage.setItem('uav-checklist:v1', JSON.stringify(d))
    }, wide)
    await p.reload()
    const logoBanner = p.getByRole('status').filter({ hasText: 'Your checklists have different logos' })
    await logoBanner.waitFor({ timeout: 3000 }).catch(() => fail('different logos in older data should ask for a choice'))
    await p.reload()
    await logoBanner.getByRole('button', { name: 'Choose logo' }).click()
    const chooser = p.getByRole('dialog', { name: 'Choose one logo' })
    if ((await chooser.getByRole('radio').count()) !== 3) fail('the logo choice should offer both logos and No logo')
    await chooser.getByRole('button', { name: 'Use this logo' }).click()
    if (!(await chooser.getByRole('alert').count())) fail('nothing chosen should give an error, not remove the logos')
    await chooser.getByRole('radio', { name: /From Logo size/ }).check()
    await chooser.getByRole('button', { name: 'Use this logo' }).click()
    if (await logoBanner.count()) fail('the logo question should go once answered')
    await p.waitForFunction(() => { const d = JSON.parse(localStorage.getItem('uav-checklist:v1')); return d.logo?.startsWith('data:image/jpeg') && !d.logoChoices }, null, { timeout: 3000 })
      .catch(() => fail('the chosen logo was not stored'))

    // PDF and Word still carry the (JPEG) logo.
    await p.evaluate(() => { const d = JSON.parse(localStorage.getItem('uav-checklist:v1')); return d.checklists.find((c) => c.title === 'Logo size').id })
      .then((id) => p.goto(`${BASE}#/print/${id}`))
    const [pdf] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Export PDF' }).click()])
    if (!readFileSync(await pdf.path()).includes('/DCTDecode')) fail('the PDF should embed the JPEG logo')
    const [word] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Export Word' }).click()])
    if (!readFileSync(await word.path()).includes('word/media/')) fail('the Word file should contain the logo')
    await lctx.unrouteAll({ behavior: 'ignoreErrors' })
    await lctx.close()
    blocked.push(...blockedLogo)
  }
  // Data safety: saved data that can't be read is kept untouched, failed saves are shown,
  // and all checklists can be backed up in one file (StorageBanner.svelte, persistence.ts).
  const safe = await browser.newContext({ acceptDownloads: true, reducedMotion: 'reduce' })
  const blockedSafe = await guardNetwork(safe, ownFiles)
  await safe.route(`${BASE}**`, async (route) => {
    const r = await route.fetch()
    await route.fulfill({ response: r, headers: { ...r.headers(), 'content-security-policy': csp } })
  })
  {
    const p = await safe.newPage()
    p.on('pageerror', (e) => errors.push(e.message))
    const KEY = 'uav-checklist:v1'
    const banner = p.getByRole('alert').filter({ hasText: /saved checklists|not saved/ })
    const downloaded = async (click) => {
      const [dl] = await Promise.all([p.waitForEvent('download'), click()])
      return { name: dl.suggestedFilename(), text: readFileSync(await dl.path(), 'utf8') }
    }
    await p.goto(BASE)
    // Back up all: one file with every checklist, which Import reads; the date is remembered.
    if (!(await p.getByText('Last backup: never').count())) fail('the list should say the checklists were never backed up')
    const cards = await p.locator('.card').count()
    const backup = await downloaded(async () => {
      await p.getByRole('button', { name: 'Menu', exact: true }).click()
      await p.getByRole('menuitem', { name: 'Back up all checklists' }).click()
    })
    if (!/^uav-checklists-backup-\d{4}-\d{2}-\d{2}\.json$/.test(backup.name)) fail(`backup file name: ${backup.name}`)
    if (JSON.parse(backup.text).checklists.length !== cards) fail('the backup should hold every checklist')
    if (await p.getByText('Last backup: never').count()) fail('the last backup date did not update')
    // Import (app menu) restores a backup: a deleted checklist comes back.
    await p.evaluate((k) => { const d = JSON.parse(localStorage.getItem(k)); d.checklists = []; localStorage.setItem(k, JSON.stringify(d)) }, KEY)
    await p.reload()
    await p.getByRole('button', { name: 'Menu', exact: true }).click()
    const [chooser] = await Promise.all([p.waitForEvent('filechooser'), p.getByRole('menuitem', { name: 'Import checklists' }).click()])
    await chooser.setFiles({ name: backup.name, mimeType: 'application/json', buffer: Buffer.from(backup.text) })
    await p.locator('.card').nth(cards - 1).waitFor({ timeout: 3000 }).catch(() => fail('importing the backup did not restore the checklists'))
    await p.getByRole('button', { name: 'Menu', exact: true }).click()
    const [bad] = await Promise.all([p.waitForEvent('filechooser'), p.getByRole('menuitem', { name: 'Import checklists' }).click()])
    await bad.setFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"foo":1}') })
    await p.getByRole('alert').filter({ hasText: 'Not a UAV checklist file' }).waitFor({ timeout: 3000 }).catch(() => fail('a bad import file should say why'))

    // Revision history (ADR 0009): release with a note, look at and print an old revision, go back to it, delete the draft.
    {
      const release = (id, revision, text, extra) => ({ id, title: 'History', revision, revisionDate: '2026-01-01', status: 'released', updatedAt: '',
        sections: [{ id: 's', title: 'Limits', items: [{ id: 'i', kind: 'check', text }] }], ...extra })
      const importList = async (...lists) => {
        await p.getByRole('button', { name: 'Menu', exact: true }).click()
        const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.getByRole('menuitem', { name: 'Import checklists' }).click()])
        await fc.setFiles({ name: 'history.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ kind: 'uav-checklist', schemaVersion: 9, checklists: lists })) })
      }
      const status = async (text) => p.getByRole('status').filter({ hasText: text }).waitFor({ timeout: 3000 }).catch(() => fail(`import should say: ${text}`))
      const menu = (name) => checklistAction(p, name)
      const card = p.locator('.card').filter({ hasText: 'History' })
      const exp = p.getByRole('dialog', { name: 'Export checklists' })
      const openExport = async () => { await p.getByRole('button', { name: 'Menu', exact: true }).click(); await p.getByRole('menuitem', { name: 'Export checklists' }).click() }
      const exportNow = () => Promise.all([p.waitForEvent('download'), exp.getByRole('button', { name: 'Export', exact: true }).click()])
      const row = (text) => p.locator('.run').getByText(text, { exact: true }).waitFor({ timeout: 3000 }).catch(() => fail(`expected the row ${text}`))
      await importList(release('hist', 4, 'Wind 10'))
      await status('1 checklist added.')
      await card.locator('.card-main').click()
      await p.locator('.run input[type=checkbox]').check()
      await p.getByRole('button', { name: 'Edit', exact: true }).click()
      await p.getByRole('dialog').getByRole('button', { name: 'Start draft v5' }).click()
      await p.locator('.row-grab').click()
      await p.getByLabel('Item text').fill('Wind 8')
      await p.getByRole('button', { name: 'Done editing', exact: true }).click()
      await menu('Revisions')
      await p.getByRole('dialog', { name: 'Revisions' }).getByRole('button', { name: 'Release v5' }).click()
      const rel = p.getByRole('dialog', { name: 'Release v5?' })
      const changes = await rel.getByRole('region', { name: 'Changes since v4' }).textContent()
      if (!/Changed\s*Limits\s*Wind 10.*Wind 8/s.test(changes)) fail(`release should show what changed: ${changes}`)
      await rel.getByLabel('What changed and why').fill('Lower wind limit')
      if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/release.png` })
      await rel.getByRole('button', { name: 'Release v5' }).click()
      await row('Wind 8')
      if (!(await p.locator('.run input[type=checkbox]').isChecked())) fail('ticks should follow a correction made during a run')
      // Change marks: off by default, and no question after releasing it oneself.
      if (await p.getByText('New revision').count()) fail('releasing should not announce the changes again')
      if (await p.locator('.change-bar, .gone').count()) fail('change marks should be off by default')
      await menu('Show changes since v4')
      const bar = p.locator('.run li .change-bar')
      await bar.waitFor({ timeout: 3000 }).catch(() => fail('a changed row should have a bar'))
      if (await bar.locator('.tip').isVisible()) fail('the details of a change should wait for the pointer')
      await bar.hover()
      if ((await bar.locator('.tip').innerText()).trim() !== 'Text was Wind 10') fail('hovering the bar should show how the row was')
      const ticked = await p.locator('.run li.done').count()
      await bar.click()
      if ((await p.locator('.run li.done').count()) !== ticked) fail('tapping the bar should not change the tick')
      if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/marks.png` })
      await p.getByRole('button', { name: 'Hide changes', exact: true }).click()
      if (await p.locator('.change-bar, .gone').count()) fail('Hide changes should remove the marks')
      // The toolbar shows the actions that fit, the rest is under ⋯, and it stays at the top.
      {
        const bar = p.locator('.sticky-head')
        const more = bar.getByRole('button', { name: 'Checklist actions' })
        if (await more.count()) fail('on a wide screen every action should be in the toolbar')
        await p.setViewportSize({ width: 360, height: 400 })
        await more.waitFor({ timeout: 3000 }).catch(() => fail('on a narrow screen the actions that do not fit should be under ⋯'))
        await more.click()
        if (!(await p.getByRole('menuitem', { name: 'Revisions' }).count()) || (await bar.getByRole('button', { name: 'Revisions' }).count())) fail('an action should be either in the toolbar or under ⋯')
        await p.keyboard.press('Escape')
        if (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)) fail('the toolbar makes a narrow page scroll sideways')
        await p.evaluate(() => { document.querySelector('main').style.minHeight = '1500px'; scrollTo(0, 500) })
        if (Math.abs((await bar.boundingBox()).y) > 1) fail('the toolbar should stay at the top while scrolling')
        await p.evaluate(() => { document.querySelector('main').style.minHeight = ''; scrollTo(0, 0) })
        await p.setViewportSize({ width: 1280, height: 720 })
        await more.waitFor({ state: 'detached', timeout: 3000 }).catch(() => fail('the actions should return to the toolbar when there is room'))
      }
      await menu('Revisions')
      const revs = p.getByRole('dialog', { name: 'Revisions' })
      const shown = await revs.getByRole('listitem').allTextContents()
      if (shown.length !== 2 || !/v5\s*Current.*Lower wind limit/s.test(shown[0]) || !/v4\s*Superseded/.test(shown[1])) fail(`revision list: ${shown.join(' | ')}`)
      if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/revisions.png` })
      await revs.getByRole('button', { name: /^v4/ }).click()
      await row('Wind 10')
      if (await p.locator('.run li.done').count()) fail('ticks of the current version should not show on an old one')
      await p.getByText('v4 is superseded.').waitFor({ timeout: 3000 }).catch(() => fail('an old revision should say it is superseded'))
      // It can be run, as a run of its own, and exported on its own.
      await p.locator('.run input[type=checkbox]').check()
      await p.getByText('Checklist complete (superseded v4).').waitFor({ timeout: 3000 }).catch(() => fail('a finished run of an old revision should say which one it was'))
      await openExport()
      if (!(await exp.getByLabel('A selected revision').isChecked()) || (await exp.getByLabel('Revision of History').inputValue()) !== '4') fail('export should start with the old revision on the screen')
      const [oldFile] = await exportNow()
      const oldOut = JSON.parse(readFileSync(await oldFile.path(), 'utf8')).checklists[0]
      if (oldFile.suggestedFilename() !== 'History_v4.json' || oldOut.revision !== 4 || oldOut.history || oldOut.draft) fail(`the file of an old revision should hold only that one: ${oldFile.suggestedFilename()}`)
      if (await p.getByRole('button', { name: 'Edit', exact: true }).count()) fail('an old revision should not be editable')
      if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/old.png` })
      if (process.env.SHOTS) {
        await p.setViewportSize({ width: 360, height: 640 })
        await p.screenshot({ path: `${process.env.SHOTS}/old-phone.png` })
        await menu('Revisions')
        await p.screenshot({ path: `${process.env.SHOTS}/revisions-phone.png` })
        await p.keyboard.press('Escape')
        await p.setViewportSize({ width: 1280, height: 720 })
      }
      await p.reload()
      await row('Wind 10') // the address keeps the revision
      await menu('Print or export PDF / Word')
      await p.locator('.sheet .page-header').getByText('SUPERSEDED').waitFor({ timeout: 5000 }).catch(() => fail('an old revision should print as SUPERSEDED'))
      if (process.env.SHOTS) await p.locator('.sheet').first().screenshot({ path: `${process.env.SHOTS}/print.png` })
      for (const [button, end] of [['Export PDF', '.pdf'], ['Export Word', '.docx']]) {
        const [d] = await Promise.all([p.waitForEvent('download', { timeout: 15000 }), p.getByRole('button', { name: button }).click()]).catch(() => [null])
        if (!d?.suggestedFilename().endsWith(end)) fail(`${button} of an old revision failed`)
        else if (process.env.SHOTS) await d.saveAs(`${process.env.SHOTS}/old${end}`)
      }
      // Back goes to the revision it was opened from, and the app's name in the header all the way to the list.
      await p.goBack()
      await row('Wind 10')
      await menu('Print or export PDF / Word')
      await p.locator('.sheet').first().waitFor({ timeout: 5000 })
      await p.getByRole('link', { name: 'UAV Checklist' }).click()
      await card.waitFor({ timeout: 3000 }).catch(() => fail('the header should lead from print to the list'))
      // From the list, Print goes back to the list.
      await card.getByRole('button', { name: 'Checklist actions' }).click()
      await p.getByRole('menuitem', { name: 'Print or export PDF / Word' }).click()
      await p.getByRole('button', { name: 'Back', exact: true }).click()
      await card.waitFor({ timeout: 3000 }).catch(() => fail('Back from print should return to the list it was opened from'))
      // The current revision printed with change marks: a bar, and what was removed last.
      await card.locator('.card-main').click()
      await p.locator('.run input[type=checkbox]').first().check()
      // A mouse click where the button is: Playwright's own click() may scroll the page first.
      await p.setViewportSize({ width: 1280, height: 250 })
      await p.evaluate(() => scrollTo(0, 60))
      const scrolled = await p.evaluate(() => scrollY)
      if (!scrolled) fail('the page should be long enough to scroll in this test')
      const printAt = await p.getByRole('button', { name: 'Print or export PDF / Word' }).boundingBox()
      await p.mouse.click(printAt.x + printAt.width / 2, printAt.y + printAt.height / 2)
      await p.locator('.sheet .cl-row').first().waitFor({ timeout: 5000 })
      if (await p.locator('.sheet .marked').count()) fail('a printout should have no change marks by default')
      await p.getByLabel('Mark changes since v4').check()
      await p.locator('.sheet .cl-row.marked').getByText('Wind 8').waitFor({ timeout: 5000 }).catch(() => fail('the changed row has no bar on the printout'))
      if (await p.locator('.sheet').getByText('Changes since').count()) fail('the printout should have only the bars, no list of changes')
      await p.getByLabel('Mark changes since v4').uncheck()
      await p.waitForFunction(() => !document.querySelector('.sheet .marked') && document.querySelector('.sheet .cl-row'), null, { timeout: 5000 }).catch(() => fail('the bars should go when turned off'))
      await p.getByRole('button', { name: 'Back', exact: true }).click()
      await row('Wind 8')
      if (!(await p.locator('.run input[type=checkbox]').first().isChecked())) fail('ticks should be kept while printing')
      await p.waitForFunction((y) => Math.abs(scrollY - y) < 2, scrolled, { timeout: 3000 }).catch(() => fail('Back from print should keep the scroll position'))
      await p.setViewportSize({ width: 1280, height: 720 })
      await p.getByRole('button', { name: 'Back to checklists' }).click()
      // Back to v4 as a new draft, then delete it: the current version is untouched.
      await card.locator('.card-main').click()
      await menu('Revisions')
      await revs.getByRole('button', { name: /^v4/ }).click()
      await p.getByRole('button', { name: 'New draft from v4' }).click()
      await p.getByRole('dialog').getByRole('button', { name: 'Start draft v6' }).click()
      await row('Wind 10')
      await p.getByRole('button', { name: 'Done editing', exact: true }).click()
      if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/draft.png` })
      await p.getByRole('button', { name: 'Back to checklists' }).click()
      if (!(await card.textContent()).includes('v5 · Draft v6')) fail(`the list should show both versions: ${await card.textContent()}`)
      // A file with another draft: the user's own is only replaced if they say so; a changed released version never is.
      await importList(release('hist', 6, 'Wind 6', { status: 'draft' }))
      const two = p.getByRole('dialog', { name: /Two drafts/ })
      await two.waitFor({ timeout: 3000 }).catch(() => fail('two drafts should be a question'))
      await p.keyboard.press('Escape')
      await p.getByRole('alert').filter({ hasText: 'You cancelled the import' }).waitFor({ timeout: 3000 }).catch(() => fail('Escape should cancel the import'))
      await importList(release('hist', 6, 'Wind 6', { status: 'draft' }))
      await two.getByRole('button', { name: 'Keep my draft' }).click()
      await status('your own draft was kept')
      // The same version with other content: shown, and taken in as a draft only if the user says so.
      const conflict = p.getByRole('dialog', { name: /Two versions of v5/ })
      const importConflict = async () => {
        await importList(release('hist', 5, 'Wind 99'))
        await conflict.waitFor({ timeout: 3000 }).catch(() => fail('a released version with other content should be a question'))
      }
      const histNow = () => p.evaluate(() => JSON.parse(localStorage.getItem('uav-checklist:v1')).checklists.find((c) => c.id === 'hist'))
      const before = await histNow()
      await importConflict()
      const differs = await conflict.getByRole('region', { name: "The file's version compared with yours" }).textContent()
      if (!/Wind 8.*Wind 99/s.test(differs)) fail(`the conflict should show what differs: ${differs}`)
      if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/conflict-draft.png` })
      await conflict.getByRole('button', { name: 'Keep only mine' }).click()
      await status('v5 in the file was not imported, yours was kept')
      if (JSON.stringify(await histNow()) !== JSON.stringify(before)) fail('keeping my version should change nothing')
      await card.locator('.card-main').click()
      await row('Wind 8')
      await p.getByRole('button', { name: 'Open draft v6' }).click()
      await row('Wind 10')
      await menu('Revisions')
      if (process.env.SHOTS) {
        await p.screenshot({ path: `${process.env.SHOTS}/revisions-draft.png` })
        await p.setViewportSize({ width: 360, height: 640 })
        await p.screenshot({ path: `${process.env.SHOTS}/revisions-draft-phone.png` })
        await p.setViewportSize({ width: 1280, height: 720 })
      }
      // Each revision's frame holds its buttons too, also when they wrap on a phone.
      await p.setViewportSize({ width: 360, height: 640 })
      if (!(await revs.getByRole('listitem').evaluateAll((rows) => rows.every((li) => {
        const f = li.getBoundingClientRect()
        return parseFloat(getComputedStyle(li).borderTopWidth) >= 1 && [...li.querySelectorAll('button')].every((b) => { const r = b.getBoundingClientRect(); return r.top >= f.top && r.bottom <= f.bottom && r.left >= f.left && r.right <= f.right })
      })))) fail('the frame of a revision should hold its buttons')
      if (!(await revs.getByRole('listitem').evaluateAll((rows) => rows.every((li) => new Set([...li.querySelectorAll('button:not(.open)')].map((b) => Math.round(b.getBoundingClientRect().top))).size <= 1)))) fail('the buttons of a revision should stay on one line')
      if (new Set(await revs.locator('.date').evaluateAll((ds) => ds.map((d) => Math.round(d.getBoundingClientRect().left)))).size !== 1) fail('the dates should line up as a column (phone)')
      await p.setViewportSize({ width: 1280, height: 720 })
      if (new Set(await revs.locator('.date').evaluateAll((ds) => ds.map((d) => Math.round(d.getBoundingClientRect().left)))).size !== 1) fail('the dates should line up as a column (wide)')
      await revs.getByRole('button', { name: 'Delete draft v6' }).click()
      await p.getByRole('dialog', { name: 'Delete draft v6?' }).getByRole('button', { name: 'Delete draft' }).click()
      await revs.getByRole('button', { name: 'Close' }).click()
      await row('Wind 8')
      if (await p.getByText('is being prepared').count()) fail('the draft was not deleted')
      if (await p.locator('dialog[open]').count()) fail('no dialog should open after deleting a draft')
      await p.getByRole('button', { name: 'Back to checklists' }).click()
      await importConflict()
      if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/conflict.png` })
      await conflict.getByRole('button', { name: 'Add as draft v6' }).click()
      await status('v5 in the file was added as draft v6')
      await card.locator('.card-main').click()
      await row('Wind 8')
      await p.getByRole('button', { name: 'Open draft v6' }).click()
      await row('Wind 99')
      await menu('Revisions')
      if (process.env.SHOTS) {
        await p.screenshot({ path: `${process.env.SHOTS}/revisions-draft.png` })
        await p.setViewportSize({ width: 360, height: 640 })
        await p.screenshot({ path: `${process.env.SHOTS}/revisions-draft-phone.png` })
        await p.setViewportSize({ width: 1280, height: 720 })
      }
      await revs.getByRole('button', { name: 'Delete draft v6' }).click()
      await p.getByRole('dialog', { name: 'Delete draft v6?' }).getByRole('button', { name: 'Delete draft' }).click()
      await revs.getByRole('button', { name: 'Close' }).click()
      await row('Wind 8')
      // Export: the current version, with the history if asked for.
      await openExport()
      if (!(await exp.getByLabel('Current released version').isChecked()) || !(await exp.getByRole('checkbox', { name: /^History/ }).isChecked())) fail('export should start with the current version of the open checklist')
      await exp.getByLabel(/^Full history/).check()
      if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/export.png` })
      const [f] = await exportNow()
      const out = JSON.parse(readFileSync(await f.path(), 'utf8'))
      if (out.checklists[0].history?.[0]?.revision !== 4 || 'exportedAt' in out) fail('the exported history is wrong')
      if (out.checklists.length !== 1) fail('only the chosen checklist should be exported')
      // Several from the list: one file, with the revision chosen for each.
      await p.getByRole('button', { name: 'Back to checklists' }).click()
      await openExport()
      if (await exp.getByRole('button', { name: 'Export', exact: true }).isEnabled()) fail('nothing is chosen yet, so Export should be off')
      await exp.getByLabel('A selected revision').check()
      await exp.getByLabel('Select all').check()
      await exp.getByLabel('Revision of History').selectOption({ label: 'v4 (superseded)' })
      if (process.env.SHOTS) {
        await p.setViewportSize({ width: 360, height: 640 })
        await p.screenshot({ path: `${process.env.SHOTS}/export-phone.png` })
        await p.setViewportSize({ width: 1280, height: 720 })
      }
      const [many] = await exportNow()
      const lists = JSON.parse(readFileSync(await many.path(), 'utf8')).checklists
      if (!/^uav-checklists-\d{4}-\d{2}-\d{2}\.json$/.test(many.suggestedFilename()) || lists.length !== (await p.locator('.card').count()) || lists.find((c) => c.id === 'hist')?.revision !== 4) fail('exporting several checklists is wrong')
      await card.locator('.card-main').click()
      // Paper and columns are no part of a revision: choosing them leaves the released one as it was.
      const stored = () => p.evaluate(() => JSON.parse(localStorage.getItem('uav-checklist:v1')).checklists.find((c) => c.id === 'hist'))
      const { print: _p, ...unprinted } = await stored()
      await menu('Print or export PDF / Word')
      await p.getByLabel('Columns').selectOption('1')
      await p.waitForFunction(() => JSON.parse(localStorage.getItem('uav-checklist:v1')).checklists.find((c) => c.id === 'hist').print?.columns === 1)
      const { print: _q, ...printed } = await stored()
      if (JSON.stringify(printed) !== JSON.stringify(unprinted)) fail('a print setting changed a released revision')
      await p.getByRole('button', { name: 'Back', exact: true }).click()
      await p.getByRole('button', { name: 'Back to checklists' }).click()
      // A new revision from someone else is announced when it is run, until answered.
      await importList(release('hist', 7, 'Wind 7', { sections: [{ id: 's', title: 'Limits', items: [{ id: 'n', kind: 'check', text: 'Rain' }] }] }))
      await status('v7 is now the current version')
      await card.locator('.card-main').click()
      const news = p.getByRole('status').filter({ hasText: 'New revision, 2 changes' })
      await news.waitFor({ timeout: 3000 }).catch(() => fail('the first run of a new revision should say what is new'))
      await p.reload()
      await news.getByRole('button', { name: 'Show changes' }).click()
      await p.locator('.run li').filter({ hasText: 'Rain' }).getByRole('button', { name: 'Change: New item' }).waitFor({ timeout: 3000 }).catch(() => fail('a new row should be marked as new'))
      await p.locator('.run li.gone del').getByText('Wind 8').waitFor({ timeout: 3000 }).catch(() => fail('a removed row should be struck through in its place'))
      if ((await p.locator('.run li input[type=checkbox]').count()) !== 1) fail('a removed row should have no tick box')
      if (process.env.SHOTS) {
        await p.setViewportSize({ width: 360, height: 640 })
        await p.locator('.run li:not(.gone) .change-bar').click()
        await p.screenshot({ path: `${process.env.SHOTS}/marks-phone.png` })
        await p.setViewportSize({ width: 1280, height: 720 })
      }
      await p.reload()
      await row('Rain')
      if (await news.count()) fail('the changes should be announced only until answered')
      await p.getByRole('button', { name: 'Back to checklists' }).click()
      await card.getByRole('button', { name: 'Checklist actions' }).click()
      await p.getByRole('menuitem', { name: 'Delete checklist' }).click()
      if (!(await p.getByRole('dialog').filter({ hasText: 'all its 3 revisions' }).count())) fail('deleting should say how many revisions go')
      await p.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()
      // One earlier version can be deleted on request; the page showing it goes to the current one.
      await card.locator('.card-main').click()
      await menu('Revisions')
      await revs.getByRole('button', { name: /^v4/ }).click()
      await row('Wind 10')
      await menu('Revisions')
      const del = p.getByRole('dialog', { name: 'Delete v4?' })
      await revs.getByRole('button', { name: 'Delete v4' }).click()
      await del.getByRole('button', { name: 'Cancel' }).click()
      if ((await revs.getByRole('listitem').count()) !== 3) fail('Cancel should keep the version')
      await revs.getByRole('button', { name: 'Delete v4' }).click()
      await del.getByRole('button', { name: 'Delete v4' }).click()
      if ((await revs.getByRole('listitem').count()) !== 2) fail('the version was not deleted')
      await revs.getByRole('button', { name: 'Close' }).click()
      await row('Rain')
      if ((await stored()).history.map((r) => r.revision).join() !== '5') fail('the deleted version is still saved')
      await p.getByRole('button', { name: 'Back to checklists' }).click()
      await card.getByRole('button', { name: 'Checklist actions' }).click()
      await p.getByRole('menuitem', { name: 'Delete checklist' }).click()
      await p.getByRole('dialog').getByRole('button', { name: 'Delete checklist' }).click()
    }
    // Imported files are untrusted (import.ts). Each file is taken whole or not at all, and the error
    // names the file, the checklist and the problem; other files chosen at the same time still import.
    const importFiles = async (...files) => {
      await p.getByRole('button', { name: 'Menu', exact: true }).click()
      const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.getByRole('menuitem', { name: 'Import checklists' }).click()])
      await fc.setFiles(files.map(([name, lists]) => ({ name, mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify({ kind: 'uav-checklist', schemaVersion: 7, exportedAt: '', checklists: lists })) })))
    }
    const list = (id, extra) => ({ id, title: `Import ${id}`, revision: 1, updatedAt: '', sections: [{ id: 's', title: 'S', items: [{ id: 'i', kind: 'check', text: 'X' }] }], ...extra })
    const evil = 'http://evil.example/x'
    const evilSvg = '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 200 50" onload="alert(1)"><script>alert(2)</script>' +
      `<style>@import "${evil}"; @\\69mport "${evil}"; .a{fill:u\\72l(${evil})} .b{fill:#1f6feb}</style>` +
      `<rect class="b" width="200" height="50"/><rect style="fill:url(${evil})" width="1" height="1"/><image href="${evil}" width="9" height="9"/>` +
      `<use xlink:href="${evil}#a"/><image width="9" height="9"><set attributeName="href" to="${evil}"/></image>` +
      `<foreignObject><img xmlns="http://www.w3.org/1999/xhtml" src="${evil}"/></foreignObject></svg>`
    await importFiles(
      ['half.json', [list('half-1'), list('half-2', { status: 'approved' })]],
      ['logo.json', [list('evil-logo', { logo: 'data:image/svg+xml;base64,' + Buffer.from(evilSvg).toString('base64') })]],
    )
    const importError = p.getByRole('alert').filter({ hasText: 'half.json' })
    await importError.waitFor({ timeout: 3000 }).catch(() => fail('a partly bad file should give an error with its name'))
    const errorText = await importError.textContent()
    if (!errorText.includes('Checklist 2 ("Import half-2"): "status" must be one of draft, released, but is "approved".')) fail(`import error is not specific: ${errorText}`)
    await p.locator('.card').filter({ hasText: 'Import evil-logo' }).waitFor({ timeout: 3000 }).catch(() => fail('a good file next to a bad one should be imported'))
    if (await p.locator('.card').filter({ hasText: 'Import half' }).count()) fail('a file with one bad checklist should not be imported in part')
    await p.waitForFunction((k) => localStorage.getItem(k).includes('evil-logo'), KEY, { timeout: 3000 })
    const { checklists: stored, logo: storedLogo } = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY)
    if (stored.some((c) => c.id.startsWith('half'))) fail('a refused file left data in the storage')
    const cleaned = Buffer.from(storedLogo.split(',')[1], 'base64').toString()
    if (/evil|script|alert|onload|@import|foreignObject/i.test(cleaned)) fail(`imported SVG logo was not cleaned: ${cleaned}`)
    if (!cleaned.includes('.b{fill:#1f6feb}') || !/height="240"/.test(cleaned)) fail(`cleaning an imported SVG logo removed too much: ${cleaned}`)
    const drawn = await p.evaluate(async (k) => {
      const i = new Image(); i.src = JSON.parse(localStorage.getItem(k)).logo
      return i.decode().then(() => i.naturalWidth, () => 0)
    }, KEY)
    if (drawn !== 960) fail('the cleaned logo cannot be drawn')
    // Another logo in a file never replaces the user's own without asking.
    await importFiles(['other.json', [list('other-logo', { logo: 'data:image/png;base64,' + PNG.toString('base64') })]])
    const otherLogo = p.getByRole('status').filter({ hasText: 'An imported file has another logo' })
    await otherLogo.waitFor({ timeout: 3000 }).catch(() => fail('another logo in a file should ask which one to use'))
    if ((await p.evaluate((k) => JSON.parse(localStorage.getItem(k)).logo, KEY)) !== storedLogo) fail('an import replaced the logo without asking')
    await otherLogo.getByRole('button', { name: 'Choose logo' }).click()
    const pick = p.getByRole('dialog', { name: 'Choose one logo' })
    if (!(await pick.getByRole('radio', { name: 'Current logo' }).isChecked())) fail('the current logo should be preselected')
    await pick.getByRole('button', { name: 'Use this logo' }).click()
    if (await otherLogo.count()) fail('keeping the current logo should answer the question')

    // Corrupt data: a warning, nothing saved over it, exportable as it was, replaced only on confirm.
    const broken = '{"schemaVersion":7,"checklists":[{"id":"a","tit'
    await p.evaluate(([k, v]) => localStorage.setItem(k, v), [KEY, broken])
    await p.reload()
    await banner.waitFor({ timeout: 3000 }).catch(() => fail('unreadable saved data should show a warning'))
    if (await p.locator('.card').count()) fail('unreadable data should not be replaced by the sample checklist')
    await p.getByRole('button', { name: 'New checklist', exact: true }).click()
    await p.keyboard.press('Escape')
    await p.goBack()
    if ((await p.evaluate((k) => localStorage.getItem(k), KEY)) !== broken) fail('unreadable saved data was overwritten')
    const raw = await downloaded(() => p.getByRole('button', { name: 'Export saved data' }).click())
    if (raw.text !== broken) fail('Export saved data should give the data exactly as it was saved')
    await p.getByRole('button', { name: 'Start over' }).click()
    const dlg = p.getByRole('dialog', { name: 'Start over?' })
    await dlg.waitFor({ timeout: 3000 }).catch(() => fail('Start over should ask for confirmation'))
    await p.keyboard.press('Escape')
    if ((await p.evaluate((k) => localStorage.getItem(k), KEY)) !== broken) fail('cancelling Start over replaced the data')
    await p.getByRole('button', { name: 'Start over' }).click()
    await dlg.getByRole('button', { name: 'Replace saved data' }).click()
    if (await banner.count()) fail('the warning should go after Start over')
    if (JSON.parse(await p.evaluate((k) => localStorage.getItem(k), KEY)).checklists.length !== 1) fail('Start over should save what is open')

    // Saved by a newer version: says so, keeps it.
    const future = JSON.stringify({ schemaVersion: 999, checklists: [] })
    await p.evaluate(([k, v]) => localStorage.setItem(k, v), [KEY, future])
    await p.reload()
    await banner.filter({ hasText: 'newer version' }).waitFor({ timeout: 3000 }).catch(() => fail('data from a newer version should say so'))
    if ((await p.evaluate((k) => localStorage.getItem(k), KEY)) !== future) fail('data from a newer version was overwritten')

    // Storage full: a warning that stays until a save works, with a backup button.
    await p.evaluate((k) => localStorage.removeItem(k), KEY)
    await p.reload()
    await p.evaluate(() => {
      window.__setItem = Storage.prototype.setItem
      Storage.prototype.setItem = function () { throw new DOMException('full', 'QuotaExceededError') }
    })
    await p.getByRole('button', { name: 'New checklist', exact: true }).click()
    await banner.filter({ hasText: 'Storage is full' }).waitFor({ timeout: 3000 }).catch(() => fail('a full storage should show a warning'))
    await p.keyboard.press('Escape')
    await p.goBack()
    const rescue = await downloaded(() => banner.getByRole('button', { name: 'Back up all checklists' }).click())
    if (JSON.parse(rescue.text).checklists.length !== (await p.locator('.card').count())) fail('the rescue backup should hold every checklist')
    await p.evaluate(() => { Storage.prototype.setItem = window.__setItem })
    await p.getByRole('button', { name: 'New checklist', exact: true }).click()
    await p.keyboard.press('Escape')
    if (await banner.count()) fail('the storage warning should go once saving works again')
  }
  await safe.unrouteAll({ behavior: 'ignoreErrors' })
  await safe.close()
  blocked.push(...blockedSafe)

  if (errors.length) fail('browser errors:\n  ' + errors.join('\n  '))
  if (blocked.length || blockedIos.length) fail(`the app tried to reach the network (blocked): ${[...blocked, ...blockedIos].join(', ')}`)
  await ctx.unrouteAll({ behavior: 'ignoreErrors' })
  await browser.close()
  if (!process.exitCode) console.log('e2e smoke test passed (no network requests outside the app (blocked and checked), bundled fonts, app version in About, list icons and menu, tap to run, delete confirmation, edit mode in the Run view (details dialog, Enter for new rows, undo, ticks kept), revision draft/release, item types, critical in red, caution notes and Notes sections, indent and remove indent, reorder by dragging the row (mouse, touch hold), Alt+Arrow keys and the row menu, with indented groups and across sections, logo upload (PNG and SVG; large logos stored at print size, photos as JPEG, old logos shrunk), print preview, PDF and Word export, Back button, data safety (unreadable or newer data kept, storage full warning, back up all and restore by import), revision history (draft beside the released version, changes and note on release, old revisions run, exported alone, printed as SUPERSEDED and deleted on request, going back, deleting a draft, import never replaces a released version), change marks in Run and Print (off by default, announced on the first run of a new revision), strict import (whole file or nothing, specific errors, SVG logos cleaned), one logo for all checklists (choice between older logos, never replaced by an import), Word import with review, class printed, app menu, light switch, fields at least 16 px on phones (no iOS zoom), home screen icons and iOS Add to Home Screen, CSP applied)')
} finally {
  server.kill()
}
