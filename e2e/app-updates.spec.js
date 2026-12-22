import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { newDocument } from '../src/storage.js'

async function native(page, options = {}) {
  await page.addInitScript(
    ({ document, options }) => {
      if (options.tabsHidden) document.preferences.tabsVisible = false
      if (options.body) document.notes[0].body = options.body
      window.nativeDocument = document
      window.updateCalls = []
      window.updateOptions = options
      window.updateSavedAtInstall = null
      window.updateDownloadReady = false
      window.__TAURI_INTERNALS__ = {
        metadata: { currentWindow: { label: 'main' }, currentWebview: { label: 'main' } },
        transformCallback: () => 1,
        unregisterCallback: () => {},
        invoke: async (command, args) => {
          if (command.startsWith('plugin:updater|') || command.startsWith('update_'))
            window.updateCalls.push(command)
          if (command === 'read_state') return JSON.stringify(window.nativeDocument)
          if (command === 'write_state') {
            window.updateCalls.push('save')
            if (window.updateOptions.saveFails) throw new Error('disk full')
            window.nativeDocument = JSON.parse(args.contents)
          }
          if (command === 'vault_status') return { path: null, available: false }
          if (command === 'plugin:event|listen') return 1
          if (['image_list', 'take_opened_files'].includes(command)) return []
          if (command === 'update_environment') {
            if (window.updateOptions.store) return 'store'
            return window.updateOptions.development ? 'unsupported' : 'standalone'
          }
          if (command === 'update_open_store' && window.updateOptions.storeFails)
            throw new Error('Store unavailable')
          if (command === 'plugin:updater|check') {
            if (window.updateOptions.holdCheck)
              await new Promise((resolve) => {
                window.finishCheck = resolve
              })
            if (window.updateOptions.checkFails) throw new Error('network unavailable')
            if (window.updateOptions.current) return null
            return { rid: 10, version: '0.2.0', currentVersion: '0.1.0', rawJson: {} }
          }
          if (command === 'plugin:updater|download') {
            args.onEvent.onmessage({
              event: 'Started',
              data: { contentLength: window.updateOptions.unknownSize ? null : 100 },
            })
            args.onEvent.onmessage({ event: 'Progress', data: { chunkLength: 40 } })
            if (window.updateOptions.holdDownload)
              await new Promise((resolve) => {
                window.finishDownload = resolve
              })
            args.onEvent.onmessage({ event: 'Progress', data: { chunkLength: 60 } })
            args.onEvent.onmessage({ event: 'Finished' })
            if (window.updateOptions.holdVerification)
              await new Promise((resolve) => {
                window.finishVerification = resolve
              })
            if (window.updateOptions.invalidSignature) throw new Error('Signature version mismatch')
            window.updateDownloadReady = true
            return 11
          }
          if (command === 'plugin:updater|install') {
            if (!window.updateDownloadReady) throw new Error('Download was not verified')
            window.updateSavedAtInstall = JSON.stringify(window.nativeDocument.notes)
            if (window.updateOptions.installFails) throw new Error('access denied')
            return
          }
          if (command === 'update_restart') {
            if (window.updateOptions.restartFails) throw new Error('restart failed')
          }
          return null
        },
      }
    },
    { document: newDocument(), options },
  )
}
async function check(page) {
  await page.getByRole('button', { name: 'Menu principal', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Verificar atualizações', exact: true }).click()
}
const download = (page) => page.getByRole('button', { name: 'Atualizar', exact: true })
const install = (page) => page.getByRole('button', { name: 'Instalar e reiniciar', exact: true })
const primary = (page) =>
  page.evaluate(() => {
    const probe = document.createElement('button')
    probe.className = 'button primary'
    document.body.append(probe)
    const color = getComputedStyle(probe).backgroundColor
    probe.remove()
    return color
  })
const notice = (page) => page.getByRole('group', { name: 'Atualização do aplicativo' })

for (const width of [390, 1280]) {
  test(`signed updates download in the app and save the latest edits before install at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 })
    await native(page, { holdDownload: true, holdVerification: true })
    await page.goto('/')
    await expect(notice(page)).toContainText('Sloth Note 0.2.0 está disponível.')
    if (width === 1280) {
      await page.getByRole('button', { name: 'Aparência', exact: true }).click()
      await page
        .getByRole('group', { name: 'Tema', exact: true })
        .getByRole('menuitemradio', { name: 'Escuro', exact: true })
        .click()
      await page.keyboard.press('Escape')
    }
    await expect(download(page)).toHaveCSS('background-color', await primary(page))
    if (process.env.CAPTURE_UI && width === 1280)
      await page.screenshot({
        path: 'public/changelog/botao-atualizar.png',
        clip: { x: 900, y: 0, width: 380, height: 46 },
      })
    await download(page).click()
    await expect(page.getByRole('progressbar')).toHaveAttribute('value', '40')
    await expect(page.getByRole('button', { name: 'Baixando 40%', exact: true })).toBeDisabled()
    const glow = await notice(page).evaluate((element) => {
      const style = getComputedStyle(element, '::before')
      return { filter: style.filter, shadow: style.boxShadow, radius: style.borderRadius }
    })
    expect(glow.filter).toBe('none')
    expect(glow.shadow).not.toBe('none')
    expect(glow.radius).toBe('999px')
    await page.getByRole('radio', { name: 'Código', exact: true }).check({ force: true })
    await page.locator('textarea').fill('# Minha nota\n\nÚltima edição durante o download.')
    if (process.env.CAPTURE_UI)
      await page.screenshot({ path: `/tmp/sloth-update-downloading-${width}.png` })
    await page.evaluate(() => window.finishDownload())
    await expect(notice(page)).toContainText('Verificando a assinatura')
    await expect(install(page)).toHaveCount(0)
    await page.evaluate(() => window.finishVerification())
    await expect(install(page)).toBeEnabled()
    expect((await notice(page).boundingBox()).y).toBeLessThan(46)
    await expect(install(page)).toHaveCSS('background-color', await primary(page))
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    expect((await new AxeBuilder({ page }).include('.update-button').analyze()).violations).toEqual(
      [],
    )
    if (process.env.CAPTURE_UI)
      await page.screenshot({ path: `/tmp/sloth-update-ready-${width}.png` })
    await install(page).click()
    await expect
      .poll(() => page.evaluate(() => window.updateCalls.includes('update_restart')))
      .toBe(true)
    const calls = await page.evaluate(() => window.updateCalls)
    expect(calls.lastIndexOf('save')).toBeLessThan(calls.indexOf('plugin:updater|install'))
    expect(calls.indexOf('plugin:updater|install')).toBeLessThan(calls.indexOf('update_restart'))
    expect(await page.evaluate(() => window.updateSavedAtInstall)).toContain(
      'Última edição durante o download.',
    )
    await expect(page.locator('.workspace-layout')).toHaveAttribute('inert', '')
  })
}

test('signature rejection cannot enable installation and download can retry', async ({ page }) => {
  await native(page, { invalidSignature: true })
  await page.goto('/')
  await download(page).click()
  await expect(page.locator('[data-sonner-toast]')).toContainText(
    'Não foi possível baixar ou verificar',
  )
  await expect(install(page)).toHaveCount(0)
  expect(await page.evaluate(() => window.updateCalls.includes('plugin:updater|install'))).toBe(
    false,
  )
  await page.evaluate(() => {
    window.updateOptions.invalidSignature = false
  })
  await download(page).click()
  await expect(install(page)).toBeEnabled()
})

test('save failure keeps editing available and never installs or restarts; retry preserves edits', async ({
  page,
}) => {
  await native(page, { saveFails: true })
  await page.goto('/')
  await download(page).click()
  await expect(install(page)).toBeEnabled()
  await page.getByRole('radio', { name: 'Código', exact: true }).check({ force: true })
  await page.locator('textarea').fill('# Não perder\n\nTrabalho ainda não salvo.')
  // Dismiss the persistent storage warning before using the action beneath it.
  await page.locator('[data-sonner-toast][data-y-position="top"] [data-close-button]').click()
  await install(page).click()
  await expect(
    page.locator('[data-sonner-toast]').filter({ hasText: 'A atualização não foi instalada' }),
  ).toBeVisible()
  expect(await page.evaluate(() => window.updateCalls.includes('plugin:updater|install'))).toBe(
    false,
  )
  expect(await page.evaluate(() => window.updateCalls.includes('update_restart'))).toBe(false)
  await expect(page.locator('.workspace-layout')).not.toHaveAttribute('inert')
  await expect(page.locator('textarea')).toHaveValue(/Trabalho ainda não salvo/)
  await page.evaluate(() => {
    window.updateOptions.saveFails = false
  })
  await install(page).click()
  await expect
    .poll(() => page.evaluate(() => window.updateCalls.includes('update_restart')))
    .toBe(true)
  expect(await page.evaluate(() => window.updateSavedAtInstall)).toContain(
    'Trabalho ainda não salvo',
  )
})

test('installation failure restores editing and allows another download', async ({ page }) => {
  await native(page, { installFails: true })
  await page.goto('/')
  await download(page).click()
  await install(page).click()
  await expect(page.locator('[data-sonner-toast]')).toContainText('Não foi possível instalar')
  await expect(page.locator('.workspace-layout')).not.toHaveAttribute('inert')
  await page.evaluate(() => {
    window.updateOptions.installFails = false
  })
  await download(page).click()
  await install(page).click()
  await expect
    .poll(() => page.evaluate(() => window.updateCalls.includes('update_restart')))
    .toBe(true)
})

test('restart failure can retry without installing again and saves any new edit', async ({
  page,
}) => {
  await native(page, { restartFails: true })
  await page.goto('/')
  await download(page).click()
  await install(page).click()
  await expect(page.locator('[data-sonner-toast]')).toContainText('A atualização foi instalada')
  await page.getByRole('radio', { name: 'Código', exact: true }).check({ force: true })
  await page.locator('textarea').fill('# Mais trabalho\n\nUma edição depois da instalação.')
  await page.evaluate(() => {
    window.updateOptions.restartFails = false
  })
  await page.getByRole('button', { name: 'Reiniciar aplicativo', exact: true }).click()
  await expect
    .poll(() =>
      page.evaluate(() => window.updateCalls.filter((call) => call === 'update_restart').length),
    )
    .toBe(2)
  expect(
    await page.evaluate(
      () => window.updateCalls.filter((call) => call === 'plugin:updater|install').length,
    ),
  ).toBe(1)
  expect(await page.evaluate(() => JSON.stringify(window.nativeDocument.notes))).toContain(
    'Uma edição depois da instalação',
  )
})

test('failed automatic checks stay quiet, and manual checks can retry', async ({ page }) => {
  await native(page, { checkFails: true })
  await page.goto('/')
  await expect(page.locator('.cm-content')).toBeVisible()
  await expect(notice(page)).toHaveCount(0)
  await expect(page.locator('[data-sonner-toast]')).toHaveCount(0)
  await check(page)
  await expect(page.locator('[data-sonner-toast]')).toContainText(
    'Não foi possível verificar atualizações',
  )
  await page.evaluate(() => {
    window.updateOptions.checkFails = false
  })
  await check(page)
  await expect(notice(page)).toBeVisible()
})

test('current version and development mode do not offer an installer', async ({ page }) => {
  await native(page, { current: true })
  await page.goto('/')
  await check(page)
  await expect(page.locator('[data-sonner-toast]')).toContainText(
    'Nenhuma versão estável mais nova',
  )
  await expect(notice(page)).toHaveCount(0)
  await page.evaluate(() => {
    window.updateOptions.development = true
  })
  await check(page)
  await expect(page.locator('[data-sonner-toast]')).toContainText(
    'A atualização automática está disponível no AppImage instalado',
  )
  await expect(notice(page)).toHaveCount(0)
})

test('manual check while startup is pending shares the result', async ({ page }) => {
  await native(page, { holdCheck: true, current: true })
  await page.goto('/')
  await expect.poll(() => page.evaluate(() => typeof window.finishCheck)).toBe('function')
  await check(page)
  await expect(page.locator('[data-sonner-toast]')).toContainText('Verificando atualizações')
  await page.evaluate(() => window.finishCheck())
  await expect(page.locator('[data-sonner-toast]')).toContainText(
    'Nenhuma versão estável mais nova',
  )
  expect(
    await page.evaluate(
      () => window.updateCalls.filter((call) => call === 'plugin:updater|check').length,
    ),
  ).toBe(1)
})

test('Store builds open Store updates only on request and can retry a failed launch', async ({
  page,
}) => {
  await native(page, { store: true, storeFails: true })
  await page.goto('/')
  const calls = () => page.evaluate(() => window.updateCalls)
  await expect.poll(calls).toContain('update_environment')
  expect(await calls()).not.toContain('update_open_store')
  await page.getByRole('button', { name: 'Menu principal', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Configurações', exact: true }).click()
  const settings = page.getByRole('dialog')
  await settings.getByRole('button', { name: 'Sobre', exact: true }).click()
  await settings.getByRole('button', { name: 'Verificar atualizações', exact: true }).click()
  await expect(page.locator('[data-sonner-toast]')).toContainText(
    'Não foi possível abrir a Microsoft Store',
  )
  await page.evaluate(() => {
    window.updateOptions.storeFails = false
  })
  await settings.getByRole('button', { name: 'Verificar atualizações', exact: true }).click()
  await expect(page.locator('[data-sonner-toast]')).toHaveCount(0)
  expect((await calls()).filter((call) => call === 'update_open_store')).toHaveLength(2)
  expect(await calls()).not.toContain('plugin:updater|check')
})

test('web editor does not check native updates', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.cm-content')).toBeVisible()
  await page.getByRole('button', { name: 'Menu principal', exact: true }).click()
  await expect(page.getByRole('menuitem', { name: 'Verificar atualizações' })).toHaveCount(0)
})

test('a minimized desktop window finds updates without downloading until asked', async ({
  page,
}) => {
  await page.clock.install()
  await native(page, { current: true })
  await page.addInitScript(() => {
    Object.defineProperty(document, 'visibilityState', {
      get: () => (window.minimized ? 'hidden' : 'visible'),
    })
    window.minimized = true
  })
  await page.goto('/')
  await expect
    .poll(() => page.evaluate(() => window.updateCalls.filter((c) => c === 'plugin:updater|check')))
    .toHaveLength(1)
  await page.evaluate(() => {
    window.updateOptions.current = false
  })
  await page.clock.fastForward(30 * 60 * 1000 + 1000)
  await expect(download(page)).toBeEnabled()
  await page.evaluate(() => {
    window.minimized = false
    document.dispatchEvent(new Event('visibilitychange'))
    window.dispatchEvent(new Event('focus'))
  })
  expect(await page.evaluate(() => window.updateCalls)).toEqual([
    'update_environment',
    'plugin:updater|check',
    'update_environment',
    'plugin:updater|check',
  ])
  await download(page).click()
  await expect(install(page)).toBeEnabled()
})

test('checking again preserves the verified package and does not download it again', async ({
  page,
}) => {
  await native(page)
  await page.goto('/')
  await download(page).click()
  await expect(install(page)).toBeEnabled()
  await check(page)
  await expect(notice(page)).toContainText('está pronto para instalar')
  await install(page).click()
  await expect
    .poll(() => page.evaluate(() => window.updateCalls.includes('update_restart')))
    .toBe(true)
  expect(
    await page.evaluate(
      () => window.updateCalls.filter((call) => call === 'plugin:updater|download').length,
    ),
  ).toBe(1)
})

test('download without a reported size remains indeterminate and can finish', async ({ page }) => {
  await native(page, { unknownSize: true, holdDownload: true })
  await page.goto('/')
  await download(page).click()
  await expect(notice(page)).toContainText('Baixando')
  await expect(page.getByRole('progressbar')).toHaveCount(0)
  await page.evaluate(() => window.finishDownload())
  await expect(install(page)).toBeEnabled()
})

test('clicking update triggers a non-blocking prismatic wave and cleans up after finishing', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await native(page, { holdDownload: true })
  await page.goto('/')
  await download(page).click()
  await expect(page.locator('html')).toHaveAttribute('data-update-wave', 'download-inward')
  await expect(page.locator('.update-wave-canvas')).toHaveCSS('pointer-events', 'none')
  // User can keep interacting while the wave runs.
  await page.getByRole('radio', { name: 'Código', exact: true }).check({ force: true })
  await page.locator('textarea').fill('# Onda ativa\n\nEditando normalmente.')
  await expect(page.locator('html')).not.toHaveAttribute('data-update-wave', { timeout: 6500 })
  await page.evaluate(() => window.finishDownload())
  await expect(install(page)).toBeEnabled()
})

test('note actions remain clickable with hidden tabs and in focus mode', async ({ page }) => {
  await native(page, { current: true, tabsHidden: true })
  await page.goto('/')
  await expect(page.locator('.app')).toHaveAttribute('data-tabs-hidden', '')
  const actions = page.getByRole('button', { name: 'Ações da nota', exact: true })
  await actions.click()
  await expect(actions).toHaveAttribute('aria-expanded', 'true')
  await actions.click()

  await page.getByRole('button', { name: 'Aparência', exact: true }).click()
  await page.getByRole('menuitemcheckbox', { name: /Modo simples/ }).click()
  const library = page.locator('.sidebar-toggle')
  await library.click()
  await expect(library).toHaveAttribute('aria-expanded', 'true')
  await actions.click()
  await expect(actions).toHaveAttribute('aria-expanded', 'true')
  await expect(page.locator('.app')).toHaveClass(/focus-mode/)
})

test('About shows progress before an immediate development notice', async ({ page }) => {
  await native(page, { development: true })
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/')
  await page.getByRole('button', { name: 'Menu principal', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Configurações', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Sobre', exact: true }).click()
  const button = page.locator('.about-update-check')
  const notice = page.locator('[data-sonner-toast]')
  await button.click()
  await expect(button).toBeDisabled()
  await expect(button).toHaveAccessibleName('Verificando…')
  await expect(button.locator('svg')).toHaveCSS('animation-name', 'spin')
  await expect(notice).toHaveCount(0)
  await expect(notice).toContainText('A atualização automática está disponível')
  await expect(button).toBeEnabled()
})

for (const width of [390, 1280]) {
  test(`window controls stay accessible after scrolling with hidden tabs at ${width}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 720 })
    const items = Array.from({ length: 90 }, (_, i) => `- Produto ${101 + i} \`Em revisão\``)
    await native(page, {
      current: true,
      tabsHidden: true,
      body: '# Estoque\n\n' + items.join('\n'),
    })
    await page.goto('/')
    await expect(page.locator('.app')).toHaveAttribute('data-tabs-hidden', '')
    await expect(page.locator('.cm-line', { hasText: 'Produto 101' })).toBeVisible()
    await page.mouse.move(width * 0.65, 400)
    await page.mouse.wheel(0, 550)
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(400)
    await expect(page.locator('.app-header')).toBeInViewport({ ratio: 1 })
    for (const selector of [
      '.menu-trigger',
      '.window-minimize',
      '.window-toggleMaximize',
      '.window-close',
    ]) {
      const button = page.locator(selector)
      await expect(button).toBeInViewport({ ratio: 1 })
      await button.click({ trial: true })
    }
  })
}
