import { expect, test } from '@playwright/test'
import { WELCOME_IMAGE } from '../src/welcome.js'

const mode = (page, name) => page.getByRole('radio', { name, exact: true }).check({ force: true })
test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await mode(page, 'Código')
  await page
    .locator('textarea')
    .fill(
      '# Semana\n\n- [ ] A\n- [ ] B\n- [ ] Ver [site](https://example.org) amanhã\n- [ ] Arte ![Arte](' +
        WELCOME_IMAGE +
        ')\n',
    )
  await mode(page, 'Padrão')
})

test('concluir e reabrir não marca a próxima tarefa nem deixa um título vazio visível', async ({
  page,
}) => {
  const boxes = page.locator('.cm-task-checkbox')
  await boxes.first().click()
  await expect(boxes).toHaveCount(4)
  await expect(boxes.first()).not.toBeChecked()
  await expect(page.locator('.cm-task-checkbox:checked')).toHaveCount(1)
  await boxes.last().click()
  await expect(page.locator('.cm-task-checkbox:checked')).toHaveCount(0)
  await expect(page.locator('.cm-line').filter({ hasText: 'Concluído' })).not.toBeVisible()
})

test('o link só revela a sintaxe em contato com o cursor', async ({ page }) => {
  const link = page.locator('.cm-md-inline-link').first()
  await link.click()
  await expect(page.locator('.cm-md-link-source')).toHaveText('site')
  await page.keyboard.press('End')
  await expect(link).toHaveText('site')
})

test('capa, link, posição do arraste e criação de Fazendo', async ({ page }) => {
  await mode(page, 'Quadro')
  await expect(page.locator('.board-cover')).toBeVisible()
  await expect(page.locator('.board-card a')).toHaveAttribute('href', 'https://example.org')
  const cards = page.locator('.board-column').first().locator('.board-card')
  const a = await cards.nth(1).boundingBox()
  const b = await page.locator('.board-column').nth(1).boundingBox()
  await page.mouse.move(a.x + 30, a.y + 15)
  await page.mouse.down()
  await page.mouse.move(b.x + 75, b.y + 60, { steps: 12 })
  const overlay = page.locator('.board-card-overlay')
  await expect(overlay).toBeVisible()
  // The overlay follows the last pointer move on the next frame.
  await expect(async () => {
    const box = await overlay.boundingBox()
    expect(Math.abs(box.x + 30 - b.x - 75)).toBeLessThan(10)
    expect(Math.abs(box.y + 15 - b.y - 60)).toBeLessThan(10)
  }).toPass({ timeout: 2000 })
  await expect(page.locator('.board-column').nth(1)).toHaveAttribute('data-over', 'true')
  await page.mouse.up()
  await expect(page.locator('.board-column').nth(1)).toContainText('B')
  await mode(page, 'Código')
  expect(await page.locator('textarea').inputValue()).toContain('## Fazendo\n\n- [/] B')
})

test('colar uma imagem no cartão mantém o título e cria a capa', async ({ page }) => {
  await mode(page, 'Quadro')
  await page.locator('.board-card-text').first().click()
  const field = page.locator('.board-modal-textarea')
  await field.evaluate((el) => {
    const canvas = document.createElement('canvas')
    const bytes = Uint8Array.from(atob(canvas.toDataURL().split(',')[1]), (c) => c.charCodeAt(0))
    const data = new DataTransfer()
    data.items.add(new File([bytes], 'capa.png', { type: 'image/png' }))
    el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }))
    el.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }),
    )
  })
  await expect(field).toHaveValue(/A !\[capa.png\]/)
  await field.press('Enter')
  await expect(page.locator('.board-card').first().locator('.board-cover')).toBeVisible()
  await expect(page.locator('.board-card-text').first()).toHaveText('A')
})

test('salvar o cartão grava texto, etiqueta, situação e subtarefa de uma vez', async ({ page }) => {
  await mode(page, 'Código')
  await page.locator('textarea').fill('# Semana\n\n- [ ] A\n    - [ ] A1\n- [ ] B\n- [ ] C')
  await mode(page, 'Quadro')
  await page.getByRole('button', { name: 'Editar tarefa: A', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Editar cartão' })
  await dialog.getByRole('button', { name: 'Feita', exact: true }).click()
  await dialog.getByRole('checkbox', { name: 'A1' }).check()
  await dialog.getByRole('button', { name: '+ #urgente' }).click()
  await dialog.getByLabel('Texto da tarefa').fill('A revisada')
  // Nothing is written before saving, and a click outside does not discard the edit.
  await page.mouse.click(5, 300)
  await expect(dialog).toBeVisible()
  await expect(page.locator('.board-card[data-status="done"]')).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Salvar' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.locator('.board-card[data-status="done"]')).toContainText('A revisada')
  await mode(page, 'Código')
  const text = await page.locator('textarea').inputValue()
  expect(text).toMatch(/- \[x\] A revisada #urgente.*\n {4}- \[x\] A1/)
  expect(text).toMatch(/- \[ \] B\n- \[ \] C/)
})

test('soltar fora do quadro cancela e desfazer restaura o cartão', async ({ page }) => {
  await mode(page, 'Quadro')
  const cards = page.locator('.board-column').first().locator('.board-card')
  const a = await cards.first().boundingBox()
  await page.mouse.move(a.x + 20, a.y + 12)
  await page.mouse.down()
  await page.mouse.move(a.x + 300, 12, { steps: 10 })
  await page.mouse.up()
  await expect(cards).toHaveCount(4)
  await expect(page.getByRole('button', { name: 'Desfazer', exact: true })).toBeDisabled()
  await cards.first().click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Mover para Fazendo' }).click()
  await expect(cards).toHaveCount(3)
  await page.getByRole('button', { name: 'Desfazer', exact: true }).click()
  await expect(cards).toHaveCount(4)
})
