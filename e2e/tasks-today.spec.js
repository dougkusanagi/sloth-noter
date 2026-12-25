import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { newDocument, STORAGE_KEY } from '../src/storage.js'

const notes = [
  {
    id: 'a',
    name: 'Site.md',
    body: '# Site\n\n- [ ] Pagar domínio 📅 2026-12-20\n- [ ] Revisar contrato 🕒 14:30 📅 2026-12-24\n- [ ] Pedir fotos',
    revision: 0,
  },
  {
    id: 'b',
    name: 'Casa.md',
    body: '# Casa\n\n- [ ] Ligar para o encanador 🕒 09:00 ⏳ 2026-12-22\n- [ ] Comprar pão ⏳ 2026-12-24\n- [ ] Trocar lâmpada 📅 2026-12-26\n- [ ] Pintar o quarto 📅 2027-02-01',
    revision: 0,
  },
]

for (const [platform, size] of [
  ['computador', { width: 1280, height: 800 }],
  ['celular', { width: 390, height: 844 }],
]) {
  const mobile = platform === 'celular'
  test.describe(platform, () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize(size)
      await page.clock.setFixedTime(new Date('2026-12-24T12:00:00'))
      await page.addInitScript(
        ({ key, doc }) => {
          if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(doc))
        },
        {
          key: STORAGE_KEY,
          doc: { ...newDocument(), notes, openIds: ['a'], activeId: 'a' },
        },
      )
      await page.goto(mobile ? '/?platform=mobile' : '/')
      await openTasks(page)
      await page.getByRole('radio', { name: 'Hoje', exact: true }).check({ force: true })
    })
    const openTasks = (page) =>
      page
        .getByRole('button', { name: /^Tarefas/ })
        .first()
        .click()
    const group = (page, name) => page.getByRole('group', { name, exact: true })
    const bodies = (page) =>
      page.evaluate(
        (key) =>
          JSON.parse(localStorage.getItem(key))
            .notes.map((note) => note.body)
            .join('\n'),
        STORAGE_KEY,
      )

    test('Hoje junta as tarefas de todas as notas por dia e horário', async ({ page }) => {
      await expect(group(page, 'Atrasadas').locator('.task-text')).toHaveText([
        'Pagar domínio',
        'Ligar para o encanador',
      ])
      await expect(group(page, 'Hoje').locator('.task-text')).toHaveText([
        'Revisar contrato',
        'Comprar pão',
      ])
      await expect(group(page, 'Hoje').locator('.task-note-name')).toHaveText(['Site', 'Casa'])
      await expect(group(page, 'Próximos 7 dias').locator('.task-text')).toHaveText([
        'Trocar lâmpada',
      ])
      const results = await new AxeBuilder({ page }).include('.tasks-library').analyze()
      expect(results.violations).toEqual([])
      await group(page, 'Hoje')
        .getByRole('checkbox', { name: /Comprar pão/ })
        .click()
      await expect(group(page, 'Hoje').locator('.task-text')).toHaveText(['Revisar contrato'])
      // The choice stays, and the rest is one click away.
      await page.reload()
      await openTasks(page)
      await expect(page.getByRole('radio', { name: 'Hoje', exact: true })).toBeChecked()
      await page.getByRole('button', { name: /1 para depois · 1 sem data/ }).click()
      await expect(page.getByRole('radio', { name: 'Por nota', exact: true })).toBeChecked()
      await expect(page.getByText('Pedir fotos').first()).toBeVisible()
    })

    test('as atrasadas passam todas para hoje e podem ser desfeitas', async ({ page }) => {
      const before = await bodies(page)
      await page.getByRole('button', { name: 'Passar para hoje' }).click()
      await expect(group(page, 'Atrasadas')).toHaveCount(0)
      await expect(group(page, 'Hoje').locator('.task-text')).toHaveCount(4)
      await expect.poll(() => bodies(page)).toContain('encanador 🕒 09:00 ⏳ 2026-12-24')
      expect(await bodies(page)).toContain('Pagar domínio 📅 2026-12-24')
      await page.getByRole('button', { name: 'Desfazer' }).last().click()
      await expect(group(page, 'Atrasadas').locator('.task-text')).toHaveCount(2)
      await expect.poll(() => bodies(page)).toBe(before)
    })
  })
}
