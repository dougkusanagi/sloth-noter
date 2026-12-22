import { expect, test } from '@playwright/test'

const day = (offset) => {
  const date = new Date()
  date.setDate(date.getDate() + offset)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}
const source = `# Casa

- [ ] Vence agora 📅 ${day(0)}
- [ ] Ficou para trás 📅 ${day(-3)}
- [ ] Só depois 📅 ${day(20)}
- [ ] Sem prazo
- [x] Já paga 📅 ${day(-1)}`

test('the today/overdue filter keeps the due tasks in the editor and on the board', async ({
  page,
}) => {
  await page.goto('/')
  const mode = (name) => page.getByRole('radio', { name, exact: true }).check({ force: true })
  await mode('Código')
  await page.locator('textarea').fill(source)
  await mode('Padrão')
  // A finished task shows its due date without the overdue warning.
  await expect(page.locator('time.task-date[data-kind="due"]').last()).not.toHaveAttribute(
    'data-state',
  )
  await expect(page.locator('time.task-date[data-state="overdue"]')).toHaveCount(1)

  const editor = page.locator('.cm-content').first()
  await page.getByRole('button', { name: 'Hoje / Atrasadas' }).click()
  for (const text of ['Vence agora', 'Ficou para trás'])
    await expect(editor.getByText(text)).toBeVisible()
  for (const text of ['Só depois', 'Sem prazo', 'Já paga'])
    await expect(editor.getByText(text)).toBeHidden()

  await mode('Quadro')
  const cards = page.locator('.board-card')
  await expect(cards).toHaveCount(5)
  await page.getByRole('button', { name: 'Hoje / Atrasadas' }).click()
  await expect(cards).toHaveCount(2)
  await expect(cards.first()).toContainText('Vence agora')
})
