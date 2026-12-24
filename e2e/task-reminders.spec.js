import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

const KEY = 'sloth-note:v3'
async function start(page, body, now = '2026-12-22T12:00:00') {
  await page.clock.install({ time: new Date(now) })
  await page.addInitScript(
    ([key, body]) => {
      window.shown = []
      window.Notification = class {
        static permission = 'granted'
        static requestPermission = async () => 'granted'
        constructor(title, options) {
          window.shown.push([title, options.body])
        }
        close() {}
      }
      if (localStorage.getItem(key)) return
      localStorage.setItem(
        key,
        JSON.stringify({
          version: 3,
          notes: [
            { id: 'a', name: 'Outra.md', body: '# Outra\n\nTexto', revision: 0 },
            { id: 'b', name: 'Casa.md', body, revision: 0 },
          ],
          trash: [],
          openIds: ['b'],
          activeId: 'b',
          preferences: { tabsVisible: true, language: 'pt-BR', theme: 'light', fontSize: 16 },
        }),
      )
    },
    [KEY, body],
  )
  await page.goto('/')
  await expect(page.locator('.cm-content')).toBeVisible()
}
const line = (page, text) => page.locator('.cm-line', { hasText: text })
const saved = (page) =>
  page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)).notes.find((note) => note.id === 'b').body,
    KEY,
  )
const openDate = async (page, text, name) => {
  await line(page, text).getByRole('checkbox').click({ button: 'right' })
  await page.getByRole('menuitem', { name: new RegExp(`^${name}`) }).click()
  return page.getByRole('dialog', { name })
}

test('define, muda e remove o horário do prazo', async ({ page }) => {
  await start(page, '# Casa\n\n- [ ] Pagar conta\n\nFim')
  let picker = await openDate(page, 'Pagar', 'Concluir até')
  const field = picker.getByRole('spinbutton', { name: 'Hora' })
  const minutes = picker.getByRole('spinbutton', { name: 'Minuto' })
  await field.fill('9h75')
  await expect(picker.getByText('Digite um horário entre 00:00 e 23:59.')).toBeVisible()
  await expect(picker.getByRole('button', { name: 'Salvar' })).toBeDisabled()
  await field.fill('1430')
  await expect(field).toHaveValue('14')
  await expect(minutes).toHaveValue('30')
  await expect(picker.getByRole('button', { name: 'Salvar: hoje às 14:30' })).toBeVisible()
  expect(
    (await new AxeBuilder({ page }).include('.task-status-menu').analyze()).violations,
  ).toEqual([])
  // Everything fits in the window after the button appears.
  const box = await picker.boundingBox()
  expect(box.y + box.height).toBeLessThanOrEqual(page.viewportSize().height)
  await picker.getByRole('button', { name: /Amanhã/ }).click()
  await expect.poll(() => saved(page)).toContain('- [ ] Pagar conta 🕒 14:30 📅 2026-12-23\n')

  await line(page, 'Fim').click()
  const chip = page.locator('.cm-line .task-date')
  await expect(chip).toHaveText('vence amanhã às 14:30')
  await chip.click()
  picker = page.getByRole('dialog', { name: 'Concluir até' })
  await minutes.focus()
  for (let i = 0; i < 3; i++) await page.keyboard.press('PageUp')
  await picker.getByRole('button', { name: 'Salvar: amanhã às 14:45' }).click()
  await expect(chip).toHaveText('vence amanhã às 14:45')
  await chip.click()
  await picker.getByRole('button', { name: 'Sem horário' }).click()
  await picker.getByRole('button', { name: 'Salvar: amanhã' }).click()
  await expect.poll(() => saved(page)).toContain('- [ ] Pagar conta 📅 2026-12-23\n')
})

test('o lembrete avisa na hora, pode ser adiado e abre a tarefa', async ({ page }) => {
  await start(page, '# Casa\n\n- [ ] Pagar conta 🕒 14:00 📅 2026-12-22\n\nFim')
  const picker = await openDate(page, 'Pagar', 'Lembrete')
  await picker.getByRole('button', { name: '09:00', exact: true }).click()
  await expect(picker.getByText('Esse horário já passou. Escolha outro.')).toBeVisible()
  await picker.getByRole('button', { name: /^1 hora antes/ }).click()
  await expect
    .poll(() => saved(page))
    .toContain('- [ ] Pagar conta ⏰ 2026-12-22 13:00 🕒 14:00 📅 2026-12-22\n')
  const notice = page.locator('[data-sonner-toast]', { hasText: 'Pagar conta' })
  await page.clock.fastForward('59:00')
  await expect(notice).toHaveCount(0)
  await page.clock.fastForward('01:30')
  await expect(notice).toContainText('Lembrete · Casa')
  await expect.poll(() => page.evaluate(() => window.shown)).toEqual([['Pagar conta', 'Casa']])
  await notice.getByRole('button', { name: 'Adiar 10 min' }).click()
  await expect(page.getByText('Lembrete adiado para 13:10')).toBeVisible()
  await page.clock.fastForward('00:10')
  await expect(notice).toHaveCount(0)
  await page.clock.fastForward('10:30')
  await expect(notice).toBeVisible()
  await page.getByText('Outra', { exact: true }).first().click()
  await expect(line(page, 'Texto')).toBeVisible()
  await notice.getByRole('button', { name: 'Abrir tarefa' }).click()
  await expect(line(page, 'Pagar conta')).toBeVisible()
  await expect(notice).toHaveCount(0)
})

test('lembretes vencidos com o app fechado aparecem uma vez, e concluir retira o aviso', async ({
  page,
}) => {
  await start(
    page,
    '# Casa\n\n- [ ] Regar plantas ⏰ 2026-12-22 08:00\n- [ ] Antigo ⏰ 2026-12-01 08:00\n\nFim',
  )
  const notices = page.locator('[data-sonner-toast]')
  await expect(notices).toHaveCount(1)
  await expect(notices).toContainText('Regar plantas')
  await line(page, 'Regar').getByRole('checkbox').click()
  await expect(notices.filter({ hasText: 'Lembrete ·' })).toHaveCount(0)
  await page.reload()
  await expect(page.locator('.cm-content')).toBeVisible()
  await page.clock.fastForward('01:00')
  await expect(notices).toHaveCount(0)
})

test('os lembretes podem ser desligados só neste aparelho', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('sloth-note:reminders-off', 'true'))
  await start(page, '# Casa\n\n- [ ] Regar ⏰ 2026-12-22 08:00\n\nFim')
  await page.clock.fastForward('01:00')
  await expect(page.locator('[data-sonner-toast]')).toHaveCount(0)
})
