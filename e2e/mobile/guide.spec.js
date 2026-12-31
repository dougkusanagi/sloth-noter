import { expect, test } from '@playwright/test'

test('the mobile library opens bundled guides without note actions', async ({ page }) => {
  await page.goto('/?platform=mobile')
  const folder = page.locator('.guide-folder').first()
  await folder.locator('summary').first().click()
  await page.getByRole('button', { name: 'Bem-vindo', exact: true }).click()
  const guide = page.locator('.markdown')
  await expect(guide.getByRole('heading', { name: 'Bem-vindo' })).toBeVisible()
  await expect(
    page.getByRole('img', { name: 'A preguiça do Sloth Note segura uma lista ao pôr do sol' }),
  ).toBeVisible()
  await expect(page.getByRole('button', { name: 'Editar', exact: true })).toHaveCount(0)
  await page.screenshot({ path: '/tmp/sloth-docs-mobile.png' })
  await page.goBack()
  await expect(page.locator('[data-note-id="welcome"]')).toContainText('Rascunho')
})

test('the welcome link opens the touch tutorial and Back returns to help', async ({ page }) => {
  await page.goto('/?platform=mobile')
  await page.locator('.guide-folder summary').first().tap()
  await page.getByRole('button', { name: 'Bem-vindo', exact: true }).tap()
  await page.locator('.markdown .wiki-link', { hasText: 'Comece aqui' }).tap()
  await expect(page.locator('.markdown')).toContainText('mantenha a tarefa pressionada')
  await expect(page.locator('.markdown')).not.toContainText('Ctrl+')
  await page.goBack()
  await expect(page.locator('.markdown')).toContainText('Organizar o dia')
})
