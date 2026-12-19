import { test, expect } from '@playwright/test'

test('new note placeholders, slash search and multi-selection', async ({ page }) => {
  await page.goto('/')
  await page.keyboard.press('Control+t')
  if (process.env.CAPTURE_UI) await page.screenshot({ path: '/tmp/sloth-title-desktop.png' })
  const editor = page.locator('.cm-content')
  await expect(editor.locator('.cm-empty-title')).toHaveAttribute(
    'data-placeholder',
    'Dê um título à sua ideia',
  )
  await expect(editor.locator('.cm-empty-body')).toHaveAttribute(
    'data-placeholder',
    'Sobre o que é esta nota? (opcional)',
  )
  // Only the [+] tip explains the / key, already while the cursor is in the title.
  await expect(editor.locator('.cm-empty-hint')).toHaveCount(0)
  const hint = page.locator('.insert-trigger')
  await expect(hint).toHaveText('Digite / para inserir blocos')
  await expect(hint.locator('kbd')).toHaveText('/')
  await expect(page.locator('.insert-button')).toBeVisible()
  const subtitle = await editor.locator('.cm-empty-body').boundingBox()
  expect((await hint.boundingBox()).y).toBeGreaterThan(subtitle.y + subtitle.height / 2)
  await page.keyboard.type('Teste')
  await expect(editor.locator('.cm-empty-body')).toHaveAttribute(
    'data-placeholder',
    'Sobre o que é esta nota? (opcional)',
  )
  await page.keyboard.press('Tab')
  await expect(editor.locator('.cm-empty-body')).toBeVisible()
  if (process.env.CAPTURE_UI) await page.screenshot({ path: '/tmp/sloth-preview-desktop.png' })
  await expect(editor.locator('.cm-empty-body')).toHaveCSS('position', 'relative')
  expect(
    await editor.locator('.cm-empty-body').evaluate((element) => {
      const hint = getComputedStyle(element, '::after')
      return { top: hint.top, left: hint.left }
    }),
  ).toEqual({ top: '0px', left: '0px' })
  await expect(page.locator('.insert-trigger')).toBeVisible()
  await page.keyboard.type('/')
  await expect(page.getByPlaceholder('Buscar blocos')).toBeFocused()
  await expect(page.getByRole('button', { name: 'Título 1', exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Título 2', exact: true })).toBeVisible()
  await expect(editor.locator('.cm-empty-body')).toBeVisible()
  await expect(page.locator('.insert-trigger')).toBeHidden()
  await page.keyboard.type('tabela')
  await expect(page.getByRole('button', { name: /Tabela/ })).toBeVisible()
  await page.keyboard.press('Escape')
  await editor.focus()
  await page.keyboard.type('palavra palavra')
  await expect(page.locator('.note-item[aria-current="page"]')).toContainText('palavra palavra')
  await page.keyboard.press('Control+ArrowLeft')
  await page.keyboard.press('Control+d')
  const find = page.getByRole('dialog', { name: 'Buscar na nota' })
  await expect(find.getByRole('textbox', { name: 'Texto a buscar' })).toHaveValue('palavra')
  await expect(editor).toBeFocused()
  await page.keyboard.press('Control+d')
  await expect(find.getByRole('status')).toHaveText('1 / 2')
  await expect(page.locator('.cm-selectionBackground')).toHaveCount(2)
  await page.keyboard.type('troca')
  await expect(editor).toContainText('troca troca')
})

test('code block wrapping can be toggled in the visual editor', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('radio', { name: 'Código', exact: true }).check({ force: true })
  await page.locator('textarea').fill(`# Nota\n\n\`\`\`js\n${'linha longa '.repeat(150)}\n\`\`\``)
  await page.getByRole('radio', { name: 'Padrão', exact: true }).check({ force: true })
  const toggle = page.getByRole('button', { name: 'Quebrar linhas' })
  await expect(toggle).toBeVisible()
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-pressed', 'false')
  await expect(page.locator('.cm-code-no-wrap')).toHaveCount(3)
  const scrollbar = page.getByRole('region', { name: 'Rolar código horizontalmente' })
  await expect(scrollbar).toBeVisible()
  await scrollbar.evaluate((element) => {
    element.scrollLeft = 200
  })
  await expect
    .poll(() =>
      page
        .locator('.cm-code-no-wrap')
        .nth(1)
        .evaluate((element) => element.scrollLeft),
    )
    .toBeGreaterThan(0)
  await toggle.click()
  await expect(page.locator('.cm-code-no-wrap')).toHaveCount(0)
})

test('global line wrapping is saved and code blocks can override it', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('radio', { name: 'Código', exact: true }).check({ force: true })
  await page.locator('textarea').fill(`# Nota\n\n\`\`\`js\n${'linha longa '.repeat(150)}\n\`\`\``)
  await page.getByRole('radio', { name: 'Padrão', exact: true }).check({ force: true })
  await page.getByRole('button', { name: 'Menu principal', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Configurações', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Editor', exact: true }).click()
  await dialog.getByRole('switch', { name: 'Quebrar linhas' }).uncheck()
  if (process.env.CAPTURE_UI) await page.screenshot({ path: '/tmp/sloth-wrap-desktop.png' })
  await dialog.getByRole('button', { name: 'Fechar', exact: true }).click()
  await expect(page.locator('.cm-code-no-wrap')).toHaveCount(3)
  await page.getByRole('button', { name: 'Quebrar linhas' }).click()
  await expect(page.locator('.cm-code-no-wrap')).toHaveCount(0)
  const row = page.locator('.cm-code-wrap').nth(1)
  expect(await row.evaluate((element) => element.getBoundingClientRect().height)).toBeGreaterThan(
    100,
  )
  await page.keyboard.press('Control+Shift+P')
  await page
    .getByRole('dialog', { name: 'Paleta de comandos' })
    .getByRole('combobox')
    .fill('Alternar quebra nesta nota')
  await page.keyboard.press('Enter')
  await expect(page.locator('.cm-code-no-wrap')).toHaveCount(0)
  await expect(page.locator('.cm-content')).toHaveClass(/cm-lineWrapping/)
  await page.reload()
  await expect(page.locator('.cm-code-no-wrap')).toHaveCount(3)
  await expect(page.locator('.cm-content')).toHaveClass(/cm-lineWrapping/)
  await page.keyboard.press('Control+Shift+p')
  await page
    .getByRole('dialog', { name: 'Paleta de comandos' })
    .getByRole('combobox')
    .fill('Alternar quebra em todas')
  await page.keyboard.press('Enter')
  await expect(page.locator('.cm-code-no-wrap')).toHaveCount(0)
  await page.keyboard.press('Control+Shift+p')
  await page
    .getByRole('dialog', { name: 'Paleta de comandos' })
    .getByRole('combobox')
    .fill('Alternar quebra em todas')
  await page.keyboard.press('Enter')
  await expect(page.locator('.cm-content')).not.toHaveClass(/cm-lineWrapping/)
  await expect(page.locator('.cm-code-no-wrap')).toHaveCount(3)
})

test('code blocks can be collapsed and expanded without changing their contents', async ({
  page,
}) => {
  await page.goto('/')
  const source = '# Nota\n\n```js\nprimeira linha\nsegunda linha\n```'
  await page.getByRole('radio', { name: 'Código', exact: true }).check({ force: true })
  await page.locator('textarea').fill(source)
  await page.getByRole('radio', { name: 'Padrão', exact: true }).check({ force: true })
  await page.getByRole('button', { name: 'Recolher código' }).click()
  await expect(page.locator('.cm-content')).toContainText('primeira linha…')
  await expect(page.locator('.cm-content')).not.toContainText('segunda linha')
  await page.getByRole('button', { name: 'Expandir código' }).click()
  await expect(page.locator('.cm-content')).toContainText('segunda linha')
  await page.getByRole('radio', { name: 'Leitura', exact: true }).check({ force: true })
  await page.getByRole('button', { name: 'Recolher código' }).click()
  await expect(page.locator('.cm-content')).not.toContainText('segunda linha')
  await page.getByRole('button', { name: 'Expandir código' }).click()
  await expect(page.locator('.cm-content')).toContainText('segunda linha')
  await page.getByRole('radio', { name: 'Código', exact: true }).check({ force: true })
  await expect(page.locator('textarea')).toHaveValue(source)
})

test('typing a slash in an empty code line inserts it as code', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('radio', { name: 'Código', exact: true }).check({ force: true })
  await page.locator('textarea').fill('# Nota\n\n```\n\n```')
  await page.getByRole('radio', { name: 'Padrão', exact: true }).check({ force: true })
  await page.locator('.cm-content').focus()
  await page.keyboard.press('Control+End')
  await page.keyboard.press('ArrowUp')
  await page.keyboard.type('/')
  await expect(page.getByPlaceholder('Buscar blocos')).toHaveCount(0)
  await page.getByRole('radio', { name: 'Código', exact: true }).check({ force: true })
  await expect(page.locator('textarea')).toHaveValue('# Nota\n\n```\n/\n```')
})

test('selected text moves by dragging and can be undone', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('radio', { name: 'Código', exact: true }).check({ force: true })
  const source = '# Nota\n\nprimeiro\n\nsegundo'
  await page.locator('textarea').fill(source)
  await page.getByRole('radio', { name: 'Padrão', exact: true }).check({ force: true })
  const first = page.locator('.cm-line', { hasText: 'primeiro' })
  const second = page.locator('.cm-line', { hasText: 'segundo' })
  await page.evaluate(async () => {
    const { EditorView } = await import('/node_modules/.vite/deps/@codemirror_view.js')
    const view = EditorView.findFromDOM(document.querySelector('.cm-editor'))
    const from = view.state.doc.toString().indexOf('primeiro')
    view.dispatch({ selection: { anchor: from, head: from + 'primeiro'.length } })
    view.focus()
  })
  const from = await first.boundingBox()
  const to = await second.boundingBox()
  await page.mouse.move(from.x + 20, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(to.x + 50, to.y + to.height / 2, { steps: 10 })
  await page.mouse.up()
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const { EditorView } = await import('/node_modules/.vite/deps/@codemirror_view.js')
        const doc = EditorView.findFromDOM(document.querySelector('.cm-editor')).state.doc
        return { first: doc.line(3).text, second: doc.line(5).text }
      }),
    )
    .toMatchObject({ first: '', second: expect.stringContaining('primeiro') })
  await page.keyboard.press('Control+z')
  await expect(first).toContainText('primeiro')
  await expect(second).toHaveText('segundo')
})

test('switching to an open note reveals it in the sidebar', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(async () => {
    const { STORAGE_KEY } = await import('/src/storage.js')
    const doc = JSON.parse(localStorage.getItem(STORAGE_KEY))
    const notes = Array.from({ length: 35 }, (_, i) => ({
      id: `scroll-${i}`,
      name: `Nota ${i}.md`,
      body: `# Nota ${i}\n\nTexto`,
      revision: 1,
      modifiedAt: 1000 - i,
    }))
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ ...doc, notes, openIds: ['scroll-0', 'scroll-34'], activeId: 'scroll-0' }),
    )
  })
  await page.reload()
  await page.locator('.tab').filter({ hasText: 'Nota 34' }).click()
  const visible = await page.locator('.note-item[aria-current="page"]').evaluate((element) => {
    const item = element.getBoundingClientRect()
    const box = element.closest('.sidebar-items').getBoundingClientRect()
    return item.top >= box.top && item.bottom <= box.bottom
  })
  expect(visible).toBe(true)

  const search = page.getByRole('textbox', { name: 'Buscar em todas as notas…' })
  await search.fill('Nota 0')
  await expect(page.locator('.note-item[aria-current="page"]')).toHaveCount(0)
  await search.clear()
  await expect
    .poll(() =>
      page.locator('.note-item[aria-current="page"]').evaluate((element) => {
        const item = element.getBoundingClientRect()
        const box = element.closest('.sidebar-items').getBoundingClientRect()
        return item.top >= box.top && item.bottom <= box.bottom
      }),
    )
    .toBe(true)
})

test('renaming the active note reveals its new position in the sidebar', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(async () => {
    const { STORAGE_KEY } = await import('/src/storage.js')
    const doc = JSON.parse(localStorage.getItem(STORAGE_KEY))
    const notes = Array.from({ length: 35 }, (_, i) => ({
      id: `rename-scroll-${i}`,
      name: `Nota ${String(i).padStart(2, '0')}.md`,
      body: `# Nota ${String(i).padStart(2, '0')}\n\nTexto`,
      revision: 1,
      modifiedAt: 1000 - i,
    }))
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        ...doc,
        notes,
        openIds: ['rename-scroll-0'],
        activeId: 'rename-scroll-0',
        preferences: { ...doc.preferences, noteSort: 'alphabetical' },
      }),
    )
  })
  await page.reload()
  await page.getByRole('radio', { name: 'Código', exact: true }).check({ force: true })
  await page.getByRole('textbox', { name: 'Editor Markdown em texto puro' }).fill('# Zzz\n\nTexto')
  const active = page.locator('.note-item[aria-current="page"]')
  await expect(active).toHaveAttribute('aria-label', 'Zzz')
  await expect
    .poll(() =>
      active.evaluate((element) => {
        const item = element.getBoundingClientRect()
        const box = element.closest('.sidebar-items').getBoundingClientRect()
        return item.top >= box.top && item.bottom <= box.bottom
      }),
    )
    .toBe(true)
})

test('skipping the optional description keeps it on line two and offers blocks at the cursor', async ({
  page,
}) => {
  await page.goto('/')
  await page.keyboard.press('Control+t')
  const editor = page.locator('.cm-content')
  await page.keyboard.type('abc')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  const body = editor.locator('.cm-empty-body')
  await expect(body).toHaveCount(1)
  await expect(editor.locator('.cm-line').nth(1)).toHaveClass(/cm-empty-body/)
  await expect(page.locator('.insert-trigger')).toBeVisible()
  await expect(page.locator('.insert-button')).toBeVisible()
  await expect(editor.locator('.cm-empty-hint')).toHaveCount(0)
  await page.keyboard.press('ArrowUp')
  await expect(body).toHaveCount(1)
  await expect(editor.locator('.cm-line').nth(1)).toHaveClass(/cm-empty-body/)
})

for (const width of [390, 1280]) {
  test(`optional description and block insertion at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    await page.goto('/')
    await page.keyboard.press('Control+t')
    await page.keyboard.type('Nova página')
    await page.keyboard.press('Enter')
    await page.keyboard.press('Enter')
    const editor = page.locator('.cm-content')
    await expect(editor.locator('.cm-line').nth(1)).toHaveAttribute(
      'data-placeholder',
      'Sobre o que é esta nota? (opcional)',
    )
    await expect(page.locator('.insert-button')).toBeVisible()
    await expect(page.locator('.insert-trigger')).toContainText('Digite / para inserir blocos')
    await page.screenshot({ path: `/tmp/sloth-subtitle-${width}.png` })
    await page.locator('.insert-button').click()
    await expect(page.getByPlaceholder('Buscar blocos')).toBeFocused()
    await page.keyboard.press('Escape')
    await editor.focus()
    await page.keyboard.type('Conteúdo da página')
    await expect(editor.locator('.cm-empty-body')).toBeVisible()
    await expect(editor.getByRole('button', { name: 'Gerar resumo' })).toHaveCount(0)
    await expect(editor).toContainText('Conteúdo da página')
    await page.getByRole('button', { name: 'Menu principal', exact: true }).click()
    await page.getByRole('menuitem', { name: 'Novidades', exact: true }).click()
    const entry = page.locator('.visual-editor.read-only')
    const release = entry.locator('[data-wiki^="Sloth Note 0.13.1|"]')
    await entry.hover()
    // The version index is long: scroll until the entry is drawn.
    await expect
      .poll(
        async () => {
          if (await release.count()) return true
          await page.mouse.wheel(0, 600)
          return false
        },
        { intervals: [100], timeout: 15000 },
      )
      .toBe(true)
    await release.click()
    const news = 'Novas páginas identificam a segunda linha como descrição opcional'
    await entry.hover()
    await expect
      .poll(
        async () => {
          if ((await entry.textContent()).includes(news)) return true
          await page.mouse.wheel(0, 400)
          return false
        },
        { intervals: [100], timeout: 15000 },
      )
      .toBe(true)
  })
}

test('the [+] button of an empty note inserts below the optional description', async ({ page }) => {
  await page.goto('/')
  await page.keyboard.press('Control+t')
  await page.keyboard.type('Nota vazia')
  await expect(page.locator('.insert-trigger kbd')).toHaveText('/')
  await page.locator('.insert-button').click()
  await page.getByRole('button', { name: 'Título 2', exact: true }).click()
  await page.getByRole('radio', { name: 'Código', exact: true }).check({ force: true })
  await expect(page.locator('textarea')).toHaveValue(/^# Nota vazia\n\n## /)
})

test('Enter on the empty description keeps the [+] tip in place', async ({ page }) => {
  await page.goto('/')
  await page.keyboard.press('Control+t')
  await page.keyboard.type('Teste')
  await page.keyboard.press('Enter')
  const before = await page.locator('.insert-trigger').boundingBox()
  await page.keyboard.press('Enter')
  // Line 3 now holds the cursor; the tip stays where it was.
  await expect
    .poll(() =>
      page.evaluate(() => {
        const node = window.getSelection()?.anchorNode
        const element = node?.nodeType === Node.ELEMENT_NODE ? node : node?.parentElement
        return element?.closest('.cm-line') === document.querySelectorAll('.cm-line')[2]
      }),
    )
    .toBe(true)
  const after = await page.locator('.insert-trigger').boundingBox()
  expect(after.y).toBeCloseTo(before.y, 0)
  expect(after.x).toBeCloseTo(before.x, 0)
})

test('deleting the second line of an empty note keeps description and block hints visible', async ({
  page,
}) => {
  await page.goto('/')
  await page.keyboard.press('Control+t')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Backspace')
  const editor = page.locator('.cm-content')
  await expect(editor.locator('.cm-line')).toHaveCount(1)
  await expect(editor.locator('.cm-empty-body-after')).toHaveText(
    'Sobre o que é esta nota? (opcional)',
  )
  await expect(page.locator('.insert-trigger')).toContainText('Digite / para inserir blocos')
  await expect(page.locator('.insert-button')).toBeVisible()
})
