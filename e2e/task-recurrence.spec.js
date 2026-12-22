import { expect, test } from '@playwright/test'

const source =
  '# Casa\n\n- [ ] Regar as plantas 🔁 semanal 📅 2099-01-05\n    - [ ] Varanda\n- [ ] Outra'
const next =
  /^# Casa\n\n- \[ \] Regar as plantas 🔁 semanal 📅 2099-01-12\n {4}- \[ \] Varanda\n- \[ \] Outra\n\n## Concluído\n\n- \[x\] Regar as plantas 🔁 semanal 📅 2099-01-05 ✅ \d{4}-\d\d-\d\d\n {4}- \[ \] Varanda/

for (const width of [390, 1280]) {
  test(`completing a recurring task adds the next one at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    await page.goto('/')
    const mode = (name) => page.getByRole('radio', { name, exact: true }).check({ force: true })
    const text = page.locator('textarea')
    await mode('Código')
    await text.fill(source)
    await mode('Padrão')
    await page.locator('.cm-task-checkbox').first().click()
    await expect(page.locator('.cm-task-checkbox')).toHaveCount(5)
    await page.locator('.cm-content').first().focus()
    await page.keyboard.press('Control+z')
    await expect(page.locator('.cm-task-checkbox')).toHaveCount(3)

    await mode('Leitura')
    const boxes = page.locator('.cm-task-checkbox')
    await boxes.first().click()
    await expect(boxes).toHaveCount(5)
    await mode('Código')
    await expect(text).toHaveValue(next)
    await mode('Leitura')
    await page.locator('.cm-task-checkbox:checked').click()
    await expect(boxes).toHaveCount(3)
    await mode('Código')
    await expect(text).toHaveValue(/- \[ \] Regar as plantas 🔁 semanal 📅 2099-01-05\n/)
    await expect(text).not.toHaveValue(/2099-01-12/)
  })
}
