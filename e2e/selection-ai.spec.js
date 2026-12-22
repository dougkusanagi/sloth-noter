import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.__slothAiPrototype = true
  })
})

test('IA local oferece prévia, descarte e uma edição reversível', async ({ page }) => {
  await page.goto('/')
  const editor = page.locator('.cm-content').first()
  await editor.focus()
  await page.keyboard.press('Control+End')
  await page.keyboard.press('Enter')
  await page.keyboard.insertText('- Comprar frutas #bug')
  await page.keyboard.press('Enter')
  await page.keyboard.insertText('Organizar livros #urgente')
  const body = () => editor.innerText().then((text) => text.replace(/^[-] /gm, '').trim())
  const before = await body()
  async function selectList() {
    await editor.focus()
    await page.keyboard.press('Control+End')
    await page.keyboard.press('Shift+Home')
    await page.keyboard.press('Shift+ArrowUp')
    await page.keyboard.press('Shift+Home')
  }
  await selectList()
  await page.getByRole('button', { name: 'IA local', exact: true }).click()
  await page.getByText('Ordenar lista', { exact: true }).click()
  await expect(page.locator('.ai-review pre')).toHaveText(
    '- Organizar livros #urgente\n- Comprar frutas #bug',
  )
  await page.getByText('Descartar', { exact: true }).click()
  expect(await body()).toBe(before)
  await selectList()
  await page.keyboard.press('Control+k')
  await page.getByText('IA local · Ordenar lista').click()
  await page.getByText('Aceitar', { exact: true }).click()
  await expect(editor).toHaveText(/Organizar livros.*Comprar frutas/s)
  await page.keyboard.press('Control+z')
  expect(await body()).toBe(before)
})

test('cursor interativo abre menu compacto sem modal nem jargão técnico', async ({
  page,
}, info) => {
  await page.goto('/')
  const editor = page.locator('.cm-content').first()
  await editor.focus()
  await page.keyboard.press('Control+End')

  const hotspot = page.getByRole('button', { name: /Ações no cursor/ })
  await expect(hotspot).toBeAttached()
  await expect(hotspot.locator('.caret-sparkle-icon')).toHaveCSS('opacity', '0')
  await hotspot.hover()
  await expect(hotspot.locator('.caret-sparkle-icon')).toHaveCSS('opacity', '1')
  if (process.env.SHOTS)
    await page.screenshot({ path: `${process.env.SHOTS}/caret-hover-${info.project.name}.png` })

  await hotspot.click()
  const menu = page.getByRole('menu', { name: 'Ações no cursor' })
  await expect(menu).toBeVisible()
  await expect(menu.getByRole('menuitem', { name: 'Ditar' })).toBeVisible()
  await expect(menu.getByRole('menuitem', { name: 'Revisar' })).toBeVisible()
  await expect(menu.getByRole('menuitem', { name: 'Resumir' })).toBeVisible()
  await expect(menu.getByRole('menuitem', { name: 'Converter em tabela' })).toBeVisible()
  await expect(menu.getByRole('menuitem', { name: 'Ordenar lista' })).toBeVisible()
  if (process.env.SHOTS)
    await page.screenshot({ path: `${process.env.SHOTS}/menu-${info.project.name}.png` })

  await page.route('https://huggingface.co/**', (route) => route.abort())
  await menu.getByRole('menuitem', { name: 'Ditar' }).click()
  const pill = page.locator('.voice-pill')
  await expect(pill).toBeVisible()
  await expect(pill).toContainText('Não foi possível baixar o ditado offline')
  await expect(pill).not.toContainText('vocab.txt')
  await expect(pill).not.toContainText('.onnx')
  await expect(pill).not.toContainText('.gguf')
  await expect(pill.getByRole('button', { name: 'Tentar novamente' })).toBeVisible()
  if (process.env.SHOTS)
    await page.screenshot({ path: `${process.env.SHOTS}/pill-${info.project.name}.png` })

  await pill.getByRole('button', { name: 'Fechar aviso' }).click()
  await expect(pill).toBeHidden()

  if (info.project.name.includes('mobile')) return
  await editor.focus()
  await page.keyboard.press('Control+Shift+D')
  await expect(pill).toBeVisible()
})
