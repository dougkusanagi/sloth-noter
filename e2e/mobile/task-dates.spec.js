import { expect, test } from '@playwright/test'
import { newDocument, STORAGE_KEY } from '../../src/storage.js'

const body =
  '# Viagem\n\n- [ ] Reservar pousada\n    - [ ] Comparar preços\n- [ ] Comprar passagem 📅 2026-12-23\n'

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-22T12:00:00'))
  await page.addInitScript(
    ({ key, doc }) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(doc))
    },
    {
      key: STORAGE_KEY,
      doc: {
        ...newDocument(),
        notes: [{ id: 'a', name: 'Viagem.md', body, revision: 0 }],
        openIds: ['a'],
        activeId: 'a',
      },
    },
  )
  await page.goto('/?platform=mobile')
})

/** Holds a finger on the element with real touch input. */
async function hold(page, locator, { moveBy = 0 } = {}) {
  const box = await locator.boundingBox()
  const point = { x: box.x + Math.min(40, box.width / 2), y: box.y + box.height / 2 }
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] })
  if (moveBy)
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: point.x, y: point.y + moveBy }],
    })
  // Real time: the browser itself must see a long press, not a tap.
  await page.waitForTimeout(700)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
}
const saved = (page) =>
  page.evaluate((key) => JSON.parse(localStorage.getItem(key)).notes[0].body, STORAGE_KEY)

test('manter pressionada uma tarefa na leitura abre as datas daquela tarefa', async ({ page }) => {
  await page.locator('[data-note-id="a"]').click()
  await hold(page, page.getByText('Comparar preços'))
  const sheet = page.locator('.task-status-menu')
  await expect(sheet).toBeVisible()
  // A sheet at the bottom, with full touch targets and nothing outside the screen.
  const box = await sheet.boundingBox()
  const screen = page.viewportSize()
  expect(box.width).toBe(screen.width)
  expect(Math.round(box.y + box.height)).toBe(screen.height)
  for (const item of await sheet.getByRole('menuitem').all())
    expect((await item.boundingBox()).height).toBeGreaterThanOrEqual(44)
  await sheet.getByRole('menuitem', { name: /^Concluir até/ }).click()
  await page
    .getByRole('dialog', { name: 'Concluir até' })
    .getByRole('button', { name: /Hoje/ })
    .click()
  await expect(page.getByRole('listitem').filter({ hasText: /^Comparar preços/ })).toContainText(
    'vence hoje',
  )
  await expect.poll(() => saved(page)).toContain('    - [ ] Comparar preços 📅 2026-12-22\n')
  expect(await saved(page)).toContain('- [ ] Reservar pousada\n')
  // The next tap works as usual.
  await page.getByRole('checkbox').first().tap()
  await expect.poll(() => saved(page)).toContain('- [x] Reservar pousada')
})

test('rolar com o dedo na tarefa não abre o menu', async ({ page }) => {
  await page.locator('[data-note-id="a"]').click()
  await hold(page, page.getByText('Reservar pousada'), { moveBy: 60 })
  await expect(page.locator('.task-status-menu')).toHaveCount(0)
})

test('tocar no selo abre o calendário e permite remover a data', async ({ page }) => {
  await page.locator('[data-note-id="a"]').click()
  const chip = page.locator('.markdown .task-date')
  await expect(chip).toHaveText('vence amanhã')
  await expect(page.locator('.markdown')).not.toContainText('📅')
  await chip.tap()
  const picker = page.getByRole('dialog', { name: 'Concluir até' })
  await expect(picker).toBeVisible()
  expect((await picker.boundingBox()).width).toBe(page.viewportSize().width)
  for (const day of [
    picker.locator('.task-date-day').first(),
    picker.locator('.task-date-nav').first(),
  ])
    expect((await day.boundingBox()).height).toBeGreaterThanOrEqual(44)
  // The day just tapped shows as chosen, though the finger leaves the hover behind.
  const color = (locator) =>
    locator.evaluate((element) => getComputedStyle(element).backgroundColor)
  const accent = await color(picker.locator('[aria-pressed="true"].task-date-day'))
  const day = picker.getByRole('button', { name: /30 de dezembro/ })
  await day.tap()
  await day.hover()
  expect(await color(day)).toBe(accent)
  const save = picker.getByRole('button', { name: 'Salvar: qua, 30/12' })
  await save.hover()
  expect(await color(save)).toBe(accent)
  await picker.getByRole('button', { name: /^Remover/ }).tap()
  await expect(chip).toHaveCount(0)
})

test('no Quadro, segurar o cartão abre o menu com as datas', async ({ page }) => {
  await page.locator('[data-note-id="a"]').click()
  await page.getByRole('button', { name: 'Ver como quadro' }).click()
  await hold(page, page.locator('.board-card').first())
  await page.getByRole('menuitem', { name: /^Concluir até/ }).click()
  await page.getByRole('button', { name: /Próxima semana/ }).click()
  await expect(page.locator('.board-card').first()).toContainText('vence em 6 dias')
})

test('tocar fora fecha o menu sem marcar a tarefa que está atrás', async ({ page }) => {
  await page.locator('[data-note-id="a"]').click()
  const boxes = page.locator('.markdown').getByRole('checkbox')
  const box = await boxes.first().boundingBox()
  await hold(page, page.getByText('Comprar passagem'))
  await expect(page.locator('.task-menu-title')).toHaveText('Comprar passagem')
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2)
  await expect(page.locator('.task-status-menu')).toHaveCount(0)
  await expect(boxes.first()).not.toBeChecked()
})
