import { expect, test } from '@playwright/test'
import { STORAGE_KEY, newDocument } from '../../src/storage.js'

test('the table menu turns a table into a list while editing', async ({ page }) => {
  const body =
    '# Viagem\n\n| Tarefa | Quem |\n| --- | --- |\n| Reservar a pousada | Ana |\n| Comprar o café | Léo |\n'
  const fixture = {
    ...newDocument(),
    notes: [{ id: 'tbl', name: 'Viagem.md', body, revision: 0 }],
    openIds: ['tbl'],
    activeId: 'tbl',
  }
  await page.addInitScript(
    ([key, data]) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(data))
    },
    [STORAGE_KEY, fixture],
  )
  await page.goto('/?platform=mobile')
  await page.locator('[data-note-id="tbl"]').tap()
  await page.getByRole('button', { name: 'Editar' }).tap()
  // The table's button shows up once a cell is tapped.
  await page.locator('.cm-md-table-cell', { hasText: 'Ana' }).tap()
  await page.getByRole('button', { name: 'Ações da tabela', exact: true }).tap()
  const convert = page.getByRole('menuitem', { name: 'Converter em lista', exact: true })
  await convert.scrollIntoViewIfNeeded()
  if (process.env.CAPTURE_UI)
    await page.screenshot({ path: `${process.env.CAPTURE_UI}/menu-android.png` })
  await convert.tap()
  await expect(page.locator('.cm-md-table-row')).toHaveCount(0)
  await expect(page.locator('.cm-line', { hasText: 'Reservar' })).toContainText(
    'Reservar a pousada — Ana',
  )
  if (process.env.CAPTURE_UI)
    await page.screenshot({ path: `${process.env.CAPTURE_UI}/lista-android.png` })
  await expect
    .poll(() =>
      page.evaluate((key) => JSON.parse(localStorage.getItem(key)).notes[0].body, STORAGE_KEY),
    )
    .toContain('**Tarefa** — **Quem**\n\n- Reservar a pousada — Ana\n- Comprar o café — Léo')
})
