import { expect, test } from '@playwright/test'
import { newDocument, STORAGE_KEY } from '../../src/storage.js'

const body =
  '# Viagem\n\n## Preparar\n\n- [ ] Reservar pousada 📅 2026-12-23\n- [ ] Comprar passagem\n\n```js\nconst total = 1\n```\n'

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
        notes: [
          { id: 'a', name: 'Viagem.md', body, revision: 0 },
          { id: 'b', name: 'Compras.md', body: '# Compras\n', revision: 0 },
        ],
        openIds: ['a'],
        activeId: 'a',
      },
    },
  )
})

/**
 * Give each move a 16 ms frame. Gesture velocity uses event.timeStamp, so a busy
 * worker must not turn a flick into a slow drag or a pause before release.
 */
async function swipe(page, from, by, { steps = 6, hold = 0 } = {}) {
  const cdp = await page.context().newCDPSession(page)
  const start = Date.now()
  const touch = (type, touchPoints, elapsed = 0) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints, timestamp: (start + elapsed) / 1000 })
  await touch('touchStart', [from])
  for (let i = 1; i <= steps; i++)
    await touch(
      'touchMove',
      [{ x: from.x + ((by.x ?? 0) * i) / steps, y: from.y + ((by.y ?? 0) * i) / steps }],
      i * 16,
    )
  if (hold) await page.waitForTimeout(hold)
  await touch('touchEnd', [], steps * 16 + hold + 1)
}
/** Where to grab an element, once its entrance ended. */
const topOf = async (locator) => {
  await locator.evaluate(() =>
    Promise.all(document.getAnimations().map((animation) => animation.finished)),
  )
  const box = await locator.boundingBox()
  return { x: box.x + box.width / 3, y: box.y + 20 }
}

test('na leitura, o círculo da seção marca as tarefas em vez de recolher', async ({ page }) => {
  await page.goto('/?platform=mobile')
  await page.locator('[data-note-id="a"]').click()
  await page.locator('.markdown h2 .task-checkbox').tap()
  await expect(page.locator('.markdown li .task-checkbox')).toHaveCount(2)
  for (const box of await page.locator('.markdown li .task-checkbox').all())
    await expect(box).toBeChecked()
})

test.describe('gestos com animação', () => {
  test.use({ reducedMotion: 'no-preference' })

  test('a folha acompanha o dedo, volta se ele parar perto e fecha com um movimento rápido', async ({
    page,
  }) => {
    await page.goto('/?platform=mobile')
    await page.getByRole('button', { name: 'Ações de Compras' }).press('Enter')
    const sheet = page.locator('.mobile-sheet')
    const heading = page.locator('.mobile-sheet-heading')
    await expect(heading).toBeVisible()
    const start = await topOf(heading)
    const open = (await sheet.boundingBox()).y
    const cdp = await page.context().newCDPSession(page)
    const touch = (type, y) =>
      cdp.send('Input.dispatchTouchEvent', { type, touchPoints: y ? [{ x: start.x, y }] : [] })
    await touch('touchStart', start.y)
    await touch('touchMove', start.y + 30)
    await touch('touchMove', start.y + 60)
    // No transition between the finger and the sheet.
    await expect(sheet).toHaveCSS('transform', /matrix\(1, 0, 0, 1, 0, (5\d|60)/)
    await page.waitForTimeout(150)
    await touch('touchEnd')
    await expect.poll(async () => (await sheet.boundingBox()).y).toBe(open)
    // The sheet can cross its resting position before the return transition ends.
    await swipe(page, await topOf(heading), { y: 110 }, { steps: 2 })
    await expect(sheet).toHaveCount(0)
  })

  test('o menu da tarefa fecha ao ser arrastado para baixo', async ({ page }) => {
    await page.goto('/?platform=mobile')
    await page.locator('[data-note-id="a"]').click()
    await page.locator('.markdown .task-date').tap()
    const menu = page.locator('.task-status-menu')
    await expect(menu).toBeVisible()
    await swipe(page, await topOf(menu), { y: 200 })
    await expect(menu).toHaveCount(0)
  })

  test('um deslize curto e rápido leva a nota para a lixeira; voltar atrás desiste', async ({
    page,
  }) => {
    await page.goto('/?platform=mobile')
    const row = page.locator('[data-note-id="b"]')
    const box = await row.boundingBox()
    const from = { x: box.x + box.width * 0.7, y: box.y + box.height / 2 }
    await swipe(page, from, { x: -50 }, { steps: 6, hold: 200 })
    await expect(row).toBeVisible()
    await swipe(page, from, { x: -84 }, { steps: 1 })
    await expect(row).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Desfazer' })).toBeVisible()
  })
})

test('botões, tarefas e código têm área de toque de 44 px', async ({ page }) => {
  await page.goto('/?platform=mobile')
  await page.getByRole('button', { name: 'Tarefas', exact: true }).tap()
  const task = page.locator('.task-row').first()
  await expect(task).toBeVisible()
  expect((await task.boundingBox()).height).toBeGreaterThanOrEqual(44)
  const open = await task.locator('.task-open-note').boundingBox()
  expect(Math.min(open.width, open.height)).toBeGreaterThanOrEqual(44)
  // The date is under the text, not squeezing it.
  const text = await task.locator('.task-text').boundingBox()
  const date = await task.locator('.task-date').boundingBox()
  expect(date.y).toBeGreaterThanOrEqual(text.y + text.height - 1)
  // The circle answers to a finger that lands beside it.
  const circle = await task.locator('.task-checkbox').boundingBox()
  await page.touchscreen.tap(circle.x - 8, circle.y + circle.height + 6)
  await expect(page.getByText('Reservar pousada')).toHaveCount(0)

  await page.getByRole('button', { name: 'Notas', exact: true }).tap()
  await page.locator('[data-note-id="a"]').click()
  const code = await page.locator('.markdown pre code').boundingBox()
  for (const button of await page.locator('.code-block-tools button').all()) {
    const tool = await button.boundingBox()
    expect(tool.height).toBeGreaterThanOrEqual(44)
    expect(tool.y + tool.height).toBeLessThanOrEqual(code.y + 1)
  }
  await page.getByRole('button', { name: 'Editar', exact: true }).tap()
  const fold = page.locator('.cm-fold-toggle').first()
  const arrow = await fold.boundingBox()
  expect(arrow.x).toBeGreaterThanOrEqual(0)
  expect(arrow.x + arrow.width).toBeLessThanOrEqual(page.viewportSize().width)
  expect(Math.min(arrow.width, arrow.height)).toBeGreaterThanOrEqual(44)
  await fold.tap()
  await expect(page.locator('.cm-content')).not.toContainText('Comprar passagem')
})

test('uma nota nova sem título aparece como Nova nota', async ({ page }) => {
  await page.goto('/?platform=mobile')
  await page.getByRole('button', { name: 'Nova nota', exact: true }).tap()
  await expect(page.locator('.mobile-header')).toContainText('Nova nota')
})

test('dados danificados são explicados sem mensagem técnica à mostra', async ({ page }) => {
  await page.addInitScript((key) => localStorage.setItem(key, '{"version":3}'), STORAGE_KEY)
  await page.goto('/?platform=mobile')
  await expect(page.getByText('Não foi possível ler suas notas.')).toBeVisible()
  await expect(page.getByText(/^Invalid/)).toBeHidden()
  await page.getByText('Detalhe técnico').tap()
  await expect(page.getByText(/^Invalid/)).toBeVisible()
})
