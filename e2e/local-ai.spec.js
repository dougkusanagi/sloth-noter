import { test, expect } from '@playwright/test'
const button = (page, name) => page.getByRole('button', { name, exact: true })
const mode = (page, name) => page.getByRole('radio', { name, exact: true }).check({ force: true })
const source = (page) => page.getByRole('textbox', { name: 'Editor Markdown em texto puro' })
const body =
  '# Feira\n\nBananas: 12\nMaçãs: 6\n\n- Levar sacolas\n  - Separar bolsas\n- Comprar frutas #urgente'
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.__slothAiPrototype = true
  })
  await page.goto('/')
  await mode(page, 'Código')
  await source(page).fill(body)
  await mode(page, 'Padrão')
})
test('preview summary ignores selection, preserves original and supports undo', async ({
  page,
}) => {
  await page.getByText('Maçãs: 6', { exact: true }).click()
  await page.keyboard.press('Home')
  await page.keyboard.press('Shift+End')
  await button(page, 'Gerar resumo').click()
  await expect(page.locator('dialog pre')).toHaveText('Bananas: 12')
  await button(page, 'Aplicar').click()
  await page.locator('.cm-content').focus()
  await page.keyboard.press('Control+z')
  await mode(page, 'Código')
  await expect(source(page)).toHaveValue(body)
})
test('floating toolbar only converts the selected text after confirmation', async ({ page }) => {
  await page.locator('.cm-content').getByText('Bananas: 12', { exact: true }).click()
  await page.keyboard.press('Home')
  await page.keyboard.press('Shift+End')
  await button(page, 'Converter em tabela').click()
  await expect(page.locator('dialog td')).toHaveText(['Bananas', '12'])
  await button(page, 'Aplicar').click()
  await mode(page, 'Código')
  await expect(source(page)).toHaveValue(
    body.replace('Bananas: 12', '| Item | Detalhes |\n| --- | --- |\n| Bananas | 12 |'),
  )
})
test('list handle sorts siblings as complete items', async ({ page }) => {
  await page.locator('.cm-line', { hasText: 'Levar sacolas' }).hover()
  await page.locator('.cm-block-handle').click()
  await page.getByText('Reordenar lista por prioridade', { exact: true }).click()
  await button(page, 'Aplicar').click()
  await mode(page, 'Código')
  await expect(source(page)).toHaveValue(
    body.split('- Levar')[0] + '- Comprar frutas #urgente\n- Levar sacolas\n  - Separar bolsas',
  )
})
test('local model detection, invalid output, retry and discard', async ({ page }) => {
  await page.route('http://127.0.0.1:11434/v1/models', (route) =>
    route.fulfill({ json: { data: [{ id: 'modelo-teste' }] } }),
  )
  let calls = 0
  await page.route('http://127.0.0.1:11434/v1/chat/completions', (route) => {
    expect(route.request().postDataJSON().model).toBe('modelo-teste')
    return route.fulfill({
      json: { choices: [{ message: { content: calls++ ? 'Frutas para sábado.' : '' } }] },
    })
  })
  await page.keyboard.press('Control+,')
  await button(page, 'Inteligência artificial').click()
  await button(page, 'Testar e listar modelos').click()
  await expect(page.locator('#settings-local-ai-model')).toHaveValue('modelo-teste')
  await page.keyboard.press('Escape')
  await button(page, 'Gerar resumo').click()
  await expect(button(page, 'Aplicar')).toHaveCount(0)
  await button(page, 'Gerar novamente').click()
  await expect(page.locator('dialog pre')).toHaveText('Frutas para sábado.')
  await button(page, 'Descartar').click()
  await mode(page, 'Código')
  await expect(source(page)).toHaveValue(body)
})
test('test update is opt-in, persistent, independent and reversible', async ({ page }) => {
  const demo = button(page, 'Atualização de teste')
  await expect(demo).toHaveCount(0)
  const toggle = async () => {
    await page.keyboard.press('Control+,')
    await page.locator('#settings-test-update').click()
    await page.keyboard.press('Escape')
  }
  await toggle()
  await expect(demo).toBeVisible()
  await page.waitForTimeout(700)
  await page.reload()
  await demo.click()
  await button(page, 'Instalação de teste').click()
  await expect(demo).toBeVisible()
  await toggle()
  await expect(demo).toHaveCount(0)
})

test('model download requires an explicit click and does not send note text', async ({ page }) => {
  let payload
  await page.route('http://127.0.0.1:11434/api/pull', (route) => {
    payload = route.request().postDataJSON()
    return route.fulfill({ json: { status: 'success' } })
  })
  await page.keyboard.press('Control+,')
  await button(page, 'Inteligência artificial').click()
  await page.locator('#settings-local-ai-model').fill('exemplo')
  expect(payload).toBeUndefined()
  await button(page, 'Baixar modelo').click()
  await expect(page.locator('#settings-local-ai-endpoint')).toHaveValue(
    'http://127.0.0.1:11434/v1/chat/completions',
  )
  expect(payload).toEqual({ model: 'exemplo', stream: false })
})

test('canceling a pending model request keeps the note intact', async ({ page }) => {
  await page.evaluate(() =>
    localStorage.setItem(
      'sloth-note.local-ai-endpoint',
      'http://localhost:11434/v1/chat/completions',
    ),
  )
  let finish
  const pending = new Promise((resolve) => {
    finish = resolve
  })
  await page.route('http://localhost:11434/v1/chat/completions', async (route) => {
    await pending
    await route
      .fulfill({ json: { choices: [{ message: { content: 'Tarde demais.' } }] } })
      .catch(() => {})
  })
  const sent = page.waitForRequest('http://localhost:11434/v1/chat/completions')
  await button(page, 'Gerar resumo').click()
  await sent
  await button(page, 'Cancelar').click()
  finish()
  await mode(page, 'Código')
  await expect(source(page)).toHaveValue(body)
})

test('a model cannot delete or duplicate list entries', async ({ page }) => {
  await page.evaluate(() =>
    localStorage.setItem(
      'sloth-note.local-ai-endpoint',
      'http://localhost:11434/v1/chat/completions',
    ),
  )
  await page.route('http://localhost:11434/v1/chat/completions', (route) =>
    route.fulfill({ json: { choices: [{ message: { content: '[1,1]' } }] } }),
  )
  await page.locator('.cm-line', { hasText: 'Levar sacolas' }).hover()
  await page.locator('.cm-block-handle').click()
  await page.getByText('Reordenar lista por prioridade', { exact: true }).click()
  await expect(button(page, 'Usar regras sem IA')).toBeVisible()
  await expect(button(page, 'Aplicar')).toHaveCount(0)
  await button(page, 'Cancelar').click()
  await mode(page, 'Código')
  await expect(source(page)).toHaveValue(body)
})
