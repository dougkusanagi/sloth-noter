import { expect, test } from '@playwright/test'
import { newDocument, STORAGE_KEY } from '../../src/storage.js'

// A4.1: the formatting bar follows the cursor context above the keyboard.
const notes = [
  {
    id: 'doc',
    name: 'Doc.md',
    body: '# Doc\n\nTexto comum\n\n- Item\n  - Aninhado\n\nRascunho',
    revision: 0,
  },
]

test.beforeEach(async ({ page }) => {
  await page.addInitScript(
    ({ key, notes, document }) => {
      if (!localStorage.getItem(key))
        localStorage.setItem(
          key,
          JSON.stringify({ ...document, notes, openIds: ['doc'], activeId: 'doc' }),
        )
    },
    { key: STORAGE_KEY, notes, document: newDocument() },
  )
  await page.goto('/?platform=mobile')
  await expect(page.getByRole('button', { name: 'Buscar nas notas', exact: true })).toBeVisible()
})

async function editNote(page, id = 'doc') {
  await page.locator(`[data-note-id="${id}"]`).tap()
  await page.getByRole('button', { name: 'Editar', exact: true }).tap()
  await page.locator('.cm-content').focus()
}

function openKeyboard(page) {
  return page.evaluate(() => window.__insets({ top: 32, bottom: 24, ime: 300, keyboard: 'open' }))
}

const bar = (page) => page.getByRole('toolbar', { name: 'Formatação do texto' })

// Android CodeMirror resolves Enter asynchronously; wait for the new line before typing.
async function pressEnter(page) {
  const lines = page.locator('.cm-line')
  const before = await lines.count()
  await page.keyboard.press('Enter')
  // In a paragraph, Enter also adds the empty line that separates paragraphs.
  await expect.poll(() => lines.count()).toBeGreaterThan(before)
}

// The bar actions are async (clipboard) and the visual editor hides Markdown markers,
// so content assertions read the saved Markdown body instead of the rendered text.
const savedBody = (page) =>
  page.evaluate((key) => JSON.parse(localStorage.getItem(key)).notes[0].body, STORAGE_KEY)

test('the bar appears over the keyboard and follows the cursor context', async ({ page }) => {
  await editNote(page)
  await page.keyboard.press('ControlOrMeta+End')
  await expect(bar(page)).toBeHidden() // no IME open, no bar

  await openKeyboard(page)
  await expect(bar(page)).toBeVisible()
  // cursor at the end of a common text line: the fixed actions are always there
  await expect(bar(page).getByRole('button', { name: 'Desfazer' })).toBeVisible()
  await expect(bar(page).getByRole('button', { name: 'Esconder teclado' })).toBeVisible()

  await page.locator('.cm-line', { hasText: 'Texto comum' }).click()
  await expect(bar(page).getByRole('button', { name: 'Estilos' })).toBeVisible()
  await expect(bar(page).getByRole('button', { name: 'Lista', exact: true })).toBeVisible()
  await expect(bar(page).getByRole('button', { name: 'Tarefa', exact: true })).toBeVisible()
  await expect(bar(page).getByRole('button', { name: 'Link', exact: true })).toBeVisible()
})

test('Lista converts the current line and the list group manages the task', async ({ page }) => {
  await editNote(page)
  await openKeyboard(page)
  await page.locator('.cm-line', { hasText: 'Texto comum' }).click()
  await bar(page).getByRole('button', { name: 'Lista', exact: true }).tap()
  await expect(page.locator('.cm-content')).toContainText('- Texto comum')

  // now on a list item: the task toggle, and the cursor stays in the list group
  await expect(bar(page).getByRole('button', { name: 'Desrecuar' })).toBeVisible()
  await bar(page).getByRole('button', { name: 'Alternar tarefa' }).tap()
  await expect.poll(() => savedBody(page)).toContain('\n- [ ] Texto comum\n')
  await bar(page).getByRole('button', { name: 'Alternar tarefa' }).tap()
  await expect.poll(() => savedBody(page)).toContain('\n- [x] Texto comum\n')
})

test('Desrecuar removes one nesting level from a nested item', async ({ page }) => {
  await editNote(page)
  await openKeyboard(page)
  await page.locator('.cm-line', { hasText: 'Aninhado' }).click()
  await expect.poll(() => savedBody(page)).toContain('  - Aninhado')
  await bar(page).getByRole('button', { name: 'Desrecuar' }).tap()
  await expect.poll(() => savedBody(page)).toContain('\n- Aninhado')
})

test('a selection shows the clipboard group and Estilos wraps the text', async ({ page }) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await editNote(page)
  await openKeyboard(page)
  await page.keyboard.press('ControlOrMeta+End')
  await pressEnter(page)
  await page.keyboard.type('alvo')
  for (let i = 0; i < 4; i++) await page.keyboard.press('Shift+ArrowLeft') // select the word

  await expect(bar(page).getByRole('button', { name: 'Copiar' })).toBeVisible()
  await expect(bar(page).getByRole('button', { name: 'Recortar' })).toBeVisible()
  await expect(bar(page).getByRole('button', { name: 'Colar' })).toBeVisible()

  await bar(page).getByRole('button', { name: 'Estilos' }).tap()
  await bar(page).getByRole('button', { name: 'Negrito' }).tap()
  await expect(page.locator('.cm-content')).toContainText('**alvo**')

  // Aa goes back to the clipboard group; the selection is the text between the markers
  await bar(page).getByRole('button', { name: 'Estilos' }).tap()
  await bar(page).getByRole('button', { name: 'Recortar' }).tap()
  // the cut writes the clipboard first; wait for the deletion before moving on
  await expect.poll(() => savedBody(page)).toContain('****')

  // paste replaces a new selection, like on the desktop toolbar
  await page.keyboard.press('ControlOrMeta+End')
  await pressEnter(page)
  await page.keyboard.type('fim')
  for (let i = 0; i < 3; i++) await page.keyboard.press('Shift+ArrowLeft')
  await expect(bar(page).getByRole('button', { name: 'Colar' })).toBeVisible()
  await bar(page).getByRole('button', { name: 'Colar' }).tap()
  await expect.poll(() => savedBody(page)).toContain('\nalvo')
})

test('Estilos with an empty cursor inserts an empty pair', async ({ page }) => {
  await editNote(page)
  await openKeyboard(page)
  await page.locator('.cm-line', { hasText: 'Texto comum' }).click()
  await bar(page).getByRole('button', { name: 'Estilos' }).tap()
  await bar(page).getByRole('button', { name: 'Código em linha' }).tap()
  await expect(page.locator('.cm-content')).toContainText('``')
})

test('the heading group converts and clears the line', async ({ page }) => {
  await editNote(page)
  await openKeyboard(page)
  await page.keyboard.press('ControlOrMeta+End')
  await pressEnter(page)
  await page.keyboard.type('Seção nova')
  await page.keyboard.press('Home')
  await expect(bar(page).getByRole('button', { name: 'Título 2', exact: true })).toBeHidden()

  await page.keyboard.type('## ')
  await expect(bar(page).getByRole('button', { name: 'Título 3', exact: true })).toBeVisible()
  await bar(page).getByRole('button', { name: 'Título 3', exact: true }).tap()
  await expect.poll(() => savedBody(page)).toContain('### Seção nova')
  await bar(page).getByRole('button', { name: 'Parágrafo' }).tap()
  await expect.poll(() => savedBody(page)).toContain('Rascunho\n\nSeção nova')
})

test('Desfazer reverts the last bar action and hiding the keyboard removes the bar', async ({
  page,
}) => {
  await page.addInitScript(() => {
    window.SlothShare = {
      finishActivity: () => {},
      requestInsets: () => {},
      hideKeyboard: () => window.__insets({ top: 32, bottom: 24, ime: 0, keyboard: 'closed' }),
    }
  })
  await page.reload()
  await editNote(page)
  await openKeyboard(page)
  await page.locator('.cm-line', { hasText: 'Texto comum' }).click()
  await bar(page).getByRole('button', { name: 'Lista', exact: true }).tap()
  await expect(page.locator('.cm-content')).toContainText('- Texto comum')
  await bar(page).getByRole('button', { name: 'Desfazer' }).tap()
  await expect(page.locator('.cm-content')).not.toContainText('- Texto comum')

  await bar(page).getByRole('button', { name: 'Esconder teclado' }).tap()
  await expect(bar(page)).toBeHidden()
})

test('Inserir preserves the cursor, inserts a task and offers redo', async ({ page }) => {
  await editNote(page)
  await page.keyboard.press('ControlOrMeta+End')
  await openKeyboard(page)
  await bar(page).getByRole('button', { name: 'Inserir', exact: true }).tap()
  const sheet = page.getByRole('dialog')
  await expect(sheet.getByRole('button', { name: 'Refazer', exact: true })).toBeVisible()
  await sheet.getByRole('button', { name: 'Tarefa', exact: true }).tap()
  await expect.poll(() => savedBody(page)).toContain('- [ ] ')
  await expect(sheet).toBeHidden()
})

test('Inserir links an existing note and Escape closes without changing text', async ({ page }) => {
  await editNote(page)
  await page.keyboard.press('ControlOrMeta+End')
  await openKeyboard(page)
  await bar(page).getByRole('button', { name: 'Inserir', exact: true }).tap()
  await page.getByRole('dialog').getByRole('button', { name: 'Link para nota', exact: true }).tap()
  await page.getByRole('dialog').getByRole('button', { name: 'Doc', exact: true }).tap()
  await expect.poll(() => savedBody(page)).toContain('[[Doc]]')
  const before = await savedBody(page)
  await bar(page).getByRole('button', { name: 'Inserir', exact: true }).tap()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toBeHidden()
  expect(await savedBody(page)).toBe(before)
})

test('table group adds a column and exposes alignment actions', async ({ page }) => {
  await editNote(page)
  await page.keyboard.press('ControlOrMeta+End')
  await openKeyboard(page)
  await bar(page).getByRole('button', { name: 'Inserir', exact: true }).tap()
  await page.getByRole('dialog').getByRole('button', { name: 'Tabela', exact: true }).tap()
  await page.getByRole('dialog').getByRole('button', { name: '2 × 2', exact: true }).tap()
  await expect(
    bar(page).getByRole('button', { name: 'Adicionar coluna', exact: true }),
  ).toBeVisible()
  await bar(page).getByRole('button', { name: 'Adicionar coluna', exact: true }).tap()
  await expect.poll(() => savedBody(page)).toMatch(/\| --- \| --- \| --- \|/)
  await bar(page).getByRole('button', { name: 'Mais ações da tabela' }).tap()
  await bar(page).getByRole('button', { name: 'Centralizar', exact: true }).tap()
  await expect.poll(() => savedBody(page)).toContain(':---:')
})

test('the insert sheet saves a callout as Markdown', async ({ page }) => {
  await editNote(page)
  await page.keyboard.press('ControlOrMeta+End')
  await openKeyboard(page)
  await bar(page).getByRole('button', { name: 'Inserir', exact: true }).tap()
  await page.getByRole('button', { name: 'Alerta — Aviso', exact: true }).tap()
  await page.keyboard.type('Confira os anexos.')
  await expect.poll(() => savedBody(page)).toContain('> [!WARNING]\n> Confira os anexos.')
})

test('code group indents and selects the fence language', async ({ page }) => {
  await editNote(page)
  await page.keyboard.press('ControlOrMeta+End')
  await openKeyboard(page)
  await bar(page).getByRole('button', { name: 'Inserir', exact: true }).tap()
  await page.getByRole('dialog').getByRole('button', { name: 'Bloco de código', exact: true }).tap()
  await bar(page).getByRole('button', { name: 'Recuar código' }).tap()
  await expect.poll(() => savedBody(page)).toContain('```\n  \n```')
  await bar(page).getByRole('button', { name: 'Editar linguagem do código' }).tap()
  await page.keyboard.type('javascript')
  await expect.poll(() => savedBody(page)).toContain('```javascript')
})

test('code copy and wrapping preserve Markdown and selection', async ({ page }) => {
  await editNote(page)
  await page.keyboard.press('ControlOrMeta+End')
  await openKeyboard(page)
  await bar(page).getByRole('button', { name: 'Inserir', exact: true }).tap()
  await page.getByRole('dialog').getByRole('button', { name: 'Bloco de código', exact: true }).tap()
  await page.keyboard.type('const viagem = true')
  await expect.poll(() => savedBody(page)).toContain('const viagem = true')
  const before = await savedBody(page)
  await page.evaluate(() => {
    navigator.clipboard.writeText = async (text) => {
      window.__copiedCode = text
    }
  })
  await bar(page).getByRole('button', { name: 'Copiar bloco', exact: true }).tap()
  await expect.poll(() => page.evaluate(() => window.__copiedCode)).toBe('const viagem = true')
  await bar(page).getByRole('button', { name: 'Quebrar linhas', exact: true }).tap()
  await expect(page.locator('.cm-code-no-wrap').first()).toBeVisible()
  expect(await savedBody(page)).toBe(before)
})

test('Inserir image uses the existing import flow at the saved cursor', async ({ page }) => {
  await editNote(page)
  await page.keyboard.press('ControlOrMeta+End')
  await openKeyboard(page)
  await bar(page).getByRole('button', { name: 'Inserir', exact: true }).tap()
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('dialog').getByRole('button', { name: 'Imagem', exact: true }).tap()
  await (
    await chooser
  ).setFiles({
    name: 'viagem.png',
    mimeType: 'image/png',
    buffer: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aE2sAAAAASUVORK5CYII=',
      'base64',
    ),
  })
  await expect.poll(() => savedBody(page)).toContain('![viagem.png](')
  await expect(page.getByRole('img', { name: 'viagem.png' })).toBeVisible()
})
