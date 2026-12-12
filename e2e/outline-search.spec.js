import { test, expect } from '@playwright/test'

test('outline finds folded sections without accents and follows the reading position', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByRole('radio', { name: 'Código', exact: true }).check({ force: true })
  const filler = 'Texto de apoio.\n\n'.repeat(50)
  await page
    .locator('textarea')
    .fill(
      '# Guia\n\n' +
        filler +
        '## Pesquisa\n\n### Referências\n\n' +
        filler +
        '## Notas\n\n## Revisão\n\n## Fim',
    )
  await page.getByRole('radio', { name: 'Padrão', exact: true }).check({ force: true })
  const nav = page.locator('.document-outline')
  await nav.locator('.document-outline-trigger').click()
  await nav.locator('.outline-branch').last().click()
  const search = nav.getByRole('searchbox')
  await search.fill('referencias')
  await expect(nav.locator('.outline-link')).toHaveText(['Referências'])
  await search.press('Enter')
  await expect(nav.locator('[aria-current]')).toHaveText('Referências')
  await search.fill('inexistente')
  await expect(nav).toContainText('Nenhum título encontrado')
  await search.press('Escape')
  await expect(nav.locator('.document-outline-list')).toHaveCount(0)
})

test('an editor rendering error leaves Markdown available for recovery', async ({ page }) => {
  await page.route('**/src/components/document-outline.jsx*', async (route) => {
    await route.fulfill({
      contentType: 'text/javascript',
      body: `export function DocumentOutline(){
        if(!window.allowOutline) throw Error("test")
        return "Editor restaurado"
      }`,
    })
  })
  await page.goto('/')
  const recovery = page.locator('.editor-recovery')
  await expect(recovery.locator('textarea')).not.toHaveValue('')
  await page.evaluate(() => {
    window.allowOutline = true
  })
  await recovery.getByRole('button').click()
  await expect(recovery).toHaveCount(0)
  await expect(page.locator('.cm-content').first()).toBeVisible()
})
