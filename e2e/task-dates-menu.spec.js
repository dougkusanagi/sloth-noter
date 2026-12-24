import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

const body = '# Projeto\n\n- [ ] Escrever proposta\n- [ ] Revisar 📅 2026-12-23\n\nFim'
const mode = (page, name) => page.getByRole('radio', { name, exact: true }).check({ force: true })
const source = async (page) => {
  await mode(page, 'Código')
  return page.locator('textarea')
}

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-22T12:00:00'))
  await page.addInitScript((body) => {
    localStorage.setItem(
      'sloth-note:v3',
      JSON.stringify({
        version: 3,
        notes: [{ id: 'a', name: 'Projeto.md', body, revision: 0 }],
        trash: [],
        openIds: ['a'],
        activeId: 'a',
        preferences: { tabsVisible: true, language: 'pt-BR', theme: 'light', fontSize: 16 },
      }),
    )
  }, body)
  await page.goto('/')
  await expect(page.locator('.cm-content')).toBeVisible()
})

test('clique direito no texto da tarefa define o prazo, e o selo abre o calendário', async ({
  page,
}) => {
  await page.locator('.cm-line', { hasText: 'Fim' }).click()
  await page.locator('.cm-line', { hasText: 'Escrever proposta' }).click({ button: 'right' })
  const menu = page.getByRole('menu', { name: 'Opções da tarefa' })
  await expect(menu.getByRole('menuitemradio')).toHaveCount(5)
  await menu.getByRole('menuitem', { name: /^Concluir até/ }).click()
  const picker = page.getByRole('dialog', { name: 'Concluir até' })
  expect(
    (await new AxeBuilder({ page }).include('.task-status-menu').analyze()).violations,
  ).toEqual([])
  await picker.getByRole('button', { name: /Amanhã/ }).click()
  await expect(picker).toHaveCount(0)
  const chips = page.locator('.cm-line .task-date')
  await expect(chips).toHaveText(['vence amanhã', 'vence amanhã'])

  await page.locator('.cm-line', { hasText: 'Fim' }).click()
  await chips.nth(1).click()
  await picker.getByRole('button', { name: 'Próximo mês' }).click()
  await picker.getByRole('button', { name: /15 de janeiro de 2027/ }).click()
  // The day waits for the time; saving is another step.
  await expect(picker).toBeVisible()
  await picker.getByRole('button', { name: 'Salvar: sex, 15/01' }).click()
  await expect(await source(page)).toHaveValue(
    '# Projeto\n\n- [ ] Escrever proposta 📅 2026-12-23\n- [ ] Revisar 📅 2027-01-15\n\nFim',
  )
})

test('o calendário funciona pelo teclado e remove a data', async ({ page }) => {
  await page.locator('.cm-line', { hasText: 'Fim' }).click()
  await page.locator('.cm-line .task-date').click()
  const picker = page.getByRole('dialog', { name: 'Concluir até' })
  await expect(picker.getByRole('button', { name: /23 de dezembro/ }).last()).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Enter')
  await expect(page.locator('.cm-line .task-date')).toHaveAttribute(
    'aria-label',
    'Concluir até 31/12/2026',
  )
  await page.locator('.cm-line .task-date').click()
  await page.keyboard.press('Escape')
  await expect(picker).toHaveCount(0)
  await page.locator('.cm-line .task-date').click()
  await picker.getByRole('button', { name: /^Remover/ }).click()
  await expect(await source(page)).toHaveValue(/- \[ \] Revisar\n/)
})

test('fora de tarefas e sobre texto selecionado o clique direito não abre o menu', async ({
  page,
}) => {
  const menu = page.locator('.task-status-menu')
  await page.locator('.cm-line', { hasText: 'Fim' }).click({ button: 'right' })
  await expect(menu).toHaveCount(0)
  await page
    .locator('.cm-line', { hasText: 'Escrever proposta' })
    .dblclick({ position: { x: 60, y: 12 } })
  await page
    .getByText('Escrever')
    .first()
    .click({ button: 'right', position: { x: 60, y: 12 } })
  await expect(menu).toHaveCount(0)
})

test('na Leitura, na aba Tarefas e no Quadro as datas também são editáveis', async ({ page }) => {
  const picker = page.getByRole('dialog', { name: 'Concluir até' })
  await mode(page, 'Leitura')
  await page.locator('.task-date').first().click()
  await picker.getByRole('button', { name: /Hoje/ }).click()
  await expect(page.locator('.task-date').first()).toHaveText('vence hoje')

  await mode(page, 'Quadro')
  const card = page.locator('.board-card', { hasText: 'Revisar' })
  await expect(card.locator('.board-card-text')).not.toContainText('📅')
  await card.getByText('vence hoje').click()
  await picker.getByRole('button', { name: /Amanhã/ }).click()
  await expect(card).toContainText('vence amanhã')
  await page.locator('.board-card', { hasText: 'Escrever' }).click({ button: 'right' })
  await page.getByRole('menuitem', { name: /^Fazer no dia/ }).click()
  await page.getByRole('button', { name: /Próxima semana/ }).click()

  await page
    .getByRole('button', { name: 'Editar tarefa: Revisar', exact: true })
    .click({ position: { x: 12, y: 12 } })
  const dialog = page.getByRole('dialog', { name: 'Editar cartão' })
  await dialog.locator('[data-date-kind="due"]').click()
  await page
    .getByRole('dialog', { name: 'Concluir até' })
    .getByRole('button', { name: /Hoje/ })
    .click()
  await expect(dialog.getByLabel('Texto da tarefa')).toHaveValue('Revisar')
  await dialog.locator('[data-date-kind="due"]').click()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'Salvar' }).click()
  await expect(await source(page)).toHaveValue(
    '# Projeto\n\n- [ ] Escrever proposta ⏳ 2026-12-28\n- [ ] Revisar 📅 2026-12-22\n\nFim',
  )
})

test('Esc volta do calendário ao menu, e o X da linha remove só aquela data', async ({ page }) => {
  await page.locator('.cm-line', { hasText: 'Fim' }).click()
  await page.locator('.cm-line', { hasText: 'Revisar' }).getByRole('checkbox').click({
    button: 'right',
  })
  const menu = page.getByRole('menu', { name: 'Opções da tarefa' })
  await menu.getByRole('menuitem', { name: /^Fazer no dia/ }).click()
  await expect(page.getByRole('dialog', { name: 'Fazer no dia' })).toContainText(
    'Dia em que você pretende fazer',
  )
  await page.keyboard.press('Escape')
  await expect(menu.getByRole('menuitem', { name: /^Fazer no dia/ })).toBeFocused()
  await menu.getByRole('menuitem', { name: /^Remover data/ }).click()
  await expect(menu).toHaveCount(0)
  await expect(await source(page)).toHaveValue(/- \[ \] Revisar\n/)
})
