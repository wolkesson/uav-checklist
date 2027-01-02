#!/usr/bin/env node
// Browser test of the single-file build (npm run build:single), opened straight from disk (file://)
// as on an airgapped machine with no Node or Python. Usage: npm run e2e (builds first).
import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { fakeDocx, row, table, title } from './fake-docx.ts'
import { checklistAction } from './actions.mjs'
import { guardNetwork, isInBrowser, NO_DNS_ARGS } from './network-guard.mjs'

const FILE = pathToFileURL(resolve('dist-single/uav-checklist.html')).href
const fail = (msg) => { console.error('FAIL:', msg); process.exitCode = 1 }

const browser = await chromium.launch({ args: NO_DNS_ARGS, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) })
try {
  const ctx = await browser.newContext({ acceptDownloads: true, reducedMotion: 'reduce' })
  // Everything is inline: the page may load nothing but itself (ADR 0005). Anything else is blocked.
  const blocked = await guardNetwork(ctx, (url) => url === FILE || url.startsWith(`${FILE}#`) || isInBrowser(url))
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  // CSP violations (the policy is a meta tag in the file).
  await page.addInitScript(() => document.addEventListener('securitypolicyviolation', (e) => console.error(`CSP: ${e.violatedDirective} ${e.blockedURI}`)))

  await page.goto(FILE)
  const csp = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content')
  if (!csp?.includes("connect-src 'none'")) fail(`CSP meta tag missing or allows network access: ${csp}`)
  if (await page.evaluate(() => 'serviceWorker' in navigator && navigator.serviceWorker.controller)) fail('no service worker expected')

  const fontsOk = await page.evaluate(async () => {
    await document.fonts.ready
    await Promise.all([document.fonts.load('16px "Inter Variable"'), document.fonts.load('16px "JetBrains Mono Variable"')])
    return document.fonts.check('16px "Inter Variable"') && document.fonts.check('16px "JetBrains Mono Variable"')
  })
  if (!fontsOk) fail('inlined fonts (Inter, JetBrains Mono) did not load')

  const version = JSON.parse(readFileSync('package.json', 'utf8')).version
  await page.getByRole('button', { name: 'Menu', exact: true }).click()
  await page.getByRole('menuitem', { name: 'About UAV Checklist' }).click()
  const about = page.getByRole('dialog', { name: 'About UAV Checklist' })
  if (!(await about.locator('.version').textContent()).startsWith(`v${version}`)) fail('app version in About missing or wrong')
  await about.getByRole('button', { name: 'Close' }).click()

  // The sample checklist runs; ticking works.
  await page.locator('.card-main').first().click()
  await page.locator('.progress').waitFor({ timeout: 3000 }).catch(() => fail('tapping a checklist did not run it'))
  await page.locator('.run input[type=checkbox]').first().check()

  // Export the checklist file (JSON), then print: PDF and Word export (code that is loaded on demand elsewhere).
  await page.getByRole('button', { name: 'Menu', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Export checklists' }).click()
  const [json] = await Promise.all([
    page.waitForEvent('download', { timeout: 10000 }),
    page.getByRole('dialog', { name: 'Export checklists' }).getByRole('button', { name: 'Export', exact: true }).click(),
  ]).catch(() => [null])
  if (!json || !json.suggestedFilename().endsWith('.json')) fail('Export checklists did not download a .json')
  await checklistAction(page, 'Print or export PDF / Word')
  await page.locator('.sheet').first().waitFor({ timeout: 5000 }).catch(() => fail('print preview rendered no pages'))
  const [pdf] = await Promise.all([
    page.waitForEvent('download', { timeout: 15000 }),
    page.getByRole('button', { name: 'Export PDF' }).click(),
  ]).catch(() => [null])
  if (!pdf || !pdf.suggestedFilename().endsWith('.pdf')) fail('Export PDF did not download a .pdf')
  else if (readFileSync(await pdf.path()).subarray(0, 5).toString() !== '%PDF-') fail('Export PDF file is not a PDF')
  const [docx] = await Promise.all([
    page.waitForEvent('download', { timeout: 15000 }),
    page.getByRole('button', { name: 'Export Word' }).click(),
  ]).catch(() => [null])
  if (!docx || !docx.suggestedFilename().endsWith('.docx')) fail('Export Word did not download a .docx')

  // Browser Back returns from print to the checklist, and then to the list (routing uses the # part of the address, which works for files).
  await page.goBack()
  await page.locator('.progress').waitFor({ timeout: 3000 }).catch(() => fail('Back from print did not return to the checklist'))
  await page.goBack()
  await page.getByRole('button', { name: 'New checklist' }).waitFor({ timeout: 3000 }).catch(() => fail('Back did not return to the list'))

  // A new checklist is saved in the browser and is still there after reopening the file.
  await page.getByRole('button', { name: 'New checklist' }).click()
  const details = page.getByRole('dialog', { name: 'Checklist details' })
  await details.getByLabel('Title', { exact: true }).fill('Saved from file')
  await details.getByRole('button', { name: 'Close' }).click()
  await page.getByRole('button', { name: 'Done editing', exact: true }).click()
  await page.goto(FILE)
  await page.getByText('Saved from file').first().waitFor({ timeout: 3000 }).catch(() => fail('a new checklist was not kept after reopening the file'))

  // The released v4 is what runs while v5 is a draft, also after reopening the file (ADR 0009).
  const wind = (revision, text, extra) => ({ title: 'Two versions', revision, revisionDate: '2026-01-01', status: 'released', updatedAt: '',
    sections: [{ id: 's', title: 'Limits', items: [{ id: 'i', kind: 'check', text }] }], ...extra })
  const versions = { kind: 'uav-checklist', schemaVersion: 10, checklists: [{ id: 'two', ...wind(4, 'Wind 10'), draft: wind(5, 'Wind 8', { status: 'draft' }), history: [wind(3, 'Wind 12')] }] }
  await page.getByRole('button', { name: 'Menu', exact: true }).click()
  const [pick] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('menuitem', { name: 'Import checklists' }).click()])
  await pick.setFiles({ name: 'v.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(versions)) })
  const two = page.locator('.card').filter({ hasText: 'Two versions' })
  await two.filter({ hasText: 'v4 · Draft v5' }).waitFor({ timeout: 3000 }).catch(() => fail('the list should show v4 and the draft v5'))
  await page.goto(FILE)
  const shows = (text) => page.locator('.run').getByText(text, { exact: true }).waitFor({ timeout: 3000 }).catch(() => fail(`expected the row ${text}`))
  await two.locator('.card-main').click()
  await shows('Wind 10')
  await page.locator('.run input[type=checkbox]').check()
  await page.getByText('Checklist complete.').waitFor({ timeout: 3000 }).catch(() => fail('v4 could not be run while v5 is a draft'))
  await page.getByRole('button', { name: 'Open draft v5' }).click()
  await shows('Wind 8')
  if (await page.locator('.run input[type=checkbox]').isChecked()) fail('ticks of v4 should not show in the draft')
  await page.getByText('v4 is the version to use').waitFor({ timeout: 3000 }).catch(() => fail('the draft should name the version to use'))
  await checklistAction(page, 'Revisions')
  await page.getByRole('dialog', { name: 'Revisions' }).getByRole('button', { name: /^v3/ }).click()
  await shows('Wind 12')
  await page.getByText('v3 is superseded.').waitFor({ timeout: 3000 }).catch(() => fail('v3 should say it is superseded'))
  await page.goBack()
  // The draft released while v4 is shown: the new version starts without v4's ticks.
  await two.locator('.card-main').click()
  await shows('Wind 10')
  await page.locator('.run input[type=checkbox]').check()
  await checklistAction(page, 'Revisions')
  await page.getByRole('dialog', { name: 'Revisions' }).getByRole('button', { name: 'Release v5' }).click()
  await page.getByRole('dialog', { name: 'Release v5?' }).getByRole('button', { name: 'Release v5' }).click()
  await shows('Wind 8')
  if (await page.locator('.run input[type=checkbox]').isChecked()) fail('ticks of v4 should not carry over to v5 when it is released')
  await page.goBack()

  // Word import works from the single file too (its reader is loaded on demand elsewhere).
  await page.getByRole('button', { name: 'Menu', exact: true }).click()
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('menuitem', { name: 'Import checklists' }).click()])
  await chooser.setFiles({ name: 'w.docx', mimeType: '', buffer: Buffer.from(fakeDocx(table('Black', row(title('Start')), row('Lens\tCLEAN')), { header: 'WORD-1\tK2' })) })
  await page.getByRole('button', { name: 'Import as draft' }).click({ timeout: 5000 }).catch(() => fail('Word import did not open the review'))
  await page.locator('.card').filter({ hasText: 'WORD-1' }).waitFor({ timeout: 3000 }).catch(() => fail('Word checklist was not imported'))

  if (blocked.length) fail(`the single file tried to reach the network (blocked): ${blocked.join(', ')}`)
  if (errors.length) fail(`page errors: ${errors.join(' | ')}`)
} catch (e) {
  fail(e.message)
} finally {
  await browser.close()
}
if (!process.exitCode) console.log('single-file test passed (opened from file://, CSP meta tag, no requests, inlined fonts, run, JSON / PDF / Word export, Word import, v4 run while v5 is a draft, Back, saved after reopening)')
