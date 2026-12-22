import { expect, test } from '@playwright/test'

const table = `| Tarefa | Quem | Valor |
| --- | --- | ---: |
| Reservar a pousada | Ana | 300 |
| [x] Comprar o café |  | 45 |
| Total |  | =SOMA(C2:C3) |`
const body = `# Viagem\n\nAntes\n\n<!-- sloth:table header-column -->\n${table}\n\nDepois\n`
const list = `**Tarefa** — **Quem** — **Valor**

- Reservar a pousada — Ana — 300
- [x] Comprar o café —  — 45
- Total —  — 345`

async function source(page) {
  await page.getByRole('radio', { name: 'Código', exact: true }).check({ force: true })
  return page.locator('textarea')
}

for (const width of [390, 1280]) {
  test(`a table becomes a list from its menu and undo brings it back at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 })
    await page.goto('/')
    await (await source(page)).fill(body)
    await page.getByRole('radio', { name: 'Padrão', exact: true }).check({ force: true })
    // With one cell clicked, the conversion still takes the whole table.
    await page.locator('.cm-md-table-cell', { hasText: 'Ana' }).click({ button: 'right' })
    const convert = page.getByRole('menuitem', { name: 'Converter em lista', exact: true })
    await convert.scrollIntoViewIfNeeded()
    if (process.env.CAPTURE_UI)
      await page.screenshot({ path: `${process.env.CAPTURE_UI}/menu-${width}.png` })
    await convert.click()
    await expect(page.locator('.cm-md-table-row')).toHaveCount(0)
    await expect(page.locator('.cm-line', { hasText: 'Total' })).toContainText('345')
    await expect(page.locator('.cm-content')).toBeFocused()
    if (process.env.CAPTURE_UI)
      await page.screenshot({ path: `${process.env.CAPTURE_UI}/lista-${width}.png` })
    await page.keyboard.press('Control+z')
    await expect(page.locator('.cm-md-table-row').first()).toBeVisible()
    await page.keyboard.press('Control+Shift+z')
    await expect(page.locator('.cm-md-table-row')).toHaveCount(0)
    await expect(await source(page)).toHaveValue(`# Viagem\n\nAntes\n\n${list}\n\nDepois\n`)
  })
}
