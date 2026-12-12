import { expect, test } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { newDocument, STORAGE_KEY } from '../src/storage.js'

test.beforeEach(async ({ page }) => {
  const document = {
    ...newDocument(),
    notes: ['Escrita', 'Ideias'].map((id) => ({
      id,
      name: `${id}.md`,
      body: `# ${id}\n\nUm parágrafo para escrever com tranquilidade.\n\nOutro parágrafo.`,
      revision: 1,
    })),
    openIds: ['Escrita', 'Ideias'],
    activeId: 'Escrita',
    preferences: { ...newDocument().preferences, sidebarVisible: true },
  }
  await page.addInitScript(
    ({ key, document }) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(document))
    },
    { key: STORAGE_KEY, document },
  )
  await page.goto('/')
  await expect(page.locator('.cm-content')).toBeVisible()
})

for (const mode of ['Padrão', 'Código', 'Leitura']) {
  test(`the appearance toggle enters focus and restores the interface in ${mode}`, async ({
    page,
  }) => {
    await page.getByRole('radio', { name: mode, exact: true }).check({ force: true })
    await page.getByRole('button', { name: 'Aparência', exact: true }).click()
    const toggle = page.getByRole('menuitemcheckbox', { name: /Modo simples/ })
    await expect(toggle).toHaveAttribute('aria-checked', 'false')
    await toggle.click()
    await expect(page.locator('.app')).toHaveClass('app focus-mode')
    await expect(page.locator('.tab-list')).toBeHidden()
    await expect(page.locator('.sidebar-toggle')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Aparência', exact: true })).toBeVisible()
    await expect(page.locator('.document-info')).toBeHidden()
    await expect(page.locator('.notes-sidebar')).toHaveCount(0)
    await expect(
      page.getByRole('radio', { name: mode, exact: true, includeHidden: true }),
    ).toBeChecked()
    await page.mouse.move(100, 200)
    await expect(page.getByRole('button', { name: 'Sair do modo simples', exact: true })).toHaveCSS(
      'opacity',
      '1',
    )
    await page.keyboard.press('Escape')
    await expect(page.locator('.app')).toHaveClass('app')
    await expect(page.locator('.app-header')).toBeVisible()
    await expect(page.locator('.document-info')).toBeVisible()
    await expect(page.locator('.notes-sidebar')).toBeVisible()
  })
}

test('focus preserves the writing selection and supports tab navigation, find and nested Escape', async ({
  page,
}) => {
  await page.getByRole('radio', { name: 'Código', exact: true }).check({ force: true })
  const editor = page.locator('textarea')
  await editor.focus()
  await editor.press('Control+End')
  await editor.press('Home')
  await editor.press('Shift+End')
  const selected = await editor.evaluate((el) => [el.selectionStart, el.selectionEnd])
  await page.keyboard.press('Control+Alt+f')
  await expect(editor).toBeFocused()
  expect(await editor.evaluate((el) => [el.selectionStart, el.selectionEnd])).toEqual(selected)
  await page.keyboard.press('Control+p')
  await expect(page.getByRole('dialog', { name: 'Buscar nota', exact: true })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('.app')).toHaveClass('app focus-mode')
  await page.keyboard.press('Control+2')
  await expect(editor).toHaveValue(/# Ideias/)
  await page.keyboard.press('Control+f')
  await expect(page.getByRole('dialog', { name: 'Buscar na nota', exact: true })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('.app')).toHaveClass('app focus-mode')
  await expect(page.getByRole('button', { name: 'Sair do modo simples', exact: true })).toHaveCSS(
    'opacity',
    '1',
  )
  await page.getByRole('button', { name: 'Sair do modo simples', exact: true }).click()
  await expect(page.locator('.app')).toHaveClass('app')
})

test('focus is discoverable in the appearance menu and command palette and remains accessible on mobile', async ({
  page,
}) => {
  await page.getByRole('button', { name: 'Aparência', exact: true }).click()
  await page.getByRole('menuitemcheckbox', { name: /Modo simples/ }).click()
  await expect(page.locator('.app')).toHaveClass('app focus-mode')
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(
    page.getByRole('button', { name: 'Sair do modo simples', exact: true }),
  ).toBeInViewport()
  await page.getByRole('button', { name: 'Sair do modo simples', exact: true }).focus()
  await expect(page.getByRole('button', { name: 'Sair do modo simples', exact: true })).toHaveCSS(
    'opacity',
    '1',
  )
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(violations).toEqual([])
  await page.keyboard.press('Control+Shift+p')
  await page.getByRole('combobox').fill('Modo simples')
  await page.keyboard.press('Enter')
  await expect(page.locator('.app')).toHaveClass('app')
})

test('sidebar width follows dragging and keyboard changes and survives reload', async ({
  page,
}) => {
  const grip = page.locator('.sidebar-resize')
  const sidebar = page.locator('.notes-sidebar')
  const rect = await grip.boundingBox()
  await page.mouse.move(rect.x + 4, rect.y + 100)
  await page.mouse.down()
  await page.mouse.move(380, rect.y + 100)
  await page.mouse.up()
  await expect(sidebar).toHaveCSS('width', '380px')
  await grip.press('ArrowRight')
  await page.reload()
  await expect(sidebar).toHaveCSS('width', '396px')
  await grip.dblclick()
  await expect(sidebar).toHaveCSS('width', '312px')
})
test('touch can exit directly from the visible mode switch', async ({ page, browser }) => {
  const context = await browser.newContext({
    storageState: await page.context().storageState(),
    hasTouch: true,
    isMobile: true,
    viewport: { width: 390, height: 844 },
  })
  try {
    const touch = await context.newPage()
    await touch.goto('/')
    await expect(touch.locator('.cm-content')).toBeVisible()
    await touch.keyboard.press('Control+Alt+f')
    const button = touch.getByRole('button', { name: 'Sair do modo simples', exact: true })
    await expect(button).toHaveCSS('opacity', '1')
    await expect(touch.locator('.app')).toHaveClass('app focus-mode')
    await button.tap()
    await expect(touch.locator('.app')).toHaveClass('app')
  } finally {
    await context.close()
  }
})

test('compact library keeps sections and creation actions reachable', async ({ page }) => {
  const grip = page.locator('.sidebar-resize')
  const sidebar = page.locator('.notes-sidebar')
  await page.mouse.move(700, 400)
  await grip.press('Home')
  await expect(sidebar).toHaveCSS('width', '56px')
  const panel = sidebar.locator('.library-panel')
  await expect(panel).toBeHidden()
  await sidebar.hover()
  await expect(panel).toBeVisible()
  await expect(panel).toHaveCSS('width', '312px')
  await sidebar.locator('.rail-notes button').last().click()
  await expect(page.locator('.cm-content')).toContainText('Ideias')
  await page.mouse.move(700, 400)
  await expect(panel).toBeHidden()
  await expect(sidebar).toHaveCSS('width', '56px')
  await grip.press('ArrowRight')
  await expect(sidebar).toHaveCSS('width', '240px')
  await expect(sidebar.locator('.sidebar-label').first()).toBeHidden()
  await sidebar.getByRole('button', { name: 'Criar nota ou pasta' }).click()
  await expect(sidebar.getByRole('menuitem')).toHaveCount(2)
  await page.keyboard.press('Escape')
  await sidebar.locator('.sidebar-sections button').nth(1).click()
  await expect(sidebar.locator('.sidebar-footer')).toHaveCount(0)
  await grip.press('Enter')
  await expect(sidebar.locator('.sidebar-label').first()).toBeVisible()
})
