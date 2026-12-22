import { expect, test } from '@playwright/test'

const box = (page) => page.getByRole('textbox', { name: 'Editor Markdown em texto puro' })
const fill = async (page, text) => {
  await page.getByRole('radio', { name: 'Código', exact: true }).check({ force: true })
  await box(page).fill(text)
  await page.getByRole('radio', { name: 'Padrão', exact: true }).check({ force: true })
}
const source = async (page, text) => {
  await page.getByRole('radio', { name: 'Código', exact: true }).check({ force: true })
  await expect(box(page)).toHaveValue(text)
}
const openMenu = async (page, text) => {
  await page.locator('.cm-line', { hasText: text }).hover()
  await page.locator('.cm-block-handle').click()
  const menu = page.getByRole('menu', { name: 'Ações do bloco' })
  await expect(menu).toBeVisible()
  return menu
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 900 })
  await page.goto('/')
})

test('the block menu turns a paragraph into a heading', async ({ page }) => {
  await fill(page, '# Nota\n\nUm parágrafo\n\nOutro')
  const menu = await openMenu(page, 'Um parágrafo')
  await menu.getByRole('menuitemradio', { name: 'Título', exact: true }).click()
  await source(page, '# Nota\n\n## Um parágrafo\n\nOutro')
})

test('the block menu deletes a block and copies another', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await fill(page, '# Nota\n\nUm\n\nDois\n\nTrês')
  await (await openMenu(page, 'Dois')).getByRole('menuitem', { name: 'Excluir' }).click()
  await (await openMenu(page, 'Três')).getByRole('menuitem', { name: 'Copiar' }).click()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('Três')
  await source(page, '# Nota\n\nUm\n\nTrês')
})

test('adding below opens the block menu on a new line', async ({ page }) => {
  await fill(page, '# Nota\n\nUm\n\nDois')
  await (await openMenu(page, /^Um$/)).getByRole('menuitem', { name: 'Adicionar abaixo' }).click()
  await expect(page.locator('.block-menu')).toBeVisible()
  await page.keyboard.press('Escape')
  await page.keyboard.type('Novo')
  await source(page, '# Nota\n\nUm\n\nNovo\n\nDois')
})

test('a list item can be indented from its menu', async ({ page }) => {
  await fill(page, '# Nota\n\n- um\n- dois')
  await (await openMenu(page, 'dois')).getByRole('menuitem', { name: 'Aumentar recuo' }).click()
  await source(page, '# Nota\n\n- um\n    - dois')
})

test('the selection toolbar turns blocks and strikes text', async ({ page }) => {
  await fill(page, '# Nota\n\nTexto riscado aqui')
  const line = page.locator('.cm-line', { hasText: 'Texto riscado' })
  await line.click()
  await page.keyboard.press('End')
  await page.keyboard.press('Shift+Home')
  const toolbar = page.getByRole('toolbar', { name: 'Formatação do texto selecionado' })
  await toolbar.getByRole('button', { name: 'Tachado', exact: true }).click()
  await page.keyboard.press('End')
  await page.keyboard.press('Shift+Home')
  await toolbar.getByRole('button', { name: /Transformar bloco/ }).click()
  await toolbar.getByRole('menuitemradio', { name: 'Citação' }).click()
  await source(page, '# Nota\n\n> ~~Texto riscado aqui~~')
})

test('document outline navigates and collapses nested headings', async ({ page }) => {
  await fill(page, '# Nota\n\n## Seção\n\nTexto\n\n### Detalhes\n\nMais texto')
  await page.getByRole('button', { name: 'Expandir sumário', exact: true }).click()
  const outline = page.getByRole('navigation', { name: 'Sumário do documento' })
  await expect(outline.getByRole('button', { name: 'Detalhes', exact: true })).toBeVisible()
  await outline.getByRole('button', { name: 'Recolher subtítulos de Seção', exact: true }).click()
  await expect(outline.getByRole('button', { name: 'Detalhes', exact: true })).toHaveCount(0)
  await outline.getByRole('button', { name: 'Seção', exact: true }).click()
  await expect(page.locator('.cm-focused')).toBeVisible()
})

test('empty lines offer an insert button and fold arrows reveal on direct hover', async ({
  page,
}) => {
  await fill(page, '# Nota\n\n## Seção\n\nTexto\n\n')
  const arrow = page.locator('.cm-fold-toggle').first()
  await arrow.hover()
  await expect(arrow).toHaveCSS('opacity', '1')
  // The file's final empty line has no height until the cursor reaches it.
  await page.locator('.cm-line', { hasText: 'Texto' }).click()
  await page.keyboard.press('Control+End')
  await page.getByRole('button', { name: 'Inserir bloco', exact: true }).click()
  await expect(page.locator('.block-menu')).toBeVisible()
})

test('heading fold arrows align with block handles after heading spacing', async ({ page }) => {
  await fill(page, '# Nota\n\n## Títulos\n\nTexto\n\n### Subtítulo\n\nTexto')
  for (const title of ['Títulos', 'Subtítulo']) {
    const heading = page.locator('.cm-line', { hasText: title })
    await heading.hover()
    await expect
      .poll(async () => {
        const arrow = await heading.locator('.cm-fold-toggle').boundingBox()
        const handle = await page.locator('.cm-block-handle').boundingBox()
        if (!arrow || !handle) return Infinity
        return Math.abs(arrow.y + arrow.height / 2 - handle.y - handle.height / 2)
      })
      .toBeLessThan(2)
  }
  await page.screenshot({ path: '/tmp/sloth-heading-controls-desktop.png' })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: 'Mostrar/ocultar biblioteca', exact: true }).click()
  await page.screenshot({ path: '/tmp/sloth-heading-controls-mobile.png' })
})

for (const width of [768, 1280]) {
  test(
    'dragging a compact rule below tasks preserves empty lines at ' + width,
    async ({ page }) => {
      await page.setViewportSize({ width, height: 844 })
      await fill(page, '# Nota\n\n## H2\n---\n- [x] Teste 1\n- [ ] Teste 2\n')
      await page.locator('.cm-md-rule').hover()
      const handle = page.locator('.cm-block-handle')
      await expect(handle).toBeVisible()
      const box = await handle.boundingBox()
      const last = await page.locator('.cm-line').last().boundingBox()
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
      await page.mouse.down()
      await page.mouse.move(last.x + 20, last.y + last.height / 2, { steps: 10 })
      await page.mouse.up()
      await page.locator('.cm-md-h2').click()
      if (process.env.CAPTURE_UI)
        await page.screenshot({ path: '/tmp/sloth-rule-' + width + '.png' })
      await source(page, '# Nota\n\n## H2\n- [x] Teste 1\n- [ ] Teste 2\n---\n')
    },
  )
}

test('a task dragged below the last item stays in the list, without extra space', async ({
  page,
}) => {
  await fill(page, '# Nota\n\n- [ ] um\n- [ ] dois\n- [ ] tres\n\nfim\n')
  await page.locator('.cm-line', { hasText: 'dois' }).hover()
  const handle = page.locator('.cm-block-handle')
  await expect(handle).toBeVisible()
  const box = await handle.boundingBox()
  const last = await page.locator('.cm-line', { hasText: 'tres' }).boundingBox()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(last.x + last.width / 2, last.y + last.height - 3, { steps: 10 })
  await page.mouse.up()
  await source(page, '# Nota\n\n- [ ] um\n- [ ] tres\n- [ ] dois\n\nfim\n')
})

test('Enter starts a new paragraph and Shift+Enter breaks the line', async ({ page }) => {
  await fill(page, '# Nota\n\nPrimeiro')
  await page.locator('.cm-line', { hasText: 'Primeiro' }).click()
  await page.keyboard.press('End')
  await page.keyboard.press('Enter')
  await page.keyboard.type('Segundo')
  await page.keyboard.press('Shift+Enter')
  await page.keyboard.type('mesma')
  await page.screenshot({ path: test.info().outputPath('paragraphs.png') })
  await source(page, '# Nota\n\nPrimeiro\n\nSegundo\nmesma')
})

// Regression: an alert's handle offered only colors and the clipboard, not the block types.
test('the menu of an alert turns it into another block and changes its type', async ({ page }) => {
  await fill(page, '# Nota\n\n> [!WARNING]\n> Cuidado aqui\n\nOutro')
  let menu = await openMenu(page, 'Cuidado aqui')
  await expect(menu.getByRole('group', { name: 'Transformar em' })).toBeVisible()
  await expect(menu.getByRole('menuitemradio', { name: 'Alerta', exact: true })).toHaveAttribute(
    'aria-checked',
    'true',
  )
  await menu.getByRole('menuitemradio', { name: 'Dica', exact: true }).click()
  await source(page, '# Nota\n\n> [!TIP]\n> Cuidado aqui\n\nOutro')
  await page.getByRole('radio', { name: 'Padrão', exact: true }).check({ force: true })
  menu = await openMenu(page, 'Cuidado aqui')
  await menu.getByRole('menuitemradio', { name: 'Parágrafo', exact: true }).click()
  await source(page, '# Nota\n\nCuidado aqui\n\nOutro')
})

test('list conversion keeps inline status and can be undone in a narrow window', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 720 })
  const original = '# Estoque\n\n- 101 `Sem imagem`\n- 112\n\nFim'
  await fill(page, original)
  await page.locator('.cm-line', { hasText: '112' }).click()
  await page.keyboard.press('Control+/')
  await page.getByText('Converter lista em tabela', { exact: true }).click()
  await expect(page.locator('.cm-md-table-cell', { hasText: 'Sem imagem' })).toBeVisible()
  await page.keyboard.press('Control+z')
  await source(page, original)
})

test('arrows entering inline code place the caret against the text', async ({ page }) => {
  await fill(page, '# Nota\n\n- 410 `Exemplo`')
  const token = page.locator('.cm-md-inline-code')
  await token.click()
  await page.keyboard.press('End')
  for (const [arrow, edge] of [
    ['ArrowLeft', 'right'],
    ['ArrowRight', 'left'],
  ]) {
    if (edge === 'left') {
      await page.keyboard.press('End')
      for (let i = 0; i < 9; i++) await page.keyboard.press('ArrowLeft')
    }
    await page.keyboard.press(arrow)
    await expect
      .poll(async () => {
        const x = await token.evaluate((el, side) => {
          const range = document.createRange()
          range.selectNodeContents(el)
          return range.getBoundingClientRect()[side]
        }, edge)
        return Math.abs((await page.locator('.cm-cursor-primary').first().boundingBox()).x - x)
      })
      .toBeLessThan(2)
  }
})
for (const width of [390, 1280])
  test('floating toolbar converts only selected list items at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 720 })
    await page.goto('/')
    await fill(
      page,
      '# Estoque\n\nLista de produtos\n\n- 100\n- 101 `Em revisão`\n- 102 `Sem imagem`\n- 103\n\nFim',
    )
    await page.locator('.cm-line', { hasText: '102' }).click()
    await page.keyboard.press('End')
    await page.keyboard.press('Shift+ArrowUp')
    await page.keyboard.press('Shift+Home')
    const toolbar = page.locator('.format-toolbar')
    await expect(toolbar).toBeVisible()
    await toolbar.getByRole('button', { name: 'Converter lista em tabela' }).click()
    await expect(page.locator('.cm-md-table-cell', { hasText: '101' })).toBeVisible()
    await source(
      page,
      '# Estoque\n\nLista de produtos\n\n- 100\n\n| Item | Situação |\n| --- | --- |\n| 101 | `Em revisão` |\n| 102 | `Sem imagem` |\n\n- 103\n\nFim',
    )
  })

for (const width of [390, 1280])
  test('selection covers the first bullet at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 720 })
    await page.goto('/')
    await fill(
      page,
      '# Estoque\n\nProdutos em revisão\n\n- 101 `Sem imagem`\n- 102 `Em revisão`\n- 103 `Sem imagem`\n- 104 `Em revisão`\n\nFim',
    )
    const lines = page.locator('.cm-md-bullet')
    await lines.last().click()
    const a = await lines.first().boundingBox(),
      b = await lines.last().boundingBox()
    await page.mouse.move(b.x + 190, b.y + 10)
    await page.mouse.down()
    await page.mouse.move(a.x + 3, a.y + 10, { steps: 10 })
    await page.mouse.up()
    const marker = page.locator('.cm-selected-bullet')
    await expect(marker).toBeVisible()
    const highlight = await marker.boundingBox()
    expect(highlight.x).toBeCloseTo(a.x, 0)
    expect(highlight.x + highlight.width).toBeCloseTo(
      (await page.locator('.cm-selectionBackground:not(.cm-selected-bullet)').first().boundingBox())
        .x,
      0,
    )
    await page.mouse.move(b.x + 190, b.y + 10)
    await page.mouse.down()
    await page.mouse.move(a.x + 44, a.y + 10, { steps: 10 })
    await page.mouse.up()
    await expect(page.locator('.format-toolbar')).toBeVisible()
    await expect(marker).toHaveCount(0)
  })
