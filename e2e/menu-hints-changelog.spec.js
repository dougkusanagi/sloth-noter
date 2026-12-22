import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { scrollNewsTo } from './changelog-helpers.js'

async function sample(page, text = '# Exemplo\n\nTexto para formatar\n\n') {
  await page.goto('/')
  await page.getByRole('radio', { name: 'Código', exact: true }).check({ force: true })
  await page.locator('textarea').fill(text)
  await page.getByRole('radio', { name: 'Padrão', exact: true }).check({ force: true })
}

for (const width of [390, 1280]) {
  test(`app controls share formatting hints at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 720 })
    await page.goto('/')
    const controls = [
      [page.locator('.tab-new'), 'Nova nota', ['Ctrl', 'T']],
      [page.locator('.sidebar-toggle'), 'Mostrar/ocultar biblioteca', ['Ctrl', 'Alt', 'B']],
      [page.locator('.menu-trigger'), 'Menu principal', ['F10']],
      [page.locator('.display-trigger'), 'Aparência', []],
      [page.getByRole('radio', { name: 'Código', exact: true }), 'Código', ['Ctrl', 'Alt', '2']],
    ]
    for (const [control, label, keys] of controls) {
      await (label === 'Código' ? control.locator('..') : control).hover()
      await expect(page.getByRole('tooltip')).toContainText(label)
      await control.focus()
      const hint = page.getByRole('tooltip')
      await expect(hint).toHaveCount(1)
      await expect(hint).toContainText(label)
      await expect(hint.locator('kbd')).toHaveText(keys)
      const bounds = await hint.boundingBox()
      expect(bounds.x).toBeGreaterThanOrEqual(8)
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(width - 8)
      if (
        process.env.CAPTURE_UI &&
        ['Nova nota', 'Menu principal', 'Mostrar/ocultar biblioteca'].includes(label)
      ) {
        await expect(hint).toHaveCSS('opacity', '1')
        const name =
          label === 'Menu principal' ? 'menu' : label === 'Nova nota' ? 'control' : 'sidebar'
        await page.screenshot({ path: `/tmp/sloth-${name}-hint-${width}.png` })
      }
      await page.keyboard.press('Escape')
      await expect(hint).toHaveCount(0)
    }
    await page.locator('.menu-trigger').focus()
    await page.keyboard.press('ArrowDown')
    await expect(page.getByRole('menuitem', { name: 'Nova nota', exact: true })).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(page.locator('.main-menu')).toBeHidden()
  })

  test(`F10 opens and closes the main menu and exposes the library shortcut at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 720 })
    await page.goto('/')
    await page.locator('.cm-content').focus()
    await page.keyboard.press('F10')
    const menu = page.getByRole('menu', { name: 'Menu principal', exact: true })
    await expect(menu).toBeVisible()
    await expect(menu.getByRole('menuitem', { name: 'Nova nota', exact: true })).toBeFocused()
    await expect(
      menu.getByRole('menuitem', { name: 'Buscar em todas as notas', exact: true }).locator('kbd'),
    ).toHaveText(['Ctrl', '⇧', 'F'])
    await page.keyboard.press('F10')
    await expect(menu).toBeHidden()
    await expect(page.locator('.menu-trigger')).toBeFocused()
    await page.keyboard.press('Control+Alt+f')
    await expect(page.locator('.app')).toHaveClass('app focus-mode')
    await page.keyboard.press('F10')
    await expect(page.locator('.app')).not.toHaveClass(/focus-mode/)
    await expect(menu).toBeVisible()
    await page.keyboard.press('F10')
    await expect(menu).toBeHidden()
    await page.keyboard.press('Control+p')
    const noteSearch = page.locator('.palette-field input')
    await expect(noteSearch).toBeFocused()
    await page.keyboard.press('F10')
    await expect(menu).toBeHidden()
    await expect(noteSearch).toBeFocused()
    await page.keyboard.press('Escape')
    await page.keyboard.press('Control+Shift+/')
    const list = page.locator('.shortcut-list')
    await expect(
      list.getByRole('listitem').filter({ hasText: 'Menu principal' }).locator('kbd'),
    ).toHaveText(['F10'])
    await expect(
      list.getByRole('listitem').filter({ hasText: 'Mostrar/ocultar biblioteca' }).locator('kbd'),
    ).toHaveText(['Ctrl', 'Alt', 'B'])
  })

  test(`theme choice lives only in the appearance menu and persists at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 720 })
    await page.goto('/')
    await expect(page.getByRole('radiogroup', { name: 'Tema', exact: true })).toHaveCount(0)
    const open = () => page.getByRole('button', { name: 'Aparência', exact: true }).click()
    const theme = () => page.getByRole('group', { name: 'Tema', exact: true })
    await open()
    await theme().getByRole('menuitemradio', { name: 'Escuro', exact: true }).click()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
    await page.reload()
    await open()
    await expect(
      theme().getByRole('menuitemradio', { name: 'Escuro', exact: true }),
    ).toHaveAttribute('aria-checked', 'true')
  })

  test(`formatting hints at ${width}px expose real shortcuts on hover and keyboard focus without losing selection`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 720 })
    await sample(page, '# Exemplo\n\nTexto para formatar')
    await page.locator('.cm-content').click()
    await page.keyboard.press('Control+End')
    await page.keyboard.press('Shift+Home')
    const bold = page.getByRole('button', { name: 'Negrito', exact: true })
    await bold.hover()
    await expect(page.getByRole('tooltip')).toContainText('CtrlB')
    if (process.env.CAPTURE_UI) {
      await expect(page.getByRole('tooltip')).toHaveCSS('opacity', '1')
      await page.screenshot({ path: `/tmp/sloth-toolbar-${width}.png` })
      if (width === 1280)
        await page.screenshot({
          path: '/tmp/sloth-toolbar-detail.png',
          clip: { x: 310, y: 50, width: 430, height: 150 },
        })
    }
    await bold.click()
    await page.getByRole('radio', { name: 'Código', exact: true }).check({ force: true })
    await expect(page.locator('textarea')).toHaveValue('# Exemplo\n\n**Texto para formatar**')
    await page.getByRole('radio', { name: 'Padrão', exact: true }).check({ force: true })
    await page.locator('.cm-content').click()
    await page.keyboard.press('Control+End')
    await page.keyboard.press('Shift+Home')
    await bold.focus()
    await expect(page.getByRole('tooltip')).toContainText('Negrito')
    await page.keyboard.press('Escape')
    await expect(page.getByRole('tooltip')).toHaveCount(0)
  })

  test(`insert menu shows available block shortcuts and keeps keyboard navigation at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 720 })
    await sample(page)
    await page.locator('.cm-content').click()
    await page.keyboard.press('Control+End')
    await page.keyboard.type('/')
    const menu = page.locator('.block-menu')
    await expect(menu.getByRole('button', { name: /Lista/ }).first().locator('kbd')).toHaveCount(3)
    await expect(menu.locator('[title]')).toHaveCount(0)
    await menu.getByRole('button', { name: 'Título 4', exact: true }).hover()
    // The entries show their own shortcut; a variant beside an entry shows it only in its hint.
    await menu.getByRole('button', { name: 'Título 3', exact: true }).hover()
    await expect(page.getByRole('tooltip').locator('kbd')).not.toHaveCount(0)
    for (const item of (await menu.locator('.block-menu-entry').all()).slice(1, 4)) {
      await item.hover()
      const hint = page.getByRole('tooltip')
      await expect(hint).toHaveCount(1)
      await expect(hint).toContainText(await item.getAttribute('aria-label'))
      await expect(hint.locator('kbd')).toHaveText(await item.locator('kbd').allTextContents())
    }
    await expect(page.getByText('Sem atalho definido', { exact: true })).toHaveCount(0)
    if (process.env.CAPTURE_UI) {
      await menu.getByRole('button', { name: 'Citação', exact: true }).hover()
      await expect(page.getByRole('tooltip')).toHaveCSS('opacity', '1')
      await page.screenshot({ path: `/tmp/sloth-block-menu-${width}.png` })
    }
    await page.keyboard.press('ArrowDown')
    const first = menu.getByRole('button').first()
    await expect(first).toBeFocused()
    await expect(first).toHaveCSS('box-shadow', /inset/)
    await page.keyboard.press('End')
    await expect(menu.getByRole('button').last()).toBeFocused()
    await expect(menu.getByRole('button').last()).toBeInViewport()
    await page.keyboard.press('Escape')
    await expect(menu).toBeHidden()
    await expect(page.locator('.cm-content')).toBeFocused()
  })
}

async function openChangelog(page, width) {
  await page.setViewportSize({ width, height: 844 })
  await page.goto('/')
  await page.getByRole('button', { name: 'Menu principal', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Novidades', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const document = page.locator('.visual-editor.read-only')
  await expect(document).toBeVisible()
  await expect(document).toContainText('Novidades')
  return document
}

// One release per test: each trip scrolls the whole list, which grows with every version.
for (const width of [390, 1280]) {
  test(`changelog shows the 0.84.2 comparison at ${width}px`, async ({ page }) => {
    const document = await openChangelog(page, width)
    const selectionRelease = document.locator('[data-wiki^="Sloth Note 0.84.2"]')
    await scrollNewsTo(page, selectionRelease)
    await selectionRelease.click()
    await expect(document).toContainText('arrastar sobre tarefas e links')
    const selectionComparison = document.getByRole('img', { name: /^Mesmo arraste/ })
    await scrollNewsTo(page, selectionComparison)
    await expect
      .poll(() => selectionComparison.evaluate((image) => image.naturalWidth))
      .toBeGreaterThan(0)
  })

  test(`changelog shows the 0.84.1 comparison and returns accessible at ${width}px`, async ({
    page,
  }) => {
    const document = await openChangelog(page, width)
    const siteRelease = document.locator('[data-wiki^="Sloth Note 0.84.1"]')
    await scrollNewsTo(page, siteRelease)
    await siteRelease.click()
    await expect(document).toContainText('abre a seção de atualizações da loja')
    await expect(document).toContainText('visível sem piscar')
    const siteComparison = document.getByRole('img', {
      name: 'Comparativo antes e depois da página do Sloth Note no GitHub Pages em desktop',
    })
    await scrollNewsTo(page, siteComparison)
    await expect
      .poll(() => siteComparison.evaluate((image) => image.naturalWidth))
      .toBeGreaterThan(0)
    await document.locator('[data-wiki^="Novidades"]').click()
    expect(
      (await new AxeBuilder({ page }).include('.visual-editor.read-only').analyze()).violations,
    ).toEqual([])
    expect(await document.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    if (process.env.CAPTURE_UI) await page.screenshot({ path: `/tmp/sloth-changelog-${width}.png` })
    await expect(page.locator('.cm-content')).toHaveAttribute('aria-readonly', 'true')
  })

  test(`changelog shows the 0.84.0 comparison at ${width}px`, async ({ page }) => {
    const document = await openChangelog(page, width)
    const aboutRelease = document.locator('[data-wiki^="Sloth Note 0.84.0"]')
    await scrollNewsTo(page, aboutRelease)
    await aboutRelease.click()
    const aboutComparison = document.getByRole('img', {
      name: 'Comparação antes e depois da página Sobre em Configurações no desktop',
    })
    await aboutComparison.scrollIntoViewIfNeeded()
    await expect
      .poll(() => aboutComparison.evaluate((image) => image.naturalWidth))
      .toBeGreaterThan(0)
  })

  test(`changelog shows the illustrations of an old release at ${width}px`, async ({ page }) => {
    const document = await openChangelog(page, width)
    // Only the newest entries are drawn before scrolling; older ones are reached below.
    const latest = document.locator('[data-wiki^="Sloth Note 0.34.0"]')
    // The editor draws only the lines near the screen: scroll until the link exists.
    await scrollNewsTo(page, latest)
    await latest.click()
    await expect(document).toContainText('Nota, Dica, Importante, Aviso ou Cuidado')
    const illustration = document.getByRole('img', { name: 'Alertas Dica e Aviso em uma nota' })
    await illustration.scrollIntoViewIfNeeded()
    await expect(illustration).toHaveAttribute('src', '/changelog/alertas-markdown.png')
    await illustration.evaluate((image) => image.decode())
    const cover = document.getByRole('img', {
      name: 'Capa de um caderno de viagem abaixo do título',
    })
    await cover.scrollIntoViewIfNeeded()
    await expect(cover).toHaveAttribute('src', '/changelog/capa-da-nota.png')
    await cover.evaluate((image) => image.decode())
    await document.locator('[data-wiki^="Novidades"]').click()
    await expect(document).toContainText('Um resumo de cada versão do Sloth Note')
  })

  test(`changelog works offline and reopens from settings in the same tab at ${width}px`, async ({
    page,
  }) => {
    const document = await openChangelog(page, width)
    await page.context().setOffline(true)
    const release = document.locator('[data-wiki^="Sloth Note 0.99.1"]')
    await scrollNewsTo(page, release)
    await release.click()
    await expect(document).toContainText('F10 no modo foco')
    await document.locator('[data-wiki^="Novidades"]').click()
    await expect(document).toContainText('Um resumo de cada versão do Sloth Note')
    await page.context().setOffline(false)
    const tabs = page.locator('.tab-wrap')
    const count = await tabs.count()
    await page.getByRole('button', { name: 'Menu principal', exact: true }).click()
    await page.getByRole('menuitem', { name: 'Configurações', exact: true }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Novidades', exact: true }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(tabs).toHaveCount(count)
    await expect(document).toContainText('Novidades')
    await page.keyboard.press('Control+w')
    await expect(document).toHaveCount(0)
    await expect(tabs).toHaveCount(count - 1)
  })
}

for (const width of [390, 1920]) {
  test(`insert menu uses the empty left margin when it fits at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await sample(page, '# Planejamento\n\nTexto que deve continuar visível.\n\n')
    await page.locator('.cm-content').click()
    await page.keyboard.press('Control+End')
    await page.keyboard.type('/')
    const menu = page.locator('.block-menu')
    const bounds = await menu.boundingBox()
    const anchor = await page.locator('.insert-trigger').boundingBox()
    expect(bounds.x).toBeGreaterThanOrEqual(8)
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(width - 8)
    if (width === 1920) {
      expect(Math.abs(bounds.x - anchor.x)).toBeLessThan(2)
      expect(bounds.y).toBeGreaterThan(anchor.y)
    }
    if (process.env.CAPTURE_UI)
      await page.screenshot({ path: `/tmp/sloth-insert-position-${width}.png` })
    await menu.getByRole('button', { name: 'Título 2', exact: true }).click()
    await page.getByRole('radio', { name: 'Código', exact: true }).check({ force: true })
    await expect(page.locator('textarea')).toHaveValue(/\n## $/)
  })
}

test('command palette highlights the option selected with arrows', async ({ page }) => {
  await page.goto('/')
  await page.keyboard.press('Control+Shift+p')
  const input = page.getByRole('combobox', { name: 'Paleta de comandos' })
  await expect(input).toBeFocused()
  const options = page.locator('#command-results [role=option]')
  await expect(options.nth(0)).toHaveAttribute('aria-selected', 'true')
  await page.keyboard.press('ArrowDown')
  await expect(options.nth(1)).toHaveAttribute('aria-selected', 'true')
  await expect(options.nth(1)).toHaveCSS('box-shadow', /inset/)
  await expect(input).toHaveAttribute(
    'aria-activedescendant',
    await options.nth(1).getAttribute('id'),
  )
})

for (const width of [390, 1280]) {
  test(`selection toolbar offers clipboard actions and hides formatting inside code at ${width}px`, async ({
    page,
    context,
  }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await page.setViewportSize({ width, height: 720 })
    await sample(page, '# Exemplo\n\nTexto comum\n\n```sh\n# **aqui**\n```\n\nfim')
    const toolbar = page.getByRole('toolbar', { name: 'Formatação do texto selecionado' })
    await page.locator('.cm-line', { hasText: 'Texto comum' }).click()
    await page.keyboard.press('End')
    await page.keyboard.press('Shift+Home')
    await expect(toolbar.getByRole('button', { name: 'Negrito', exact: true })).toBeVisible()
    await toolbar.getByRole('button', { name: 'Mais ações', exact: true }).click()
    await expect(toolbar.getByRole('menuitem', { name: /Copiar/ })).toBeVisible()
    await page.screenshot({ path: test.info().outputPath(`toolbar-text-${width}.png`) })
    await page.keyboard.press('Escape')
    await expect(toolbar.getByRole('menuitem', { name: /Copiar/ })).toHaveCount(0)

    await page.locator('.cm-line', { hasText: '# **aqui**' }).click()
    await page.keyboard.press('End')
    await page.keyboard.press('Shift+Home')
    await expect(toolbar.getByRole('button', { name: 'Recortar', exact: true })).toBeVisible()
    await expect(toolbar.getByRole('button', { name: 'Negrito', exact: true })).toHaveCount(0)
    await page.screenshot({ path: test.info().outputPath(`toolbar-code-${width}.png`) })
    await toolbar.getByRole('button', { name: 'Recortar', exact: true }).click()
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('# **aqui**')
    await page.getByRole('radio', { name: 'Código', exact: true }).check({ force: true })
    await expect(page.locator('textarea')).toHaveValue(
      '# Exemplo\n\nTexto comum\n\n```sh\n\n```\n\nfim',
    )
  })
}
