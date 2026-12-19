import { test, expect } from '@playwright/test'
test('AI actions and settings are hidden by default', async ({ page }) => {
  await page.goto('/')
  await page.locator('.cm-content').first().waitFor()
  await expect(page.getByRole('button', { name: 'Gerar resumo' })).toHaveCount(0)
  await page.keyboard.press('Control+,')
  await page.getByRole('dialog').first().waitFor()
  await expect(page.getByRole('button', { name: 'Inteligência artificial' })).toHaveCount(0)
})
