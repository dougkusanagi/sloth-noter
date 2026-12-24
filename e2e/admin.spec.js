import AxeBuilder from '@axe-core/playwright'
import { test, expect } from '@playwright/test'
import { cloudflare, openAdmin, people, traffic } from './admin.fixture.js'

const row = (page, text) => page.locator('.admin-list-row').filter({ hasText: text })
const status = (page) => page.locator('.admin-status')

test('the first screen shows the state, people, invites and only the closest limit', async ({
  page,
}) => {
  await openAdmin(page)
  await expect(status(page)).toContainText('Tudo certo com o servidor')
  await expect(page.locator('.admin-quota-grid')).toBeHidden()
  await expect(page.locator('.admin-metric-value:visible')).toHaveCount(1)
  await expect(page.getByRole('region', { name: 'Limite mais próximo' })).toContainText(
    'Imagens guardadas',
  )
  const tops = await page
    .locator('.admin-status, [aria-labelledby], .admin-details')
    .evaluateAll((items) =>
      items
        .filter((item) => item.closest('.admin-content'))
        .map((item) => item.getAttribute('aria-labelledby') ?? item.className),
    )
  expect(tops).toEqual([
    expect.stringContaining('admin-status'),
    'admin-people',
    'admin-invites',
    'admin-details',
  ])

  await page.getByText('Detalhes técnicos', { exact: true }).click()
  await expect(page.locator('.admin-quota-grid')).toContainText('Leituras no banco hoje')
  await expect(page.getByText('Intervalo entre consultas ao servidor')).toBeVisible()
  await expect(page.locator('.admin-content')).not.toContainText(/R2|D1|polling|isolado/i)
})

test('server errors, limits and missing data are said instead of "all fine"', async ({ page }) => {
  const state = await openAdmin(page, {
    telemetry: traffic({ errors: 6 }),
    cloudflare: { status: 'ok', data: cloudflare({ d1RowsRead: 4_600_000 }) },
  })
  await expect(status(page)).toHaveAttribute('data-state', 'danger')
  await expect(status(page)).toContainText('pedidos falharam no servidor nos últimos 15 minutos')
  await expect(status(page)).toContainText('Leituras no banco hoje: 92,0% do limite')

  const refresh = page.getByRole('button', { name: 'Atualizar', exact: true })
  state.telemetry = traffic()
  state.cloudflare = { status: 'not_configured', data: null }
  await refresh.click()
  await expect(status(page)).toHaveAttribute('data-state', 'incomplete')
  await expect(status(page)).toContainText('não estão configurados')
  state.cloudflare = { status: 'failed', data: null }
  await refresh.click()
  await expect(status(page)).toContainText('A Cloudflare não respondeu')

  // A failed refresh keeps the last data on screen, and says how old it is.
  state.broken = true
  await refresh.click()
  await expect(page.getByRole('alert')).toContainText('Os dados abaixo são de')
  await expect(row(page, 'Caio Prado')).toBeVisible()
})

test('invites show their deadline and can be generated again', async ({ page }) => {
  const state = await openAdmin(page)
  await expect(row(page, 'Marina — Android')).toContainText('Expira em 3 dias')
  await expect(row(page, 'Tester do fórum')).toContainText('Vencido em')
  await expect(page.getByText('Usado por bia@example.com')).toBeHidden()

  await page.getByRole('textbox', { name: 'Para quem é? (opcional)' }).fill('Rui')
  await page.getByRole('button', { name: 'Gerar código' }).click()
  await expect(row(page, 'Rui')).toContainText('Expira em 7 dias')
  const first = await page.locator('.admin-code').textContent()

  // The expired code already stopped working: no question.
  await row(page, 'Tester do fórum').getByRole('button', { name: 'Gerar outro' }).click()
  await expect(row(page, 'Tester do fórum')).toContainText('Expira em 7 dias')
  await expect(page.locator('.admin-code')).not.toHaveText(first)

  // The valid one may be in someone's hands.
  const old = state.invites.find((item) => item.label === 'Rui').hash
  await row(page, 'Rui').getByRole('button', { name: 'Gerar outro' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Cancelar' }).click()
  expect(state.invites.some((item) => item.hash === old)).toBe(true)
  await row(page, 'Rui').getByRole('button', { name: 'Gerar outro' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Gerar outro' }).click()
  await expect.poll(() => state.invites.some((item) => item.hash === old)).toBe(false)
})

test('ending the sessions of a person asks first', async ({ page }) => {
  const state = await openAdmin(page)
  await expect(row(page, 'Caio Prado')).toContainText('Último acesso: há 6 dias')
  const button = row(page, 'Bianca Moreira').getByRole('button', { name: 'Encerrar sessões' })
  await button.click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('Encerrar as sessões de Bianca Moreira?')
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(button).toBeFocused()
  expect(state.calls).toEqual([])

  await button.click()
  await dialog.getByRole('button', { name: 'Encerrar sessões' }).click()
  await expect(row(page, 'Bianca Moreira')).toContainText('0 sessões ativas')
  expect(state.calls).toEqual([['sessions', 'bia']])
})

test('removing an account needs its e-mail and says what goes with it', async ({ page }) => {
  const state = await openAdmin(page)
  await expect(row(page, 'ana@example.com').getByRole('button')).toHaveCount(0)
  await row(page, 'Bianca Moreira').getByRole('button', { name: 'Remover conta' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('2 espaços compartilhados')
  await expect(dialog).toContainText('Outras pessoas participam de 1 deles')
  const confirm = dialog.getByRole('button', { name: 'Remover conta' })
  await expect(confirm).toBeDisabled()
  await dialog.getByRole('textbox').fill('caio@example.com')
  await page.keyboard.press('Enter')
  await expect(confirm).toBeDisabled()
  expect(state.calls).toEqual([])
  await dialog.getByRole('textbox').fill(' BIA@example.com ')
  await confirm.click()
  await expect(dialog).toBeHidden()
  await expect(row(page, 'Bianca Moreira')).toHaveCount(0)
  expect(state.calls).toEqual([['delete', 'bia']])
})

test('paused sign-ups are remembered at the top and resumed from there', async ({ page }) => {
  const state = await openAdmin(page)
  state.settings.signupsPaused = true
  await page.getByRole('button', { name: 'Atualizar', exact: true }).click()
  await status(page).getByRole('button', { name: 'Retomar cadastros' }).click()
  await expect(status(page)).not.toContainText('pausados')
  expect(state.settings.signupsPaused).toBe(false)
})

test('a change elsewhere in the app does not read the server again', async ({ page }) => {
  const state = await openAdmin(page)
  await expect(status(page)).toBeVisible()
  const before = state.overviews
  for (let i = 0; i < 4; i++) await page.keyboard.press('Control+b')
  await page.getByRole('button', { name: 'Mostrar/ocultar biblioteca' }).click()
  await page.waitForTimeout(300)
  expect(state.overviews).toBe(before)
})

for (const colorScheme of ['light', 'dark'])
  test(`the panel fits a narrow window and is accessible (${colorScheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme })
    const many = Array.from({ length: 9 }, (_, i) => ({
      ...people()[1],
      id: `p${i}`,
      name: `Pessoa ${i}`,
      email: `p${i}@example.com`,
    }))
    await openAdmin(page, { accounts: [...people(), ...many], telemetry: traffic({ errors: 6 }) })
    await page.setViewportSize({ width: 390, height: 844 })
    await page.getByRole('button', { name: 'Mostrar todas (13)' }).click()
    await expect(page.locator('[aria-labelledby=admin-people] li')).toHaveCount(13)
    await page.getByText('Detalhes técnicos', { exact: true }).click()
    const spill = await page.locator('.admin-scroll').evaluate((scroll) => {
      const edge = scroll.getBoundingClientRect().right
      return [...scroll.querySelectorAll('.admin-content *')]
        .filter((item) => item.getBoundingClientRect().right > edge + 1)
        .map((item) => item.className)
    })
    expect(spill).toEqual([])
    const { violations } = await new AxeBuilder({ page }).include('.admin-page').analyze()
    expect(violations.map(({ id, nodes }) => [id, nodes.map((node) => node.html)])).toEqual([])
  })
