import { readFileSync } from 'node:fs'
import { test, expect } from '@playwright/test'
import { readSharedNote, saveSharedNote } from '../src/sync/shared-notes.js'
import { newDocument, STORAGE_KEY } from '../src/storage.js'
import { openWithSpace } from './shared-notes.fixture.js'

const notes = [
  {
    id: 's1',
    name: 'Reforma da cozinha.md',
    body: '# Reforma da cozinha\n\n![Capa](assets/capa.png "sloth:cover")\n\nOrçamento aprovado.\n\n## Próximos passos\n\n- [ ] Confirmar a medida',
  },
  { id: 's2', name: 'Contatos.md', body: '# Contatos\n\nEletricista e pintor.' },
]
const images = { 'assets/capa.png': new Uint8Array(readFileSync('logo-preview-white.png')) }

async function open(page) {
  const personal = {
    ...newDocument(),
    notes: [
      {
        id: 'n1',
        name: 'Viagem.md',
        body: '# Viagem\n\nReservar o hotel.\n\n- [ ] Malas',
        revision: 1,
      },
    ],
    openIds: ['n1'],
    activeId: 'n1',
    preferences: { ...newDocument().preferences, sidebarVisible: true, tabsVisible: true },
  }
  const space = await openWithSpace(page, { notes, images })
  await page.addInitScript(
    ([key, saved]) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, saved)
    },
    [STORAGE_KEY, JSON.stringify(personal)],
  )
  await page.goto('/')
  const sidebar = page.locator('.shared-sidebar')
  await sidebar.locator('summary').click()
  const row = (name) => sidebar.getByRole('button', { name, exact: true })
  return {
    ...space,
    sidebar,
    row,
    editor: page.locator('.editor-pane-primary .cm-content').first(),
  }
}

test('a shared note uses the screen of a personal note and typing moves nothing', async ({
  page,
}) => {
  const { context, sidebar, row, editor } = await open(page)
  await expect(editor).toContainText('Reservar o hotel')
  const place = async () => {
    const title = await editor.locator('.cm-line').first().boundingBox()
    return [title.x, title.width]
  }
  const personal = await place()
  // Preview and cover in the list, as in the personal notes.
  const item = row('Reforma da cozinha')
  await expect(item.locator('.note-preview')).toHaveText('Orçamento aprovado.')
  await expect(item.locator('.note-item-cover-img')).toHaveAttribute('src', /^data:image\/png/)
  await item.click()
  await expect(editor).toContainText('Orçamento aprovado')
  await expect(page.locator('.note-cover-banner img, .note-cover img').first()).toBeVisible()
  await row('Contatos').click()
  await expect(editor).toContainText('Eletricista')
  expect(await place()).toEqual(personal)
  await expect(page.getByRole('button', { name: 'Ações da nota' })).toBeVisible()
  await expect(page.locator('.document-statistics')).toBeVisible()

  // Every frame, from the first key until the save is confirmed.
  await editor.getByText('Eletricista').click()
  await page.evaluate(() => {
    const line = document.querySelector('.editor-pane-primary .cm-content .cm-line')
    const tops = (window.titleTops = new Set())
    const watch = () => {
      tops.add(Math.round(line.getBoundingClientRect().top))
      requestAnimationFrame(watch)
    }
    watch()
  })
  await page.keyboard.press('End')
  await page.keyboard.type(' Marceneiro.')
  await expect(page.locator('.shared-save-state')).toHaveText('Salvo no espaço')
  expect(await page.evaluate(() => window.titleTops.size)).toBe(1)
  await expect(row('Contatos').locator('.note-preview')).toContainText('Marceneiro')
  expect((await readSharedNote({ ...context, id: 's2' })).body).toContain('Marceneiro.')

  // Find and board work on the shared note, not on the personal one behind it.
  await row('Reforma da cozinha').click()
  await page.keyboard.press('Control+f')
  await page.locator('.find-dialog input').first().fill('Orçamento')
  await expect(page.locator('.find-count')).toContainText('1')
  await page.keyboard.press('Escape')
  await page.getByRole('radio', { name: 'Quadro', exact: true }).check({ force: true })
  await expect(page.locator('.board-wrap')).toContainText('Confirmar a medida')
  await page.getByRole('radio', { name: 'Padrão', exact: true }).check({ force: true })
  // The task of a personal note is marked in that note while the shared one is open.
  await page.getByRole('button', { name: 'Tarefas', exact: true }).click()
  await page.locator('.library-panel').getByRole('checkbox').first().click()
  await expect
    .poll(() =>
      page.evaluate((key) => JSON.parse(localStorage.getItem(key)).notes[0].body, STORAGE_KEY),
    )
    .toContain('- [x] Malas')
  expect((await readSharedNote({ ...context, id: 's1' })).body).toBe(notes[0].body)
  await expect(sidebar).toHaveCount(0)
})

test('shared notes have the note menu: copy path, rename, delete and undo', async ({ page }) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  const { context, row, editor } = await open(page)
  const choose = async (target, name) => {
    await target.click({ button: 'right' })
    await page.getByRole('menuitem', { name, exact: true }).click()
  }
  await choose(row('Contatos'), 'Copiar caminho')
  await expect(page.getByText('Caminho da nota copiado.')).toBeVisible()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('Projeto Casa/Contatos.md')

  // Renaming a closed note changes its title in the space.
  await choose(row('Contatos'), 'Renomear')
  await page.getByRole('dialog').getByRole('textbox').fill('Telefones')
  await page.keyboard.press('Enter')
  await expect(row('Telefones')).toBeVisible()
  expect(await readSharedNote({ ...context, id: 's2' })).toMatchObject({
    name: 'Telefones.md',
    body: '# Telefones\n\nEletricista e pintor.',
  })
  // An open one follows in the text, the tab and the list.
  await row('Telefones').click()
  const tab = page.locator('.tab').filter({ hasText: 'Telefones' })
  await choose(tab, 'Renomear')
  await page.getByRole('dialog').getByRole('textbox').fill('Agenda')
  await page.keyboard.press('Enter')
  await expect(editor).toContainText('Agenda')
  await expect(page.locator('.tab.active')).toHaveText('Agenda')
  await expect(row('Agenda')).toBeVisible()

  await choose(row('Agenda'), 'Excluir do espaço')
  await page.getByRole('dialog').getByRole('button', { name: 'Excluir do espaço' }).click()
  await expect(row('Agenda')).toHaveCount(0)
  await expect(editor).toContainText('Reservar o hotel')
  await expect(readSharedNote({ ...context, id: 's2' })).rejects.toMatchObject({
    code: 'not_found',
  })
  await page.getByRole('button', { name: 'Desfazer' }).click()
  await expect(row('Agenda')).toBeVisible()

  await choose(row('Agenda'), 'Nova nota')
  await expect(page.locator('.shared-status')).toContainText('Projeto Casa')
  await expect(page.locator('.shared-sidebar .count')).toHaveText('3')
})

test('the note actions and the task filters share one row without touching', async ({ page }) => {
  const { row } = await open(page)
  await row('Reforma da cozinha').click()
  const filters = page.locator('.note-header .editor-task-filters')
  await expect(filters).toBeVisible()
  const header = page.locator('.note-header')
  for (const width of [1440, 1024, 860, 760]) {
    await page.setViewportSize({ width, height: 760 })
    const boxes = await header.locator('button, .board-filter-search').evaluateAll((items) =>
      items.map((item) => {
        const { left, right, top, bottom } = item.getBoundingClientRect()
        return { left, right, middle: (top + bottom) / 2 }
      }),
    )
    expect(boxes.length).toBeGreaterThan(4)
    for (const [index, box] of boxes.entries()) {
      expect(Math.abs(box.middle - boxes[0].middle)).toBeLessThan(2)
      if (index) expect(box.left).toBeGreaterThanOrEqual(boxes[index - 1].right)
    }
  }
  // The filters still act on the text from the header.
  await filters.getByRole('searchbox').fill('inexistente')
  await expect(page.locator('.cm-task-filtered-out')).toHaveCount(1)
})

test('a stopped save floats over the note and keeps the text', async ({ page }) => {
  const { context, row, editor } = await open(page)
  // The text shows before the answer; the change below must come after it.
  const answer = page.waitForResponse(/\/notes\/s2$/)
  await row('Contatos').click()
  await answer
  await editor.getByText('Eletricista').click()
  const { revision, body } = await readSharedNote({ ...context, id: 's2' })
  await saveSharedNote({ ...context, id: 's2', revision, body: body + ' Outra pessoa.' })
  const top = (await editor.boundingBox()).y
  await page.keyboard.type('X')
  const alert = page.locator('.shared-alert')
  await expect(alert).toContainText('mudou em outro aparelho')
  expect((await editor.boundingBox()).y).toBe(top)
  // The notice stays inside the note area, clear of the sidebar, also in a narrow window.
  await page.setViewportSize({ width: 720, height: 700 })
  const pane = await page.locator('.editor-shell').boundingBox()
  const notice = await alert.boundingBox()
  expect(notice.x).toBeGreaterThanOrEqual(pane.x)
  expect(notice.x + notice.width).toBeLessThanOrEqual(pane.x + pane.width)
  expect(notice.y + notice.height).toBeLessThanOrEqual(700)
  await expect(editor).toContainText('X')
  await alert.getByRole('button', { name: 'Abrir versão atual' }).click()
  await page.getByRole('dialog').getByRole('button').first().click()
  await expect(editor).toContainText('Outra pessoa.')
  await expect(editor).not.toContainText('X')
})

test('the notes of a space hang from it like the ones of a folder', async ({ page }) => {
  const { sidebar, row } = await open(page)
  await expect(row('Contatos')).toBeVisible()
  const rows = sidebar.locator('.note-list-row')
  await expect(rows).toHaveCount(2)
  const line = (item, side) =>
    item.evaluate((element, name) => {
      const { content, borderLeftWidth, borderTopWidth, borderBottomWidth, display } =
        getComputedStyle(element, name)
      const drawn = content !== 'none' && display !== 'none'
      return drawn && [borderLeftWidth, borderTopWidth, borderBottomWidth].join(' ')
    }, side)
  // The trunk and a branch on the first note; a corner on the last one.
  expect(await line(rows.first(), '::before')).toBe('1px 0px 0px')
  expect(await line(rows.first(), '::after')).toBe('0px 1px 0px')
  expect(await line(rows.last(), '::before')).toBe('1px 0px 1px')
  expect(await line(rows.last(), '::after')).toBe(false)
})
