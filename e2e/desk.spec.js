import { test, expect } from '@playwright/test'
import { newDocument, STORAGE_KEY } from '../src/storage.js'

async function seed(page, interruptions = 0) {
  const data = {
    ...newDocument(),
    openIds: ['a', 'b'],
    activeId: 'a',
    pinnedIds: ['a'],
    notes: [
      {
        id: 'a',
        name: 'Guia.md',
        body: '# Guia\n\n## Notas\n\nPrimeira frase\n\n## Entrevistas\n\n- [ ] Rever perguntas',
        revision: 0,
      },
      {
        id: 'b',
        name: 'Expedição.md',
        body: '# Expedição\n\n## Orçamento\n\nTrem e hotel\n\n## Equipamento\n\nCâmera',
        revision: 0,
      },
      { id: 'c', name: 'Arquivo.md', body: '# Arquivo\n\nDocumento independente', revision: 0 },
    ],
  }
  await page.addInitScript(
    ({ key, data, interruptions }) => {
      if (localStorage.getItem(key)) return
      localStorage.setItem(key, JSON.stringify(data))
      if (interruptions) localStorage.setItem('sloth:session-running', String(interruptions))
    },
    { key: STORAGE_KEY, data, interruptions },
  )
  await page.goto('/')
}
async function desk(page, tab) {
  await page.locator('.menu-trigger').click()
  await page.getByRole('menuitem', { name: 'Retomar trabalho' }).click()
  await page.locator('.desk').getByRole('button', { name: 'Ferramentas' }).click()
  await page.locator('[data-tool="' + tab + '"]').click()
  return page.locator('.desk-page')
}
test('spaces restore tabs and pins after reload without reverting edits', async ({ page }) => {
  await seed(page)
  const panel = await desk(page, 'spaces')
  await panel.getByRole('textbox').fill('Redação')
  await panel.getByText('Salvar espaço').click()
  await page.keyboard.press('Escape')
  await page.locator('.note-item').filter({ hasText: 'Arquivo' }).click()
  await expect
    .poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('sloth-note:v3')).activeId))
    .toBe('c')
  await page.reload()
  await desk(page, 'spaces')
  await panel.getByRole('button', { name: /^Redação/ }).click()
  await expect
    .poll(() =>
      page.evaluate(() => {
        const d = JSON.parse(localStorage.getItem('sloth-note:v3'))
        return [d.activeId, d.openIds, d.pinnedIds]
      }),
    )
    .toEqual(['a', ['a', 'b'], ['a']])
})

test('live sections link to their source, reflect edits, and compose a reading list', async ({
  page,
}) => {
  await seed(page)
  const panel = await desk(page, 'blocks')
  await panel.getByText('Orçamento', { exact: true }).click()
  await panel.getByText('Inserir no fim').click()
  const block = page.locator('.shared-section')
  await expect(block).toContainText('Trem e hotel')
  await block.click()
  await expect(page.locator('.note-item[aria-current]')).toContainText('Expedição')
  await page.getByRole('radio', { name: 'Código', exact: true }).check({ force: true })
  await page
    .locator('textarea')
    .fill('# Expedição\n\n## Orçamento\n\nHospedagem\n\n## Equipamento\n\nCâmera')
  await page.getByRole('radio', { name: 'Padrão', exact: true }).check({ force: true })
  await page.locator('.note-item').filter({ hasText: 'Guia' }).click()
  await expect(block).toContainText('Hospedagem')
  await desk(page, 'blocks')
  await panel.getByText('Equipamento', { exact: true }).click()
  await panel.getByText('Orçamento', { exact: true }).click()
  await panel.getByText('Criar roteiro').click()
  await expect(block).toHaveCount(2)
  await expect(block.first()).toContainText('Câmera')
})

test('local concepts, recall queue and non-destructive timeline', async ({ page }) => {
  await seed(page)
  const panel = await desk(page, 'ideas')
  await panel.getByRole('searchbox').fill('dinheiro')
  await expect(panel.locator('.desk-row')).toHaveCount(1)
  await expect(panel.locator('.desk-row')).toContainText('Expedição')
  await page.locator('[data-tool="study"]').click()
  await expect(panel).not.toContainText('Primeira frase')
  await panel.getByRole('textbox').fill('frase')
  await panel.getByText('Mostrar resposta').click()
  await expect(panel.locator('[data-found="true"]')).toHaveText('frase')
  await expect(panel).toContainText('Primeira frase')
  await panel.getByText('Revisar depois').click()
  await expect(panel.locator('.desk-card')).toContainText('Entrevistas')
  await page.locator('[data-tool="timeline"]').click()
  await panel.getByText('Marcar agora').click()
  await page.keyboard.press('Escape')
  await page.getByRole('radio', { name: 'Código', exact: true }).check({ force: true })
  await page.locator('textarea').fill('# Guia\n\nAlterado')
  await desk(page, 'timeline')
  await expect(panel.locator('.desk-diff')).toContainText('Primeira frase')
  await panel.getByText('Abrir versão como cópia').click()
  await expect(page.locator('.cm-content').first()).toContainText('Primeira frase')
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          JSON.parse(localStorage.getItem('sloth-note:v3')).notes.find((n) => n.id === 'a').body,
      ),
    )
    .toContain('Alterado')
})

test('a single interruption opens the notes directly', async ({ page }) => {
  await seed(page, 1)
  await expect(page.locator('.cm-editor').first()).toBeVisible()
  await expect(page.locator('.safe-start')).toHaveCount(0)
})

test('repeated interruptions let the user inspect a different note before mounting the editor', async ({
  page,
}) => {
  await seed(page, 2)
  await expect(
    page.getByRole('heading', { name: 'O Sloth Note fechou logo após abrir' }),
  ).toBeVisible()
  await expect(page.locator('.cm-editor')).toHaveCount(0)
  await page.getByRole('combobox').selectOption('b')
  await expect(page.locator('textarea')).toHaveValue(/Trem e hotel/)
  await page.getByText('Abrir em Código').click()
  await expect(page.getByRole('textbox', { name: 'Editor Markdown em texto puro' })).toHaveValue(
    /Trem e hotel/,
  )
})

test('hover actions trash the correct note and offer to undo', async ({ page }) => {
  await seed(page)
  const row = page.locator('.note-list-row').filter({ hasText: 'Arquivo' })
  await row.hover()
  await row.locator('.library-remove').click()
  const undo = page.getByRole('button', { name: 'Desfazer', exact: true })
  await expect(row).toHaveCount(0)
  await expect(page.locator('.note-list-row').filter({ hasText: 'Guia' })).toHaveCount(1)
  await undo.click()
  await expect(row).toHaveCount(1)
  await expect(undo).toHaveCount(0)
  await page.locator('.sidebar-sections button').nth(1).click()
  const group = page.locator('.task-group-header').filter({ hasText: 'Guia' })
  await group.hover()
  await group.locator('.library-remove').click()
  await expect(group).toHaveCount(0)
  // Undoing brings the note back and shows it in the notes list.
  await undo.click()
  await expect(page.locator('.note-list-row').filter({ hasText: 'Guia' })).toHaveCount(1)
})
