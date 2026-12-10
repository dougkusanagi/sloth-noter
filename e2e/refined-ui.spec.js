import { expect, test } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { newDocument, STORAGE_KEY } from '../src/storage.js'

const TODO = `# À Fazer

## Estoque

- [x] Corrigir sacos
- [ ] Remover produtos
    - [ ] Subtarefa

## Financeiro

- [ ] Garantir exatidão`

test.beforeEach(async ({ page }) => {
  const document = newDocument()
  document.preferences.moveCompletedTasks = false
  document.notes[0].body = TODO
  document.notes[0].name = 'À Fazer.md'
  for (const name of ['Ideias', 'Contas', 'Agenda'])
    document.notes.push({
      id: name,
      name: `${name}.md`,
      body: `# ${name}\n\nTexto de ${name}`,
      revision: 0,
    })
  await page.addInitScript(
    ({ key, document }) => localStorage.setItem(key, JSON.stringify(document)),
    { key: STORAGE_KEY, document },
  )
  await page.goto('/')
  await expect(page.locator('.cm-content')).toBeVisible()
})

test('library clicks reuse one preview tab until the note is kept', async ({ page }) => {
  const sidebar = page.getByRole('complementary', { name: 'Biblioteca' })
  const tabs = page.locator('.tab-wrap')
  await expect(tabs).toHaveCount(1)
  await sidebar.getByRole('button', { name: 'Ideias', exact: true }).click()
  await expect(tabs).toHaveCount(2)
  await expect(page.locator('.tab-wrap.preview')).toContainText('Ideias')
  await sidebar.getByRole('button', { name: 'Contas', exact: true }).click()
  await expect(tabs).toHaveCount(2)
  await expect(page.locator('.tab-wrap.preview')).toContainText('Contas')
  // Editing keeps the preview open.
  await page.locator('.cm-content').press('Control+End')
  await page.keyboard.type(' editado')
  await expect(page.locator('.tab-wrap.preview')).toHaveCount(0)
  await sidebar.getByRole('button', { name: 'Agenda', exact: true }).click()
  await expect(tabs).toHaveCount(3)
  // Double-clicking keeps it too.
  await sidebar.getByRole('button', { name: 'Agenda', exact: true }).dblclick()
  await expect(page.locator('.tab-wrap.preview')).toHaveCount(0)
  await sidebar.getByRole('button', { name: 'Ideias', exact: true }).click()
  await expect(tabs).toHaveCount(4)
})

test('sections show task progress in the editor and in Leitura', async ({ page }) => {
  const badges = page.locator('.cm-content .section-progress')
  await expect(badges).toHaveCount(2)
  await expect(badges.first()).toHaveAttribute('aria-label', '1 de 3 tarefas concluídas')
  await expect(page.locator('.cm-md-h2').first()).toHaveText('Estoque')
  await page.locator('.cm-task-checkbox').nth(1).check()
  await expect(badges.first()).toHaveAttribute('aria-label', '2 de 3 tarefas concluídas')
  await page.getByRole('radio', { name: 'Leitura', exact: true }).check({ force: true })
  await expect(
    page.locator('.visual-editor.read-only .cm-md-h2 .section-progress').last(),
  ).toHaveAttribute('aria-label', '0 de 1 tarefas concluídas')
})

test('the tasks view lists open tasks across notes, toggles and jumps to them', async ({
  page,
}) => {
  const sidebar = page.getByRole('complementary', { name: 'Biblioteca' })
  await sidebar.getByRole('button', { name: /^Tarefas/ }).click()
  const tasks = sidebar.getByRole('region', { name: 'Tarefas', exact: true })
  await expect(tasks.locator('.task-row')).toHaveCount(3)
  await tasks.getByRole('checkbox', { name: 'Garantir exatidão', exact: true }).click()
  await expect(tasks.locator('.task-row')).toHaveCount(2)
  await expect(page.locator('.cm-task-checkbox').last()).toBeChecked()
  await sidebar.getByRole('button', { name: 'Filtrar tarefas' }).click()
  await page.getByRole('menuitemcheckbox', { name: 'Mostrar concluídas' }).click()
  await page.keyboard.press('Escape')
  await expect(tasks.locator('.task-row')).toHaveCount(4)
  await expect(
    sidebar.getByRole('button', { name: 'Remover filtro: Mostrar concluídas' }),
  ).toBeVisible()
  // Each note and each heading shows the same progress pill the note does.
  await expect(tasks.locator('.task-group-header .section-progress')).toHaveAttribute(
    'aria-label',
    '2 de 4 tarefas concluídas',
  )
  await expect(tasks.locator('.task-section-title')).toHaveText(['Estoque', 'Financeiro'])
  await sidebar.getByRole('textbox').fill('sub')
  await expect(tasks.locator('.task-row')).toHaveCount(1)
  const accordion = tasks.locator('.task-group-title').first()
  await accordion.click()
  await expect(accordion).toHaveAttribute('aria-expanded', 'false')
  await expect(tasks.locator('.task-row').first()).toBeHidden()
  await accordion.click()
  await expect(accordion).toHaveAttribute('aria-expanded', 'true')
  await expect(tasks.locator('.task-row').first()).toBeVisible()
  await expect(tasks.getByRole('button', { name: /^Abrir nota:/ })).toBeVisible()
  await tasks.getByRole('button', { name: 'Abrir tarefa na nota: Subtarefa', exact: true }).click()
  await expect(page.locator('.cm-content')).toBeFocused()
  expect(
    await page.evaluate(() => {
      const selection = getSelection()
      return selection.anchorNode.parentElement.closest('.cm-line').textContent
    }),
  ).toContain('Subtarefa')
  expect(
    (
      await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze()
    ).violations,
  ).toEqual([])
})

test('task filters live in one menu beside the search and show as removable chips', async ({
  page,
}) => {
  const sidebar = page.getByRole('complementary', { name: 'Biblioteca' })
  await sidebar.getByRole('button', { name: /^Tarefas/ }).click()
  const tasks = sidebar.getByRole('region', { name: 'Tarefas', exact: true })
  await expect(sidebar.locator('select')).toHaveCount(0)
  await expect(tasks.locator('.task-row')).toHaveCount(3)
  const trigger = sidebar.getByRole('button', { name: 'Filtrar tarefas' })
  await trigger.click()
  await page.getByRole('menuitemradio', { name: 'Fazendo' }).click()
  await expect(tasks).toContainText('Nenhuma tarefa pendente')
  await page.keyboard.press('Escape')
  await expect(trigger).toBeFocused()
  const chip = sidebar.getByRole('button', { name: 'Remover filtro: Fazendo' })
  await chip.click()
  await expect(chip).toHaveCount(0)
  await expect(tasks.locator('.task-row')).toHaveCount(3)
})

test('open notes follow the tab order at the top of the library', async ({ page }) => {
  // Notes edited most recently would come first; the tabs say Agenda, then Ideias.
  // Runs after the fixture's init script on the reload.
  await page.addInitScript((key) => {
    const document = JSON.parse(localStorage.getItem(key))
    document.openIds = [document.notes[0].id, 'Agenda', 'Ideias']
    for (const [index, note] of document.notes.entries()) note.modifiedAt = 1000 + index
    localStorage.setItem(key, JSON.stringify(document))
  }, STORAGE_KEY)
  await page.reload()
  const sidebar = page.getByRole('complementary', { name: 'Biblioteca' })
  await expect(page.locator('.tab-wrap')).toHaveCount(3)
  const names = async () =>
    (await sidebar.locator('.note-item .note-title').allTextContents()).slice(0, 4)
  await expect.poll(names).toEqual(['À Fazer', 'Agenda', 'Ideias', 'Contas'])
  await page.locator('.tab-wrap', { hasText: 'Ideias' }).click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Mover aba para a esquerda' }).click()
  await expect.poll(names).toEqual(['À Fazer', 'Ideias', 'Agenda', 'Contas'])
})

test('the trash lives in the library footer and can be emptied at once', async ({ page }) => {
  const sidebar = page.getByRole('complementary', { name: 'Biblioteca' })
  for (const name of ['Ideias', 'Contas']) {
    await sidebar.getByRole('button', { name, exact: true }).click({ button: 'right' })
    await page.getByRole('menuitem', { name: 'Mover para a lixeira' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Mover', exact: true }).click()
  }
  await sidebar.getByRole('button', { name: /^Lixeira/ }).click()
  const trash = sidebar.getByRole('region', { name: 'Lixeira', exact: true })
  await expect(trash.getByRole('article')).toHaveCount(2)
  await expect(trash.getByRole('article').first()).toContainText('Excluída')
  await trash.getByRole('article', { name: 'Ideias' }).hover()
  await trash
    .getByRole('article', { name: 'Ideias' })
    .getByRole('button', { name: 'Restaurar' })
    .click()
  await expect(sidebar.getByRole('button', { name: 'Ideias', exact: true })).toBeVisible()
  await sidebar.getByRole('button', { name: /^Lixeira/ }).click()
  await sidebar.getByRole('button', { name: 'Esvaziar', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Esvaziar', exact: true }).click()
  await expect(trash).toContainText('A lixeira está vazia.')
  await sidebar.getByRole('button', { name: 'Voltar para a biblioteca' }).click()
  await expect(sidebar.getByRole('button', { name: /^Notas/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
})

test('the main menu holds actions only and the status bar switches modes', async ({ page }) => {
  await page.getByRole('button', { name: 'Menu principal', exact: true }).click()
  const menu = page.locator('.main-menu')
  await expect(menu.getByRole('menuitemradio')).toHaveCount(0)
  await expect(menu.getByRole('menuitem', { name: /^Padrão/ })).toHaveCount(0)
  await page.keyboard.press('Escape')
  const status = page.locator('.document-info')
  await status.getByRole('radio', { name: 'Código', exact: true }).check({ force: true })
  await expect(page.locator('textarea')).toBeVisible()
  await expect(status).not.toContainText('links inversos')
})

for (const mode of ['Padrão', 'Leitura']) {
  test(`${mode} shows useful task totals and restores a collapsed parent's summary`, async ({
    page,
  }) => {
    await page.getByRole('radio', { name: 'Código', exact: true }).check({ force: true })
    await page
      .getByRole('textbox', { name: 'Editor Markdown em texto puro' })
      .fill(
        '# Tarefas\n\n## Projeto\n\n### Etapa\n\n#### Grupo\n\n##### Detalhes\n\n###### Ações\n\n- [ ] A\n- [x] B\n\n## Outro\n\n- [ ] C',
      )
    await page.getByRole('radio', { name: mode, exact: true }).check({ force: true })
    const surface = page.locator('.cm-content')
    const badges = surface.locator('.section-progress:visible')
    const parent = surface.locator('.cm-md-h2').filter({ hasText: 'Projeto' })
    const leaf = surface.locator('.cm-md-h6')
    await expect(badges).toHaveCount(2)
    await expect(parent.locator('.section-progress')).toHaveCount(0)
    await expect(leaf.locator('.section-progress')).toHaveAttribute(
      'aria-label',
      '1 de 2 tarefas concluídas',
    )
    await parent.hover()
    await parent.getByRole('button', { name: 'Recolher seção' }).click()
    await expect(parent.locator('.section-progress')).toHaveAttribute(
      'aria-label',
      '1 de 2 tarefas concluídas',
    )
    await expect(badges).toHaveCount(2)
    await parent.getByRole('button', { name: 'Expandir seção', exact: true }).click()
    await expect(parent.locator('.section-progress')).toHaveCount(0)
    await expect(badges).toHaveCount(2)
    await surface.getByRole('checkbox').first().check()
    await expect(leaf.locator('.section-progress')).toHaveAttribute(
      'aria-label',
      '2 de 2 tarefas concluídas',
    )
    await expect(parent.locator('.section-progress')).toHaveCount(0)
  })
}
