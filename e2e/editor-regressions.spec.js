import { expect, test } from './app-ready.js'
import { newDocument, STORAGE_KEY } from '../src/storage.js'

const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a1Z0AAAAASUVORK5CYII=',
  'base64',
)
async function source(page, body) {
  // A DOM click: at 390px the footer geometry shifts while the sidebar drawer slides away.
  await page.getByRole('radio', { name: 'Código', exact: true }).evaluate((radio) => radio.click())
  // `fill` types line by line inside Chromium: a note of 2,800 lines took 17 s (a real paste, 0.3 s).
  await page.locator('textarea').evaluate((textarea, body) => {
    textarea.focus()
    const { set } = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')
    set.call(textarea, body)
    textarea.dispatchEvent(new InputEvent('input', { bubbles: true }))
  }, body)
}
async function visual(page) {
  await page.getByRole('radio', { name: 'Padrão', exact: true }).check({ force: true })
}
test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.cm-content')).toBeVisible()
})

for (const width of [390, 1280]) {
  test(`code block spacing stays fixed as the caret moves at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    const fence = '```'
    await source(
      page,
      [
        '# Nota',
        '',
        'Antes do código',
        fence + 'js',
        'primeiro()',
        fence,
        fence,
        'segundo()',
        fence,
        'Depois do código',
      ].join('\n'),
    )
    await visual(page)
    const placeCaret = (number) =>
      page.evaluate(async (lineNumber) => {
        const { EditorView } = await import('/node_modules/.vite/deps/@codemirror_view.js')
        const view = EditorView.findFromDOM(document.querySelector('.cm-editor'))
        view.dispatch({ selection: { anchor: view.state.doc.line(lineNumber).to } })
        view.focus()
      }, number)
    const geometry = () =>
      page.locator('.cm-md-fence').evaluateAll((lines) => {
        const [first, firstEnd, second, secondEnd] = lines.map((line) =>
          line.getBoundingClientRect(),
        )
        // The gap below a block is padding on its last line, not part of the block.
        const gap = parseFloat(getComputedStyle(lines[1]).paddingBottom)
        return [
          firstEnd.bottom - gap - first.top,
          secondEnd.bottom - second.top,
          second.top - firstEnd.bottom + gap,
        ]
      })
    await placeCaret(3)
    await expect(page.locator('.cm-md-fence.cm-md-editing')).toHaveCount(0)
    const idle = await geometry()
    if (process.env.CAPTURE_CODE)
      await page.screenshot({
        path: `/tmp/sloth-code-${process.env.CAPTURE_CODE}-${width}-idle.png`,
      })
    await placeCaret(7)
    await expect(page.locator('.cm-md-fence-start').nth(1)).toHaveClass(/cm-md-editing/)
    const editing = await geometry()
    if (process.env.CAPTURE_CODE)
      await page.screenshot({
        path: `/tmp/sloth-code-${process.env.CAPTURE_CODE}-${width}-editing.png`,
      })
    expect(editing).toEqual(idle)
    expect(idle[2]).toBeGreaterThanOrEqual(20)
  })

  test(`arrow keys leave a code fence on the adjacent line at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    const fence = '```'
    await source(
      page,
      ['# Nota', '', fence, 'primeiro()', fence, fence, 'segundo()', fence].join('\n'),
    )
    await visual(page)
    await page.evaluate(async () => {
      const { EditorView } = await import('/node_modules/.vite/deps/@codemirror_view.js')
      const view = EditorView.findFromDOM(document.querySelector('.cm-editor'))
      view.dispatch({ selection: { anchor: view.state.doc.line(3).to } })
      view.focus()
    })
    const line = () =>
      page.evaluate(async () => {
        const { EditorView } = await import('/node_modules/.vite/deps/@codemirror_view.js')
        const { doc, selection } = EditorView.findFromDOM(
          document.querySelector('.cm-editor'),
        ).state
        return doc.lineAt(selection.main.head).number
      })
    for (const expected of [4, 5, 6, 7]) {
      await page.keyboard.press('ArrowDown')
      expect(await line()).toBe(expected)
    }
    for (const expected of [6, 5, 4, 3]) {
      await page.keyboard.press('ArrowUp')
      expect(await line()).toBe(expected)
    }
  })
}

for (const mode of ['visual', 'source', 'reading']) {
  test(`tab shortcuts cycle and reopen in ${mode} mode`, async ({ page }) => {
    await source(page, '# Alpha\n\nConteúdo')
    await page.keyboard.press('Control+t')
    await source(page, '# Beta\n\nConteúdo')
    await page.keyboard.press('Control+t')
    await source(page, '# Gamma\n\nConteúdo')
    if (mode === 'visual') await visual(page)
    if (mode === 'reading')
      await page.getByRole('radio', { name: 'Leitura', exact: true }).check({ force: true })
    if (mode !== 'reading')
      await page.locator(mode === 'visual' ? '.cm-content' : 'textarea').focus()
    for (const title of ['Alpha', 'Beta', 'Gamma', 'Alpha']) {
      await page.keyboard.press('Control+PageDown')
      await expect(page.locator('.tab.active')).toHaveText(`${title}`)
    }
    for (const title of ['Beta', 'Gamma', 'Alpha']) {
      await page.keyboard.press('Control+Tab')
      await expect(page.locator('.tab.active')).toHaveText(`${title}`)
    }
    await page.keyboard.press('Control+Shift+Tab')
    await expect(page.locator('.tab.active')).toHaveText('Gamma')
    await page.keyboard.press('Control+Tab')
    await expect(page.locator('.tab.active')).toHaveText('Alpha')
    await page.keyboard.press('Control+PageUp')
    await expect(page.locator('.tab.active')).toHaveText('Gamma')
    await page.keyboard.press('Control+w')
    await page.keyboard.press('Control+w')
    await expect(page.locator('.tab')).toHaveCount(1)
    await page.keyboard.press('Control+Shift+t')
    await expect(page.locator('.tab.active')).toHaveText('Beta')
    await page.keyboard.press('Control+Shift+t')
    await expect(page.locator('.tab.active')).toHaveText('Gamma')
    await expect(page.locator('.tab')).toHaveCount(3)
  })
}

test('reopening a discarded empty note restores its tab', async ({ page }) => {
  await page.keyboard.press('Control+t')
  await source(page, '# \n\n')
  await page.keyboard.press('Control+w')
  await page.keyboard.press('Control+Shift+t')
  await expect(page.locator('.tab')).toHaveCount(2)
  await expect(page.locator('textarea')).toHaveValue('# \n\n')
})

test('external links open only while their line is rendered for reading', async ({ page }) => {
  await source(page, '# Links\n\n[google](https://google.com)\n\nOutro texto')
  await visual(page)
  await page.evaluate(() => {
    window.openedLinks = []
    window.open = (url) => window.openedLinks.push(url)
  })
  const link = page.locator('.cm-md-inline-link, .cm-md-link-source')
  await expect(link).toHaveAttribute('data-href', 'https://google.com')
  await link.click({ modifiers: ['Control'] })
  expect(await page.evaluate(() => window.openedLinks)).toEqual(['https://google.com'])
  await link.click()
  await expect(link).not.toHaveAttribute('data-href')
  await expect(link).toHaveCSS('cursor', 'text')
  await expect(link).toHaveCSS('text-decoration-line', 'none')
  expect(await link.evaluate((element) => getComputedStyle(element).color)).toBe(
    await link.evaluate((element) => getComputedStyle(element.closest('.cm-line')).color),
  )
  await link.click({ modifiers: ['Control'] })
  expect(await page.evaluate(() => window.openedLinks)).toHaveLength(1)
  await page.locator('.cm-line').filter({ hasText: 'Outro texto' }).click()
  await expect(link).toHaveAttribute('data-href', 'https://google.com')
  await link.click()
  await page.getByRole('radio', { name: 'Leitura', exact: true }).check({ force: true })
  // Leitura never reveals syntax on the cursor line, and a plain click opens the link.
  await expect(link).toHaveAttribute('data-href', 'https://google.com')
  await link.click()
  expect(await page.evaluate(() => window.openedLinks)).toEqual([
    'https://google.com',
    'https://google.com',
  ])
})

test('internal links have plain text styling and no click action on the active line', async ({
  page,
}) => {
  await page.keyboard.press('Control+t')
  await source(page, '# Links\n\n[[Rascunho|Link Interno]]\n\nOutro texto')
  await visual(page)
  await page
    .locator('.cm-line')
    .filter({ hasText: 'Link Interno' })
    .click({ position: { x: 220, y: 10 } })
  const link = page.locator('.cm-md-link-source')
  await expect(link).toHaveText('Link Interno')
  await expect(link).not.toHaveAttribute('data-wiki')
  await expect(link).toHaveCSS('text-decoration-line', 'none')
  await expect(link).toHaveCSS('cursor', 'text')
  expect(await link.evaluate((element) => getComputedStyle(element).color)).toBe(
    await link.evaluate((element) => getComputedStyle(element.closest('.cm-line')).color),
  )
  await link.click()
  await expect(page.locator('.tab.active')).toHaveText('Links')
  await link.click({ modifiers: ['Control'] })
  await expect(page.locator('.tab.active')).toHaveText('Links')
  await page.locator('.cm-line').filter({ hasText: 'Outro texto' }).click()
  await expect(page.locator('[data-wiki]')).toHaveCSS('text-decoration-line', 'underline')
  await page.locator('[data-wiki]').click()
  await expect(page.locator('.tab.active')).toHaveText('Rascunho')
})

test('clipboard protection preserves paste into the link address form', async ({ page }) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await source(page, '# Link\n\nTexto do link')
  await visual(page)
  await page.locator('.cm-content').focus()
  await page.keyboard.press('Control+End')
  await page.keyboard.press('Shift+Home')
  await page.getByRole('toolbar').getByRole('button', { name: 'Link', exact: true }).click()
  const address = 'https://example.com/anotacoes'
  await page.evaluate((text) => navigator.clipboard.writeText(text), address)
  const field = page.getByRole('textbox', { name: 'Endereço do link' })
  await expect(field).toBeFocused()
  await page.keyboard.press('Control+v')
  await expect(field).toHaveValue(address)
  await page.getByRole('button', { name: 'Aplicar link' }).click()
  await page.getByRole('radio', { name: 'Código', exact: true }).check({ force: true })
  await expect(page.locator('textarea')).toHaveValue(`# Link\n\n[Texto do link](${address})`)
})

for (const mode of ['visual', 'source']) {
  test(`browser keyboard paste replaces the selection and supports undo in ${mode}`, async ({
    page,
  }, testInfo) => {
    const body = '# Colagem\n\nAntes\n\nDepois'
    const pasted = 'Colagem voluntária com acentuação 日本語 👋'
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
    await source(page, body)
    if (mode === 'visual') await visual(page)
    const editor = page.locator(mode === 'visual' ? '.cm-content' : 'textarea')
    await page.evaluate((text) => navigator.clipboard.writeText(text), pasted)
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 844 })
      await editor.focus()
      await page.keyboard.press('Control+End')
      await page.keyboard.press('Shift+Home')
      await page.keyboard.press('Control+v')
      if (mode === 'source') await expect(editor).toHaveValue(body.replace('Depois', pasted))
      else await expect(editor).toContainText(pasted)
      await page.screenshot({ path: testInfo.outputPath(`clipboard-${mode}-${width}.png`) })
      await page.keyboard.press('Control+z')
      if (mode === 'source') await expect(editor).toHaveValue(body)
      else {
        await expect(editor).toContainText('Depois')
        await expect(editor).not.toContainText(pasted)
      }
    }
  })

  test(`clipboard image imports at the ${mode} cursor with undo`, async ({ page }) => {
    await source(page, '# Colagem\n\nAntes\n\nDepois')
    if (mode === 'visual') await visual(page)
    const editor = page.locator(mode === 'visual' ? '.cm-content' : 'textarea')
    await editor.focus()
    await page.keyboard.press('Control+End')
    await page.keyboard.press('Home')
    await editor.evaluate(
      (element, bytes) => {
        // The payload stands in for choosing Paste from the native context menu.
        element.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }))
        const clipboardData = new DataTransfer()
        clipboardData.items.add(
          new File([new Uint8Array(bytes)], 'clipboard.png', { type: 'image/png' }),
        )
        clipboardData.setData('text/plain', 'Texto que não deve ser colado')
        element.dispatchEvent(
          new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }),
        )
      },
      [...png],
    )
    if (mode === 'source')
      await expect(editor).toHaveValue(
        `# Colagem\n\nAntes\n\n![clipboard.png](data:image/png;base64,${png.toString('base64')}) Depois`,
      )
    else {
      const image = page.getByRole('img', { name: 'clipboard.png', exact: true })
      await expect(image).toBeVisible()
      const line = page.locator('.cm-line').filter({ hasText: 'Depois' })
      await expect(line.getByRole('img', { name: 'clipboard.png' })).toBeVisible()
      expect((await image.boundingBox()).x).toBeLessThan(
        await line.evaluate((element) => {
          const text = [...element.childNodes].find((node) => node.textContent.trim() === 'Depois')
          const range = document.createRange()
          range.selectNodeContents(text)
          return range.getBoundingClientRect().left
        }),
      )
    }
    await expect(editor).toBeFocused()
    await page.keyboard.press('Control+z')
    if (mode === 'visual')
      await page.getByRole('radio', { name: 'Código', exact: true }).check({ force: true })
    await expect(page.locator('textarea')).toHaveValue('# Colagem\n\nAntes\n\nDepois')
    await page.keyboard.press('Control+Shift+l')
    await expect(page.locator('.image-item')).toHaveCount(1)
  })
}

test('images from trash can be reused and do not block keyboard shortcuts', async ({ page }) => {
  const document = newDocument()
  document.notes = [{ id: 'new', name: 'Nova.md', body: '# Nova\n\n', revision: 1 }]
  document.openIds = ['new']
  document.activeId = 'new'
  document.trash = [
    {
      note: {
        id: 'trashed',
        name: 'Antiga.md',
        body: `# Antiga\n\n![foto](data:image/png;base64,${png.toString('base64')})`,
        revision: 1,
      },
      index: 0,
      deletedAt: 1,
    },
  ]
  await page.evaluate(({ key, document }) => localStorage.setItem(key, JSON.stringify(document)), {
    key: STORAGE_KEY,
    document,
  })
  await page.reload()
  await page.keyboard.press('Control+Shift+l')
  await page.locator('.image-item').click()
  await expect(page.getByText('Referenciada por uma nota na lixeira')).toBeVisible()
  await page.keyboard.press('Control+t')
  await expect(page.locator('.tab')).toHaveCount(2)
  await page.getByRole('button', { name: 'Inserir na nota', exact: true }).click()
  await page.getByRole('radio', { name: 'Código', exact: true }).check({ force: true })
  await expect(page.locator('textarea')).toHaveValue(/!\[foto\]\(data:image\/png;base64,/)
  await expect(page.getByRole('button', { name: 'Excluir imagem', exact: true })).toBeEnabled()
})

test('list text and wrapping keep their horizontal position when the cursor moves', async ({
  page,
}) => {
  await source(
    page,
    '# Listas\n\n- Primeiro item com texto longo '.padEnd(150, 'palavra ') +
      '\n\n  - Segundo item\n\nOutro texto',
  )
  await visual(page)
  const line = page.locator('.cm-md-bullet').first()
  const textPosition = () =>
    line.evaluate((element) => {
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
      let node
      while ((node = walker.nextNode())) {
        const at = node.textContent.indexOf('Primeiro')
        if (at < 0) continue
        const range = document.createRange()
        range.setStart(node, at)
        range.setEnd(node, at + 8)
        return {
          left: range.getBoundingClientRect().left,
          height: element.getBoundingClientRect().height,
        }
      }
    })
  const before = await textPosition()
  await line.click()
  await expect(line).toHaveClass(/cm-md-editing/)
  const after = await textPosition()
  expect(after.left).toBeCloseTo(before.left, 0)
  expect(after.height).toBeCloseTo(before.height, 0)
  const marker = await page.locator('.cm-md-list-marker').boundingBox()
  expect(marker.x + marker.width).toBeCloseTo(after.left, 0)
  const gap = await page.locator('.cm-md-list-marker').evaluate((element) => {
    const range = document.createRange()
    range.selectNodeContents(element)
    const end = range.getBoundingClientRect().right
    range.setStart(element.nextSibling, 0)
    range.setEnd(element.nextSibling, 1)
    return range.getBoundingClientRect().left - end
  })
  expect(gap).toBeCloseTo(0, 0)
  await page.locator('.cm-line').filter({ hasText: 'Outro texto' }).click()
  expect((await textPosition()).left).toBeCloseTo(before.left, 0)
})

test('global search shows body snippets and opens matches from another note', async ({ page }) => {
  await source(
    page,
    '# Planejamento\n\nIntrodução sem o termo.\n\nAdicionar opções de edição.\nRever edição.',
  )
  await page.keyboard.press('Control+t')
  await source(page, '# Outra nota\n\nConteúdo diferente.')
  await page.keyboard.press('Control+Shift+f')
  const search = page.getByRole('textbox', { name: 'Buscar em todas as notas…' })
  await expect(search).toBeFocused()
  await search.fill('edicao')
  await expect(page.locator('.note-item')).toHaveCount(1)
  await expect(page.locator('.note-search-snippet mark')).toHaveText('edição')
  await expect(page.locator('.note-search-count')).toHaveText('2 ocorrências')
  await page.locator('.note-item').click()
  await expect(page.locator('.tab.active')).toHaveText('Planejamento')
  await expect(page.locator('.find-dialog')).toBeVisible()
  await expect
    .poll(() =>
      page.locator('textarea').evaluate((el) => el.value.slice(el.selectionStart, el.selectionEnd)),
    )
    .toBe('edição')
})

for (const width of [1280, 390]) {
  test(`task text keeps its position when focus moves, including nested tasks (${width}px)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 })
    const body =
      '# Tarefas\n\n- [x] Adicionar edição\n- [ ] Adicionar opções\n    - [ ] Adicionar filho\n    - [ ] Adicionar outro filho'
    await source(page, body)
    await visual(page)
    const measure = () =>
      page.evaluate(() =>
        [...document.querySelectorAll('.cm-md-task')].map((line) => {
          const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT)
          let node
          while ((node = walker.nextNode())) {
            const index = node.textContent.indexOf('Adicionar')
            if (index < 0) continue
            const range = document.createRange()
            range.setStart(node, index)
            range.setEnd(node, index + 1)
            const rect = range.getBoundingClientRect()
            return { x: rect.x, y: rect.y, height: line.getBoundingClientRect().height }
          }
        }),
      )
    await page.evaluate(async () => {
      await document.fonts.ready
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    })
    const before = await measure()
    for (const word of ['edição', 'opções', 'filho']) {
      await page.evaluate(async (word) => {
        const { EditorView } = await import('/node_modules/.vite/deps/@codemirror_view.js')
        const view = EditorView.findFromDOM(document.querySelector('.cm-editor'))
        view.dispatch({ selection: { anchor: view.state.doc.toString().indexOf(word) } })
        view.focus()
      }, word)
      await expect(page.locator('.cm-md-task.cm-md-editing .cm-task-checkbox')).toHaveCount(1)
      expect(await measure()).toEqual(before)
      await page.keyboard.press('Home')
      await expect(page.locator('.cm-task-source-marker')).toHaveCount(1)
      expect(await measure()).toEqual(before)
      const gap = await page.locator('.cm-task-source-marker').evaluate((marker) => {
        const range = document.createRange()
        range.selectNodeContents(marker)
        const markerEnd = range.getBoundingClientRect().right
        range.setStart(marker.nextSibling, 0)
        range.setEnd(marker.nextSibling, 1)
        return range.getBoundingClientRect().left - markerEnd
      })
      expect(gap).toBeCloseTo(0, 0)
    }
    await page.screenshot({ path: `/tmp/task-marker-${width}.png` })
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('End')
    await page.keyboard.press('Control+ArrowLeft')
    await page.keyboard.type('Nova ')
    await page.getByRole('radio', { name: 'Código', exact: true }).check({ force: true })
    await expect(page.locator('textarea')).toHaveValue(
      body.replace('Adicionar filho', 'Adicionar Nova filho'),
    )
  })
}

test('welcome art loads from the app for new and legacy notes without GitHub access', async ({
  page,
}) => {
  const external = []
  await page.route('https://raw.githubusercontent.com/**', (route) => {
    external.push(route.request().url())
    return route.abort()
  })
  await page.reload()
  await page.getByRole('button', { name: 'Menu principal', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Ajuda', exact: true }).click()
  const image = page.locator('.guide-cover, .cm-image-preview').first()
  await expect(image).toBeVisible()
  await expect.poll(() => image.evaluate((el) => el.complete && el.naturalWidth > 0)).toBe(true)
  await expect(image).toHaveAttribute('src', /\/src\/assets\/welcome-sloth\.png/)
  await page.getByRole('button', { name: 'Fechar ajuda' }).click()
  await source(
    page,
    '# Welcome antigo\n\n![Preguiça](https://raw.githubusercontent.com/dougkusanagi/sloth-noter/main/motion/assets/sloth-hero.png)',
  )
  await visual(page)
  await expect.poll(() => image.evaluate((el) => el.complete && el.naturalWidth > 0)).toBe(true)
  await expect(image).toHaveAttribute('src', /\/src\/assets\/welcome-sloth\.png/)
  await page.getByRole('radio', { name: 'Leitura', exact: true }).check({ force: true })
  const readingImage = page.locator('.visual-editor.read-only .cm-image-preview').first()
  await expect
    .poll(() => readingImage.evaluate((el) => el.complete && el.naturalWidth > 0))
    .toBe(true)
  expect(external).toEqual([])
})

for (const width of [390, 1280]) {
  test(`cursor meets list text across marker types (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    const body = '# Listas\n\n- Alfa\n* Beta\n+ Gama\n    - Filho\n1. Número\n- [ ] Tarefa'
    await source(page, body)
    await visual(page)
    for (const word of ['Alfa', 'Beta', 'Gama', 'Filho', 'Número', 'Tarefa']) {
      const gap = await page.evaluate(async (word) => {
        const { EditorView } = await import('/node_modules/.vite/deps/@codemirror_view.js')
        const view = EditorView.findFromDOM(document.querySelector('.cm-editor'))
        const position = view.state.doc.toString().indexOf(word)
        view.dispatch({ selection: { anchor: position } })
        view.focus()
        await new Promise(requestAnimationFrame)
        const cursor = view.coordsAtPos(position)
        const line = view.domAtPos(position)
        const range = document.createRange()
        range.setStart(line.node, line.offset)
        range.setEnd(line.node, line.offset + 1)
        return range.getBoundingClientRect().left - cursor.left
      }, word)
      expect(Math.abs(gap)).toBeLessThan(1.5)
      if (word === 'Alfa') await page.screenshot({ path: `/tmp/list-cursor-${width}.png` })
    }
  })
}

for (const width of [390, 1280]) {
  test(`long Markdown notes keep advancing when scrolled at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    await source(
      page,
      '# Nota longa\n\n' +
        Array.from(
          { length: 350 },
          (_, index) =>
            `## Seção ${index + 1}\n\nParágrafo com **destaque** e texto que pode quebrar em telas estreitas.\n\n\`\`\`js\nconsole.log(${index})\n\`\`\`\n\n`,
        ).join(''),
    )
    await visual(page)
    await page.getByRole('button', { name: 'Aparência', exact: true }).click()
    await page.getByRole('menuitemradio', { name: 'Escuro', exact: true }).click()
    await page.keyboard.press('Escape')
    const scroller = page.locator('.visual-editor > .cm-editor > .cm-scroller')
    const background = await page
      .locator('body')
      .evaluate((el) => getComputedStyle(el).backgroundColor)
    await expect(scroller).toHaveCSS('background-color', background)
    await expect(page.locator('html')).toHaveCSS('background-color', background)
    await page.mouse.move(width / 2, 440)
    const scroll = () => page.evaluate(() => window.scrollY)
    for (let step = 0; step < 12; step++) {
      const before = await scroll()
      await page.mouse.wheel(0, 620)
      await expect.poll(scroll).toBeGreaterThan(before + 150)
    }
    const after = await scroll()
    await page.mouse.wheel(0, -620)
    await expect.poll(scroll).toBeLessThan(after - 150)
    for (const delta of [3200, -2600, 3200, -2600]) {
      const before = await scroll()
      await page.mouse.wheel(0, delta)
      await expect
        .poll(async () => ((await scroll()) - before) * Math.sign(delta))
        .toBeGreaterThan(700)
    }
    await expect(page.locator('.cm-md-h2').first()).toBeAttached()
    if (process.env.CAPTURE_SCROLL)
      await page.screenshot({ path: `/tmp/sloth-rolagem-${width}.png` })
  })
}
