import { test, expect } from '@playwright/test'

test('Novidades opens as a tab matching Admin tab behaviour', async ({ page }) => {
  await page.goto('/')
  await page.locator('.menu-trigger').click()
  await page.getByRole('menuitem', { name: 'Novidades', exact: true }).click()

  const newsTab = page.locator('.tab-list .tab.active', { hasText: 'Novidades' })
  await expect(newsTab).toBeVisible()
  await expect(page.locator('.release-doc .external-bar')).toHaveCount(0)

  // Switching to a note keeps Novidades open in the background
  const noteTab = page.locator('.tab-list [data-tab-id] .tab').first()
  await noteTab.click()
  await expect(page.locator('.tab-list .tab', { hasText: 'Novidades' })).toBeVisible()
  await expect(page.locator('.tab-list .tab.active', { hasText: 'Novidades' })).toHaveCount(0)

  // Clicking the Novidades tab activates it again
  await page.locator('.tab-list .tab', { hasText: 'Novidades' }).click()
  await expect(newsTab).toBeVisible()

  // Closing the Novidades tab removes it from the tab bar
  await page.getByRole('button', { name: 'Fechar aba: Novidades' }).click()
  await expect(page.locator('.tab-list .tab', { hasText: 'Novidades' })).toHaveCount(0)
})

test('In-app tutorial opens practice note in focus mode and keeps typed text on exit', async ({
  page,
}) => {
  await page.goto('/')
  const docsFolder = page.locator('.guide-folder summary').first()
  await docsFolder.click()
  await page.getByRole('button', { name: 'Comece aqui' }).click()

  await expect(page.locator('.release-doc')).toContainText('1. Primeira nota')
  const video = page.locator('.release-doc video.tutorial-video-player')
  await expect(video).toBeVisible()
  await expect(video.locator('source')).toHaveAttribute('src', '/tutorial/tutorial-sloth-note.mp4')
  await page.getByRole('button', { name: 'Experimentar o modo foco' }).click()

  await expect(page.locator('.app')).toHaveClass(/focus-mode/)
  const line = page.locator('.cm-line', { hasText: 'Minha primeira ideia:' }).first()
  await line.click()
  await page.keyboard.press('End')
  await page.keyboard.type('Passeio de barco ao pôr do sol')

  await page.keyboard.press('Escape')
  await expect(page.locator('.app')).not.toHaveClass(/focus-mode/)
  await expect(page.locator('.cm-content')).toContainText('Passeio de barco ao pôr do sol')
})
