import { test, expect } from '@playwright/test'
test('AI actions and settings are hidden by default', async ({ page }) => {
  await page.goto('/')
  await page.locator('.cm-content').first().waitFor()
  await expect(page.getByRole('button', { name: 'Gerar resumo' })).toHaveCount(0)
  await page.keyboard.press('Control+,')
  await page.getByRole('dialog').first().waitFor()
  await expect(page.getByRole('button', { name: 'Inteligência artificial' })).toHaveCount(0)
})

test('dictation stays available while the AI actions are paused', async ({ page }) => {
  await page.goto('/')
  const editor = page.locator('.cm-content').first()
  await editor.focus()
  await page.keyboard.press('Control+End')
  await page.getByRole('button', { name: 'Ações no cursor (ditar)' }).click()
  const menu = page.getByRole('menu', { name: 'Ações no cursor' })
  await expect(menu.getByRole('menuitem')).toHaveText(['Ditar'])
  await page.keyboard.press('Escape')
  await page.keyboard.press('Control+,')
  await page.getByRole('button', { name: 'Dados', exact: true }).click()
  await expect(page.getByText('Ditado offline', { exact: true })).toBeVisible()
  await expect(page.getByText(/IA local/)).toHaveCount(0)
})
