import { test, expect } from '@playwright/test'
import { newDocument, STORAGE_KEY } from '../src/storage.js'

const seededDocument = () => ({
  ...newDocument(),
  groups: ['Projetos'],
  notes: [
    {
      id: 'n1',
      name: 'Planejamento.md',
      group: 'Projetos',
      body: '# Planejamento\n\nMetas e entregas da semana.',
      revision: 1,
      modifiedAt: 300,
    },
    {
      id: 'n2',
      name: 'Reunião.md',
      group: 'Projetos',
      body: '# Reunião\n\nResumo dos próximos passos.',
      revision: 1,
      modifiedAt: 200,
    },
    {
      id: 'n3',
      name: 'Referências.md',
      body: '# Referências\n\nLinks e anotações rápidas.',
      revision: 1,
      modifiedAt: 100,
    },
  ],
  openIds: ['n1', 'n2', 'n3'],
  activeId: 'n1',
  preferences: { ...newDocument().preferences, sidebarVisible: true, tabsVisible: true },
})

test.beforeEach(async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const doc = seededDocument()
  await page.addInitScript(
    ({ key, doc }) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(doc))
    },
    { key: STORAGE_KEY, doc },
  )
  await page.goto('/')
  await expect(page.locator('.tab-wrap')).toHaveCount(3)
})

test('copy note path from tab and sidebar context menus only', async ({ page }) => {
  await expect(page.locator('.tab-copy-path')).toHaveCount(0)
  await expect(page.locator('.note-copy-path')).toHaveCount(0)

  // Copy path from tab context menu (note inside a folder)
  await page.locator('.tab').filter({ hasText: 'Reunião' }).click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Copiar caminho' }).click()
  await expect(page.getByText('Caminho da nota copiado.')).toBeVisible()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('Projetos/Reunião.md')

  // Copy path from sidebar note context menu (loose note)
  const looseRow = page.locator('.note-list-row').filter({ hasText: 'Referências' })
  await looseRow.locator('.note-item').click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Copiar caminho' }).click()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('Referências.md')
})
