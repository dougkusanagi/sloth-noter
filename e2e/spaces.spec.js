import { test, expect, devices } from '@playwright/test'
import { signUp } from '../src/sync/account.js'
import { createSpacesClient } from '../src/sync/spaces.js'
import { createServer, memoryDirectory } from '../server/accounts.js'
import { memoryStore } from '../server/memory-store.js'
import { memorySpaces } from '../server/spaces.js'

const SERVER = 'https://sync.example.test'
const INVITE_ANA = 'AAAA-BBBB-CCCC-DDDD'
const INVITE_BRUNO = 'EEEE-FFFF-GGGG-HHHH'
const PASSWORD = 'senha forte 123'

async function serve(context, api) {
  await context.route(`${SERVER}/**`, async (route) => {
    const request = route.request()
    const response = await api(
      new Request(request.url(), {
        method: request.method(),
        headers: request.headers(),
        body: ['GET', 'HEAD', 'OPTIONS'].includes(request.method())
          ? undefined
          : request.postDataBuffer(),
      }),
    )
    await route.fulfill({
      status: response.status,
      headers: Object.fromEntries(response.headers),
      body: Buffer.from(await response.arrayBuffer()),
    })
  })
}

const fakeVault = () => {
  const values = new Map()
  window.SlothSecrets = {
    get: (name) => values.get(name) ?? '',
    set: (name, value) => (values.set(name, value), 'ok'),
    delete: (name) => (values.delete(name), 'ok'),
  }
}

async function createSpacesServer() {
  const directory = memoryDirectory()
  await directory.addInvite(INVITE_ANA)
  await directory.addInvite(INVITE_BRUNO)
  const spaces = memorySpaces(directory)
  const accountStores = new Map()
  const spaceStores = new Map()
  const getOrCreate = (map, id) => {
    if (!map.has(id)) map.set(id, memoryStore())
    return map.get(id)
  }
  return createServer({
    directory,
    spaces,
    storeFor: (id) => getOrCreate(accountStores, id),
    spaceStoreFor: (id) => getOrCreate(spaceStores, id),
  })
}

test('two accounts create a shared space, invite, accept on mobile, change role, remove and delete', async ({
  browser,
}) => {
  // The whole journey of two people: 11 s alone and over 20 s beside the other tests.
  test.setTimeout(60_000)
  const api = await createSpacesServer()

  // 1. Desktop (Ana) signs up
  const desktopContext = await browser.newContext()
  await desktopContext.addInitScript(fakeVault)
  await serve(desktopContext, api)
  const desktop = await desktopContext.newPage()
  await desktop.goto('/')
  // The shortcut only exists once the app is mounted.
  await expect(desktop.locator('.cm-content').first()).toBeVisible()
  await desktop.keyboard.press('Control+,')
  const desktopDialog = desktop.getByRole('dialog', { name: 'Configurações' })
  await desktopDialog.getByRole('button', { name: 'Conta e sincronização' }).click()
  await desktopDialog.getByText('Avançado: outro servidor').click()
  await desktopDialog.getByLabel('Endereço do servidor').fill(SERVER)
  await desktopDialog.getByLabel('Nome').fill('Ana')
  await desktopDialog.getByLabel('E-mail').fill('ana@example.com')
  await desktopDialog.getByLabel('Senha', { exact: true }).fill(PASSWORD)
  await desktopDialog.getByLabel('Confirme a senha').fill(PASSWORD)
  await desktopDialog.getByLabel('Código de convite').fill(INVITE_ANA)
  await desktopDialog.getByRole('button', { name: 'Criar conta' }).click()
  await expect(desktopDialog.getByRole('button', { name: 'Continuar' })).toBeVisible({
    timeout: 15000,
  })
  await desktopDialog.getByRole('button', { name: 'Continuar' }).click()
  await desktopDialog.getByRole('button', { name: 'Sincronizar', exact: true }).click()
  await expect(desktopDialog.getByRole('button', { name: 'Sincronizar agora' })).toBeVisible({
    timeout: 15000,
  })

  await expect(desktopDialog.locator('.sync-device-badge')).toHaveText('Este dispositivo')
  // 2. Mobile (Bruno) signs up
  const mobileContext = await browser.newContext({ ...devices['Pixel 7'] })
  await mobileContext.addInitScript(fakeVault)
  await serve(mobileContext, api)
  const mobile = await mobileContext.newPage()
  await mobile.goto('/?platform=mobile')
  await mobile.bringToFront()
  await mobile.getByRole('button', { name: 'Mais opções' }).click()
  await mobile.getByRole('button', { name: 'Configurações' }).click()
  await expect(mobile.getByRole('heading', { name: 'Configurações' })).toBeVisible({
    timeout: 10000,
  })
  await mobile.getByRole('button', { name: /Conta e sincronização/ }).click()
  await expect(mobile.getByText('Avançado: outro servidor')).toBeVisible({ timeout: 10000 })
  await mobile.getByText('Avançado: outro servidor').click()
  await mobile.getByLabel('Endereço do servidor').fill(SERVER)
  await mobile.getByLabel('Nome').fill('Bruno')
  await mobile.getByLabel('E-mail').fill('bruno@example.com')
  await mobile.getByLabel('Senha', { exact: true }).fill(PASSWORD)
  await mobile.getByLabel('Confirme a senha').fill(PASSWORD)
  await mobile.getByLabel('Código de convite').fill(INVITE_BRUNO)
  await mobile.getByRole('button', { name: 'Criar conta' }).tap()
  await expect(mobile.getByRole('button', { name: 'Continuar' })).toBeVisible({
    timeout: 15000,
  })
  await mobile.getByRole('button', { name: 'Continuar' }).tap()
  await mobile.getByRole('button', { name: 'Sincronizar', exact: true }).tap()
  await expect(mobile.getByRole('button', { name: 'Sincronizar agora' })).toBeVisible({
    timeout: 15000,
  })

  // 3. Ana creates a shared space and invites Bruno as editor
  await desktop.bringToFront()
  await desktopDialog.getByRole('button', { name: /Espaços/ }).click()
  await desktopDialog.getByLabel('Nome do novo espaço').fill('Projeto Casa')
  await desktopDialog.getByRole('button', { name: 'Criar espaço' }).click()
  await expect(desktopDialog.getByText('Projeto Casa')).toBeVisible({ timeout: 10000 })

  await desktopDialog.getByRole('button', { name: 'Gerenciar' }).click()
  await desktopDialog.getByLabel('E-mail da conta').fill('bruno@example.com')
  await desktopDialog.getByRole('button', { name: 'Convidar' }).click()
  await expect(desktopDialog.getByText('bruno@example.com')).toBeVisible({ timeout: 10000 })

  // 4. Bruno accepts the invite on mobile
  await mobile.bringToFront()
  await mobile.getByRole('button', { name: 'Atualizar', exact: true }).click()
  await expect(mobile.getByText('Projeto Casa')).toBeVisible({ timeout: 10000 })
  await mobile.getByRole('button', { name: 'Aceitar' }).click()
  await expect(mobile.getByRole('button', { name: 'Gerenciar' })).toBeVisible({ timeout: 10000 })

  // The personal note stays accessible after a failed upload.
  await desktop.bringToFront()
  await desktopDialog.locator('.settings-head').getByRole('button', { name: 'Fechar' }).click()
  await expect(desktopDialog).toHaveCount(0)
  await desktop.keyboard.press('Control+t')
  const editor = desktop.locator('.cm-content').first()
  await editor.focus()
  await desktop.keyboard.press('Control+a')
  await desktop.keyboard.insertText('# Lista de materiais\n\nComprar tinta azul')
  await desktop.getByRole('button', { name: 'Ações da nota' }).click()
  await desktop.getByRole('menuitem', { name: 'Mover para um espaço' }).click()
  const move = desktop.getByRole('dialog', { name: 'Mover para um espaço' })
  await move.getByLabel('Espaços').selectOption({ label: 'Projeto Casa' })
  const capture = process.env.SLOTH_SPACE_CAPTURE
  if (capture) {
    await desktop.screenshot({ path: capture + '-after-1280.png' })
    await desktop.setViewportSize({ width: 390, height: 844 })
    await expect(move.getByRole('button', { name: 'Mover para um espaço' })).toBeVisible()
    expect(await move.evaluate((dialog) => dialog.scrollWidth <= dialog.clientWidth)).toBe(true)
    await desktop.screenshot({ path: capture + '-after-390.png' })
    await desktop.setViewportSize({ width: 1280, height: 720 })
  }
  const uploadPattern = SERVER + '/v1/spaces/*/notes/*'
  await desktopContext.route(uploadPattern, async (route) => {
    if (route.request().method() === 'PUT') await route.abort()
    else await route.fallback()
  })
  const submit = move.getByRole('button', { name: 'Mover para um espaço' })
  await submit.click()
  await expect(move.getByRole('alert')).toContainText('Sem conexão')
  await expect(editor).toContainText('Comprar tinta azul')
  await desktopContext.unroute(uploadPattern)

  await submit.click()
  await expect(move).toHaveCount(0)
  await expect(desktop.getByText('Nota movida para Projeto Casa.', { exact: false })).toBeVisible()
  await expect(editor).not.toContainText('Comprar tinta azul')

  const sidebar = desktop.getByRole('region', { name: 'Espaços compartilhados' })
  const sharedNote = sidebar.getByRole('button', { name: 'Lista de materiais', exact: true })
  await expect(sharedNote).toBeVisible()
  const folder = sidebar.locator('summary')
  await folder.click()
  await desktop.route(SERVER + '/**', (route) => route.abort(), { times: 1 })
  await folder.click()
  await expect(sidebar.getByRole('alert')).toBeVisible()
  await sidebar.getByRole('button', { name: 'Tentar novamente' }).click()
  await expect(sharedNote).toBeVisible()
  if (process.env.SLOTH_SIDEBAR_CAPTURE) {
    await sidebar.scrollIntoViewIfNeeded()
    await desktop.screenshot({ path: process.env.TEMP + '/sloth-sidebar-after-1280.png' })
    await desktop.setViewportSize({ width: 390, height: 844 })
    await sharedNote.click({ trial: true })
    await desktop.screenshot({ path: process.env.TEMP + '/sloth-sidebar-after-390.png' })
    await desktop.setViewportSize({ width: 1280, height: 720 })
  }
  await sharedNote.click()
  // The owner edits directly: no separate edit mode, only Reading is read-only.
  const sharedReader = desktop.locator('.editor-pane-primary .visual-editor')
  await expect(desktop.getByRole('dialog')).toHaveCount(0)
  await expect(sharedReader.getByText('Comprar tinta azul')).toBeVisible()
  await expect(sharedReader).not.toHaveClass(/read-only/)
  await desktop.getByRole('radio', { name: 'Código', exact: true }).check({ force: true })
  await expect(desktop.locator('.editor-pane-primary textarea')).toHaveValue(/Comprar tinta azul/)
  await expect(desktop.locator('.editor-pane-primary textarea')).toBeEditable()
  await desktop.getByRole('radio', { name: 'Leitura', exact: true }).check({ force: true })
  await expect(sharedReader).toHaveClass(/read-only/)
  await desktop.getByRole('radio', { name: 'Padrão', exact: true }).check({ force: true })
  await desktop.getByRole('button', { name: 'Rascunho.md', exact: true }).first().click()
  await expect(editor).not.toContainText('Comprar tinta azul')
  await desktop.locator('.tab').filter({ hasText: 'Lista de materiais' }).click()
  await expect(sharedReader.getByText('Comprar tinta azul')).toBeVisible()
  // Without tabs, the floating window header must not cover the note menu.
  const tabsSwitch = desktopDialog.getByRole('switch', { name: 'Mostrar abas', exact: false })
  await desktop.keyboard.press('Control+,')
  await tabsSwitch.uncheck()
  await desktop.keyboard.press('Escape')
  const noteMenu = desktop.getByRole('button', { name: 'Ações da nota' })
  const box = await noteMenu.boundingBox()
  expect(
    await desktop.evaluate(
      ([x, y]) => Boolean(document.elementFromPoint(x, y)?.closest('.note-header')),
      [box.x + box.width / 2, box.y + 2],
    ),
  ).toBe(true)
  await desktop.keyboard.press('Control+w')
  await expect(sharedReader).not.toContainText('Comprar tinta azul')
  await desktop.keyboard.press('Control+,')
  await tabsSwitch.check()
  await desktop.keyboard.press('Escape')

  await mobile.bringToFront()
  await mobile.getByRole('button', { name: 'Gerenciar' }).click()
  await mobile.getByRole('button', { name: 'Mostrar notas' }).click()
  await mobile.getByRole('button', { name: 'Lista de materiais' }).click()
  await expect(mobile.getByText('Comprar tinta azul')).toBeVisible()
  if (capture) {
    await mobile.getByText('Comprar tinta azul').scrollIntoViewIfNeeded()
    expect(await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    )
    await mobile.screenshot({ path: capture + '-after-mobile.png' })
  }
  await expect(mobile.getByRole('dialog')).toHaveCount(0)
  await mobile.getByRole('button', { name: 'Voltar', exact: true }).click()
  await expect(mobile.getByRole('button', { name: 'Gerenciar' })).toBeVisible()

  await mobile.getByRole('navigation').getByRole('button', { name: 'Notas' }).tap()
  const mobileFolder = mobile.getByRole('region', { name: 'Espaços compartilhados' })
  await mobileFolder.getByRole('button', { name: 'Lista de materiais', exact: true }).tap()
  await expect(mobile.locator('.shared-body .visual-editor')).toContainText('Comprar tinta azul')
  await expect(mobile.locator('.shared-status')).toContainText('Projeto Casa')
  await mobile.getByRole('button', { name: 'Voltar', exact: true }).tap()
  await expect(
    mobileFolder.getByRole('button', { name: 'Lista de materiais', exact: true }),
  ).toBeVisible()
  await mobile.getByRole('button', { name: 'Mais opções' }).tap()
  await mobile.getByRole('button', { name: 'Configurações' }).tap()
  await mobile.getByRole('button', { name: /Conta e sincronização/ }).tap()
  await expect(mobile.getByRole('button', { name: 'Gerenciar' })).toBeVisible()

  await desktop.bringToFront()
  await desktop.keyboard.press('Control+,')
  await desktopDialog.getByRole('button', { name: /Espaços/ }).click()
  await desktopDialog.getByRole('button', { name: 'Gerenciar' }).click()
  await desktopDialog.getByRole('button', { name: 'Mostrar notas' }).click()
  await desktopDialog.getByRole('button', { name: 'Lista de materiais' }).click()
  await expect(desktopDialog).toHaveCount(0)
  await expect(sharedReader.getByText('Comprar tinta azul')).toBeVisible()
  await noteMenu.click()
  await desktop.getByRole('menuitem', { name: 'Permissões' }).click()
  const access = desktop.locator('.shared-access select')
  await expect(access).toHaveValue('editor')

  await access.selectOption('viewer')
  await expect(access).toHaveValue('viewer')
  await mobile.bringToFront()
  await mobile.getByRole('navigation').getByRole('button', { name: 'Notas' }).tap()
  await mobileFolder.getByRole('button', { name: 'Lista de materiais', exact: true }).tap()
  await expect(mobile.locator('.shared-status small')).toBeVisible()
  await expect(mobile.locator('.mobile-reading-wrap')).toContainText('Comprar tinta azul')
  await expect(mobile.locator('.shared-body .visual-editor')).toHaveCount(0)

  await desktop.bringToFront()
  await access.selectOption('editor')
  await expect(access).toHaveValue('editor')
  await desktop.keyboard.press('Escape')
  await expect(access).toHaveCount(0)
  // Ana's edit cannot reach the server, so it stays as a draft of the old revision.
  await desktop.route(SERVER + '/**', (route) => route.abort())
  await desktop.getByRole('radio', { name: 'Código', exact: true }).check({ force: true })
  const desktopSource = desktop.locator('.editor-pane-primary textarea')
  await desktopSource.fill('Outra alteração')
  await expect(desktop.locator('.shared-alert')).toBeVisible()
  const refreshMobile = async () => {
    await mobile.getByRole('button', { name: /^Ações de / }).tap()
    await mobile.getByRole('menuitem', { name: 'Atualizar nota' }).tap()
  }
  await mobile.bringToFront()
  await refreshMobile()
  const mobileEditor = mobile.locator('.shared-body .cm-content')
  await expect(mobileEditor).toContainText('Comprar tinta azul')
  await mobileEditor.getByText('azul').click()
  await mobile.keyboard.press('Control+a')
  await mobile.keyboard.type('Comprar tinta verde')
  await expect(mobile.locator('.shared-save-state')).toHaveText('Salvo no espaço')
  await refreshMobile()
  await expect(mobileEditor).toContainText('Comprar tinta verde')
  await mobile.getByRole('button', { name: 'Voltar', exact: true }).tap()
  await mobile.getByRole('button', { name: 'Mais opções' }).tap()
  await mobile.getByRole('button', { name: 'Configurações' }).tap()
  await mobile.getByRole('button', { name: /Conta e sincronização/ }).tap()
  await expect(mobile.getByRole('button', { name: 'Gerenciar' })).toBeVisible()
  // Back online, the old revision no longer matches: nothing is overwritten.
  await desktop.bringToFront()
  await desktop.unroute(SERVER + '/**')
  await desktop.locator('.shared-alert').getByRole('button', { name: 'Tentar novamente' }).click()
  await expect(desktop.locator('.shared-alert')).toContainText('mudou em outro aparelho')
  await expect(desktopSource).toHaveValue('# Outra alteração')
  await expect(desktopSource).not.toBeEditable()
  await desktop.getByRole('button', { name: 'Abrir versão atual' }).click()
  await desktop.getByRole('dialog').getByRole('button').first().click()
  await expect(desktopSource).toHaveValue(/Comprar tinta verde/)
  await expect(desktopSource).toBeEditable()
  await desktop.getByRole('radio', { name: 'Padrão', exact: true }).check({ force: true })
  await expect(sharedReader).toContainText('Comprar tinta verde')
  await desktop.keyboard.press('Control+w')
  await expect(sharedReader).not.toContainText('Comprar tinta verde')
  await desktop.keyboard.press('Control+,')
  await desktopDialog.getByRole('button', { name: /Espaços/ }).click()

  // 5. Ana sees Bruno, changes role to viewer, then removes him (key rotation)
  await desktop.bringToFront()
  await desktopDialog.getByRole('button', { name: 'Gerenciar' }).click()
  const memberRow = desktopDialog.locator('.space-member-row', { hasText: 'bruno@example.com' })
  await expect(memberRow).toBeVisible({ timeout: 10000 })
  await memberRow.getByText('Leitor').click()
  await expect(memberRow.getByRole('radio', { name: 'Leitor' })).toBeChecked({ timeout: 10000 })

  await memberRow.getByRole('button', { name: 'Remover membro' }).click()
  await expect(desktopDialog.getByText('bruno@example.com')).toHaveCount(0, { timeout: 10000 })

  // 6. Bruno refreshes and no longer sees the space
  await mobile.bringToFront()
  await mobile
    .locator('.spaces-header')
    .getByRole('button', { name: 'Atualizar', exact: true })
    .click()
  await expect(mobile.getByText('Projeto Casa')).toHaveCount(0, { timeout: 10000 })

  // 7. Ana deletes the space
  await desktop.bringToFront()
  await desktopDialog.getByRole('button', { name: 'Excluir espaço' }).click()
  await expect(desktopDialog.getByText('Projeto Casa')).toHaveCount(0, { timeout: 10000 })

  await desktopContext.close()
  await mobileContext.close()
})

test('shared folder reloads after activating a device without space keys', async ({ page }) => {
  const api = await createSpacesServer()
  const fetch = (url, init) => api(new Request(url, init))
  const auth = { server: SERVER, fetch, email: 'ana@example.com', name: 'Ana' }
  const { token, key, publicKey } = await signUp({
    ...auth,
    password: PASSWORD,
    invite: INVITE_ANA,
  })
  await createSpacesClient({ server: SERVER, token, fetch }).createSpace({
    name: 'Projeto Casa',
    ownerPublicKey: publicKey,
  })
  await serve(page.context(), api)
  await page.addInitScript(
    (saved) => {
      window.SlothSecrets = {
        get: () => saved,
        set: (_, value) => ((saved = value), 'ok'),
        delete: () => ((saved = ''), 'ok'),
      }
    },
    JSON.stringify({ ...auth, token, key: Buffer.from(key).toString('base64') }),
  )
  await page.goto('/')
  const sidebar = page.locator('.shared-sidebar')
  await sidebar.locator('summary').click()
  await expect(sidebar.getByRole('alert')).toContainText('Configurações → Espaços')
  await page.keyboard.press('Control+,')
  const dialog = page.getByRole('dialog', { name: 'Configurações' })
  await dialog.getByRole('button', { name: /Espaços/ }).click()
  await dialog.getByLabel('Senha da conta').fill(PASSWORD)
  await dialog.getByRole('button', { name: 'Ativar espaços' }).click()
  await expect(dialog.getByLabel('Senha da conta')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(sidebar.locator('summary .count')).toHaveText('0')
})
