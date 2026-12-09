import { expect, test } from '@playwright/test'
import { STORAGE_KEY, newDocument } from '../../src/storage.js'

const fixture = {
  ...newDocument(),
  groups: ['Trabalho', 'Pessoal'],
  notes: [
    {
      id: 'zeta',
      name: 'Zeta.md',
      body: '# Zeta\n\nNota solta recente.',
      revision: 0,
    },
    {
      id: 'alfa',
      name: 'Alfa.md',
      body: '# Alfa\n\nOutra nota solta.',
      revision: 0,
    },
    {
      id: 'sprint',
      name: 'Sprint.md',
      body: '# Sprint\n\nPlanejamento semanal.',
      group: 'Trabalho',
      revision: 0,
    },
    {
      id: 'receita',
      name: 'Receita.md',
      body: '# Receita\n\nBolo de cenoura.',
      group: 'Pessoal',
      revision: 0,
    },
  ],
  openIds: ['zeta'],
  activeId: 'zeta',
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(
    ({ key, doc }) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(doc))
    },
    { key: STORAGE_KEY, doc: fixture },
  )
  await page.goto('/?platform=mobile')
})

test('desktop groups are collapsible and search hides groups without matches', async ({ page }) => {
  const workGroup = page.locator('details.mobile-group', { hasText: 'Trabalho' })
  const personalGroup = page.locator('details.mobile-group', { hasText: 'Pessoal' })
  const sprintNote = workGroup.locator('[data-note-id="sprint"]')
  await expect(workGroup).toBeVisible()
  await expect(personalGroup).toBeVisible()
  await expect(sprintNote).toBeVisible()

  // Collapsing a group hides its notes.
  await workGroup.locator('summary').tap()
  await expect(sprintNote).toBeHidden()
  await workGroup.locator('summary').tap()
  await expect(sprintNote).toBeVisible()

  // Search shows only groups with matches.
  await page.getByRole('button', { name: 'Buscar nas notas', exact: true }).tap()
  await page.getByRole('searchbox', { name: 'Buscar nas notas' }).fill('cenoura')
  await expect(personalGroup).toBeVisible()
  await expect(workGroup).toHaveCount(0)
})

test('sort toggle switches between recent and alphabetical and action sheet moves a note between groups', async ({
  page,
}) => {
  const looseButtons = page.locator('.mobile-notes > :not(details):not(h2) [data-note-id]')
  await expect(looseButtons.nth(0)).toContainText('Zeta')
  await expect(looseButtons.nth(1)).toContainText('Alfa')

  // Switch to alphabetical sort.
  const sortButton = page.getByRole('button', { name: 'Ordenar notas', exact: true })
  await sortButton.tap()
  await expect(sortButton).toHaveAttribute('aria-pressed', 'true')
  await expect(looseButtons.nth(0)).toContainText('Alfa')
  await expect(looseButtons.nth(1)).toContainText('Zeta')

  // Move Alfa into Trabalho via the note actions sheet.
  await page.getByRole('button', { name: 'Ações de Alfa', exact: true }).press('Enter')
  await page.getByRole('button', { name: 'Mover para pasta', exact: true }).tap()
  const groupDialog = page.getByRole('dialog', { name: 'Mover para pasta' })
  await expect(groupDialog).toBeVisible()
  await groupDialog.getByRole('button', { name: 'Trabalho', exact: true }).tap()

  const workGroup = page.locator('details.mobile-group', { hasText: 'Trabalho' })
  await expect(workGroup.locator('[data-note-id="alfa"]')).toBeVisible()
  await expect(looseButtons).toHaveCount(1)
})

test('selected notes move to a group together and Android back leaves the selection', async ({
  page,
}) => {
  await page.addInitScript(() => {
    window.finished = 0
    window.SlothShare = { finishActivity: () => window.finished++ }
  })
  await page.reload()
  const press = { isPrimary: true, button: 0, clientX: 50, clientY: 100 }
  await page.locator('[data-note-id="zeta"]').dispatchEvent('pointerdown', press)
  await expect(page.getByRole('heading', { name: '1 selecionada' })).toBeVisible()
  expect(await page.evaluate(() => window.__slothMobileBack())).toBe(true)
  await expect(page.getByRole('heading', { name: 'Sloth Note' })).toBeVisible()
  expect(await page.evaluate(() => window.finished)).toBe(0)

  await page.locator('[data-note-id="zeta"]').dispatchEvent('pointerdown', press)
  await expect(page.getByRole('heading', { name: '1 selecionada' })).toBeVisible()
  await page.locator('[data-note-id="alfa"]').tap()
  await page
    .getByRole('navigation', { name: 'Ações das notas selecionadas' })
    .getByRole('button', { name: 'Mover', exact: true })
    .tap()
  await page
    .getByRole('dialog', { name: 'Mover para pasta' })
    .getByRole('button', { name: 'Pessoal', exact: true })
    .tap()
  const personal = page.locator('details.mobile-group', { hasText: 'Pessoal' })
  await expect(personal.locator('[data-note-id="zeta"]')).toBeVisible()
  await expect(personal.locator('[data-note-id="alfa"]')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Sloth Note' })).toBeVisible()
})

test('new folder button and command create an empty folder', async ({ page }) => {
  await page.getByRole('button', { name: 'Nova pasta', exact: true }).tap()
  const sheet = page.getByRole('dialog', { name: 'Nova pasta' })
  await expect(sheet.getByRole('heading', { name: 'Nova pasta' })).toBeVisible()
  await sheet.getByRole('button', { name: 'Criar', exact: true }).tap()
  await expect(sheet.getByRole('alert')).toHaveText('Digite um nome para a pasta.')
  await sheet.getByLabel('Nome da pasta').fill('trabalho')
  await sheet.getByRole('button', { name: 'Criar', exact: true }).tap()
  await expect(sheet.getByRole('alert')).toHaveText('Já existe uma pasta com esse nome.')
  await sheet
    .getByLabel('Nome da pasta')
    .fill('Projetos com um nome bem comprido para testar quebra')
  await page.screenshot({ path: 'test-results/nova-pasta-sheet.png' })
  await sheet.getByRole('button', { name: 'Criar', exact: true }).tap()
  await expect(sheet).toBeHidden()
  await expect(
    page.locator('details.mobile-group', { hasText: 'Projetos com um nome' }),
  ).toBeVisible()
  await page.screenshot({ path: 'test-results/nova-pasta-lista.png' })

  await page.getByRole('button', { name: 'Buscar e comandos', exact: true }).tap()
  const commands = page.getByRole('dialog', { name: 'Buscar e comandos' })
  await commands.getByRole('searchbox', { name: 'Buscar e comandos' }).fill('>pasta')
  await commands.getByRole('button', { name: 'Nova pasta' }).tap()
  const second = page.getByRole('dialog', { name: 'Nova pasta' })
  await second.getByLabel('Nome da pasta').fill('Leituras')
  await second.getByLabel('Nome da pasta').press('Enter')
  await expect(page.locator('details.mobile-group', { hasText: 'Leituras' })).toBeVisible()
})
