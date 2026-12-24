import { expect, test } from '@playwright/test'
import { newDocument, STORAGE_KEY } from '../../src/storage.js'

const body = '# Viagem\n\n- [ ] Comprar passagem 🕒 15:00 📅 2026-12-23\n'

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-22T12:00:00'))
  await page.addInitScript(
    ({ key, doc }) => {
      window.synced = []
      window.asked = 0
      window.SlothSystem = {
        syncReminders: (json) => window.synced.push(JSON.parse(json)),
        notificationState: () => 'denied',
        requestNotifications: () => {
          window.asked += 1
          setTimeout(() => window.__slothNotifications('denied'))
        },
        openNotificationSettings: () => (window.settings = true),
        exactReminders: () => false,
      }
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

test('o lembrete vai para o Android e pede a permissão que falta', async ({ page }) => {
  await page.locator('[data-note-id="a"]').click()
  await page.locator('.markdown .task-date').tap()
  await page.getByRole('dialog', { name: 'Concluir até' }).waitFor()
  await page.keyboard.press('Escape')
  await page.locator('.markdown').getByRole('checkbox').dispatchEvent('contextmenu')
  const sheet = page.locator('.task-status-menu')
  await sheet.getByRole('menuitem', { name: /^Lembrete/ }).tap()
  const picker = page.getByRole('dialog', { name: 'Lembrete' })
  for (const control of await picker.locator('.task-time button:visible, .task-wheel').all())
    expect((await control.boundingBox()).height).toBeGreaterThanOrEqual(44)
  // The save button stays on the screen, even with the longest list of shortcuts.
  await expect(picker.getByRole('button', { name: /^Salvar/ })).toBeInViewport({ ratio: 1 })
  await picker.getByRole('button', { name: /^10 minutos antes/ }).tap()
  await expect
    .poll(() => page.evaluate(() => window.synced.at(-1)))
    .toMatchObject([
      {
        title: 'Comprar passagem',
        body: 'Viagem',
        noteId: 'a',
        line: 3,
        at: new Date('2026-12-23T14:50:00').getTime(),
      },
    ])
  expect(await page.evaluate(() => window.asked)).toBe(1)
  await page.getByRole('button', { name: 'Abrir ajustes' }).tap()
  expect(await page.evaluate(() => window.settings)).toBe(true)
})

test('um lembrete que veio de outro aparelho pede a permissão uma única vez', async ({ page }) => {
  await page.addInitScript((key) => {
    const doc = JSON.parse(localStorage.getItem(key))
    doc.notes[0].body = '# Viagem\n\n- [ ] Comprar passagem ⏰ 2026-12-23 09:00\n'
    localStorage.setItem(key, JSON.stringify(doc))
  }, STORAGE_KEY)
  await page.reload()
  await expect.poll(() => page.evaluate(() => window.asked)).toBe(1)
  await page.reload()
  await expect.poll(() => page.evaluate(() => window.synced.length)).toBeGreaterThan(0)
  expect(await page.evaluate(() => window.asked)).toBe(0)
})
