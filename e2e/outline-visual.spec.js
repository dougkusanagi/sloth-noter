import { test, expect } from '@playwright/test'
import { scrollNewsTo } from './changelog-helpers.js'
test('outline visual verification', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('radio', { name: 'Código', exact: true }).check({ force: true })
  await page
    .getByRole('textbox', { name: 'Editor Markdown em texto puro' })
    .fill(
      '# Guia de escrita\n\nUma introdução para organizar as ideias.\n\n## Modelos e referências\n\nUm parágrafo com informações para consultar depois.\n\n### Detalhes importantes\n\nMais um parágrafo para conferir o ritmo da leitura.\n\n## Próximos passos\n\nTexto final.',
    )
  await page.getByRole('radio', { name: 'Padrão', exact: true }).check({ force: true })
  await page.getByRole('button', { name: 'Mostrar/ocultar biblioteca', exact: true }).click()
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 844 })
    await page.screenshot({ path: `/tmp/sloth-outline-${width}-closed.png` })
    await page.getByRole('button', { name: 'Expandir sumário', exact: true }).click()
    await expect(page.locator('.document-outline')).toHaveClass(/is-open/)
    await expect(page.locator('.document-outline')).toHaveCSS('border-radius', '8px')
    await page.screenshot({ path: `/tmp/sloth-outline-${width}-open.png` })
    await page.getByRole('button', { name: 'Recolher sumário', exact: true }).click()
  }
  await page.getByRole('button', { name: 'Menu principal', exact: true }).click()
  await page.getByRole('menuitem', { name: /Novidades/ }).click()
  const entry = page.locator('.visual-editor.read-only')
  const release = entry.locator('[data-wiki^="Sloth Note 0.10.0|"]').first()
  await scrollNewsTo(page, release)
  await release.click()
  await scrollNewsTo(page, entry.getByText(/O editor agora oferece um sumário/))
  await scrollNewsTo(page, entry.getByText('Exportar XLSX', { exact: true }))
  const image = entry.locator('img[src*="tabela-dimensoes"]')
  await scrollNewsTo(page, image)
  await expect.poll(() => image.evaluate((el) => el.naturalWidth)).toBeGreaterThan(0)
})
