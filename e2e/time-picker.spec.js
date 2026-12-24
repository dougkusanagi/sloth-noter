import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

const body = '# Projeto\n\n- [ ] Escrever proposta\n\nFim'
async function open(page, { theme = 'light', kind = 'Concluir até' } = {}) {
  await page.clock.setFixedTime(new Date('2026-12-22T12:00:00'))
  await page.addInitScript(
    ([body, theme]) =>
      localStorage.setItem(
        'sloth-note:v3',
        JSON.stringify({
          version: 3,
          notes: [{ id: 'a', name: 'Projeto.md', body, revision: 0 }],
          trash: [],
          openIds: ['a'],
          activeId: 'a',
          preferences: { tabsVisible: true, language: 'pt-BR', theme, fontSize: 16 },
        }),
      ),
    [body, theme],
  )
  await page.goto('/')
  await expect(page.locator('.cm-content')).toBeVisible()
  await page.locator('.cm-line', { hasText: 'Fim' }).click()
  const box = page.locator('.cm-line', { hasText: 'Escrever' }).getByRole('checkbox')
  await box.click({ button: 'right' })
  const menu = page.getByRole('menu', { name: 'Opções da tarefa' })
  if (kind) await menu.getByRole('menuitem', { name: new RegExp(`^${kind}`) }).click()
  const picker = page.getByRole('dialog', { name: kind || 'Concluir até' })
  return {
    menu,
    picker,
    hour: picker.getByRole('spinbutton', { name: 'Hora' }),
    minute: picker.getByRole('spinbutton', { name: 'Minuto' }),
    dial: picker.locator('.task-dial'),
  }
}
const center = async (locator) => {
  const box = await locator.boundingBox()
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}
const line = (page) => page.locator('.cm-line .task-date')

test('no relógio de ponteiro, a hora leva aos minutos, com clique ou arrasto', async ({ page }) => {
  const { picker, hour, minute, dial } = await open(page)
  const number = (value) => center(dial.locator(`[data-value="${value}"]`))
  const at = async (value) => page.mouse.click((await number(value)).x, (await number(value)).y)
  await at(15)
  await expect(hour).toHaveValue('15')
  await expect(
    picker.getByRole('button', { name: 'Escolher os minutos no relógio' }),
  ).toHaveAttribute('aria-pressed', 'true')
  await at(45)
  await expect(minute).toHaveValue('45')
  // Dragging reaches the minutes between the marks.
  const middle = await center(dial)
  const from = await number(45)
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  const turn = (minutes) => [
    middle.x + 70 * Math.sin((minutes / 60) * 2 * Math.PI),
    middle.y - 70 * Math.cos((minutes / 60) * 2 * Math.PI),
  ]
  await page.mouse.move(...turn(50), { steps: 4 })
  await page.mouse.move(...turn(52), { steps: 4 })
  await page.mouse.up()
  await expect(minute).toHaveValue('52')
  await picker.getByRole('button', { name: 'Salvar: hoje às 15:52' }).click()
  await expect(line(page)).toHaveText('vence hoje às 15:52')
})

test('os números rolam com a roda do mouse, o arrasto e o clique no vizinho', async ({ page }) => {
  const { picker, hour, minute } = await open(page)
  await picker.getByRole('button', { name: '09:00', exact: true }).click()
  const wheel = await center(picker.locator('.task-wheel').first())
  await page.mouse.move(wheel.x, wheel.y)
  await page.mouse.wheel(0, 100)
  await expect(hour).not.toHaveValue('09')
  await picker.getByRole('button', { name: '09:00', exact: true }).click()
  await expect(hour).toHaveValue('09')
  await expect(picker.locator('.task-wheel[data-rolling]')).toHaveCount(0)
  const row = (await picker.locator('.task-wheel-strip').first().boundingBox()).height
  // The neighbor below is the next number.
  await page.mouse.click(wheel.x, wheel.y + row)
  await expect(hour).toHaveValue('10')
  await expect(picker.locator('.task-wheel[data-rolling]')).toHaveCount(0)
  // Dragging down two rows goes back two hours; stopping first avoids the flick.
  await page.mouse.move(wheel.x, wheel.y)
  await page.mouse.down()
  await page.mouse.move(wheel.x, wheel.y + row * 2, { steps: 6 })
  await page.waitForTimeout(120)
  await page.mouse.up()
  await expect(hour).toHaveValue('08')
  await expect(minute).toHaveValue('00')
})

test('clicar no número permite digitar a hora e seguir para os minutos', async ({ page }) => {
  const { picker, hour, minute } = await open(page)
  const wheel = picker.locator('.task-wheel').first()
  for (const [typed, h, m] of [
    ['1430', '14', '30'],
    ['9:15', '09', '15'],
    ['7h05', '07', '05'],
  ]) {
    await wheel.click()
    await expect(hour).toBeFocused()
    await page.keyboard.type(typed)
    await expect(hour).toHaveValue(h)
    await expect(minute).toBeFocused()
    await expect(picker.getByRole('button', { name: `Salvar: hoje às ${h}:${m}` })).toBeVisible()
  }
  await page.keyboard.press('ArrowUp')
  await expect(minute).toHaveValue('06')
  await page.keyboard.press('Enter')
  await expect(line(page)).toHaveText('venceu hoje às 07:06')
})

test('um clique duplo no dia salva com o horário escolhido', async ({ page }) => {
  const { picker } = await open(page)
  await picker.getByRole('button', { name: '18:00', exact: true }).click()
  await picker.getByRole('button', { name: /30 de dezembro/ }).dblclick()
  await expect(picker).toHaveCount(0)
  await expect(line(page)).toHaveAttribute('aria-label', /30\/12\/2026/)
})

test('o menu da tarefa define o dia num clique e o status por número', async ({ page }) => {
  const { menu } = await open(page, { kind: '' })
  const focused = page.locator(':focus')
  await page.keyboard.press('ArrowRight')
  await expect(focused).toHaveAttribute('data-status', 'doing')
  await page.keyboard.press('ArrowDown')
  await expect(focused).toHaveAttribute('data-date-kind', 'due')
  await page.keyboard.press('ArrowRight')
  await expect(focused).toHaveText('Hoje')
  await menu.getByRole('menuitem', { name: 'Amanhã: Concluir até' }).click()
  await expect(line(page)).toHaveText('vence amanhã')
  await page.locator('.cm-line', { hasText: 'Escrever' }).getByRole('checkbox').click({
    button: 'right',
  })
  await page.keyboard.press('2')
  await expect(menu).toHaveCount(0)
  await expect(page.locator('.cm-line', { hasText: 'Escrever' })).toBeVisible()
  await expect(page.locator('.cm-content [data-status="doing"]')).toHaveCount(1)
})

for (const theme of ['light', 'dark'])
  test(`menu e seletor são acessíveis no tema ${theme}`, async ({ page }) => {
    const { menu } = await open(page, { theme, kind: '' })
    const check = async () =>
      expect(
        (await new AxeBuilder({ page }).include('.task-status-menu').analyze()).violations,
      ).toEqual([])
    await check()
    await menu.getByRole('menuitem', { name: /^Fazer no dia/ }).click()
    await check()
  })

test('sem espaço para duas colunas, ficam os números e o relógio de ponteiro sai', async ({
  page,
}) => {
  await page.setViewportSize({ width: 420, height: 560 })
  const { picker, hour, dial } = await open(page)
  await expect(dial).toBeHidden()
  await expect(picker.getByRole('button', { name: /^Salvar/ })).toBeInViewport({ ratio: 1 })
  await hour.fill('08')
  await expect(picker.getByRole('button', { name: 'Salvar: hoje às 08:00' })).toBeInViewport({
    ratio: 1,
  })
})
