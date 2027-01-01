/** Runs a checklist's action: a button in the toolbar, or in its ⋯ menu when there is no room for it (ToolbarActions.svelte). */
export async function checklistAction(page, name) {
  const button = page.locator('.sticky-head').getByRole('button', { name, exact: true })
  const more = page.getByRole('button', { name: 'Checklist actions' })
  await button.or(more).first().waitFor({ timeout: 5000 })
  if (await button.count()) return button.click()
  // Until the toolbar has measured its width everything is in the ⋯ menu, which may be gone again by now.
  const opened = await more.click({ timeout: 2000 }).then(() => true, () => false)
  if (!opened) return button.click({ timeout: 5000 })
  await page.getByRole('menuitem', { name, exact: true }).click()
}
