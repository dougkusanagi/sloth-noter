import { expect, test } from '@playwright/test'

test('Android checks in foreground and offers the APK without downloading automatically', async ({
  page,
}) => {
  await page.clock.install()
  await page.addInitScript(() => {
    window.apkDownloads = []
    window.SlothUpdater = {
      downloadAndInstall: (url) => window.apkDownloads.push(url),
    }
    Object.defineProperty(document, 'visibilityState', {
      get: () => (window.backgrounded ? 'hidden' : 'visible'),
    })
  })
  const apk = 'https://example.invalid/sloth-note-9.0.0-android-arm64.apk'
  let checks = 0
  await page.route(
    'https://api.github.com/repos/dougkusanagi/sloth-noter/releases/latest',
    (route) =>
      route.fulfill({
        json:
          ++checks === 1
            ? { tag_name: 'v0.1.0', assets: [] }
            : {
                tag_name: 'v9.0.0',
                assets: [{ name: 'sloth-note-android-arm64.apk', browser_download_url: apk }],
              },
      }),
  )
  await page.goto('/?platform=mobile')
  await expect.poll(() => checks).toBe(1)
  await page.evaluate(() => {
    window.backgrounded = true
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await page.clock.fastForward(30 * 60 * 1000 + 1000)
  expect(checks).toBe(1)
  await page.evaluate(() => {
    window.backgrounded = false
    document.dispatchEvent(new Event('visibilitychange'))
    window.dispatchEvent(new Event('focus'))
  })
  await expect.poll(() => checks).toBe(2)
  await expect(page.locator('.mobile-update-dot')).toBeVisible()
  await page.getByRole('button', { name: 'Mais opções' }).tap()
  await page.getByRole('button', { name: 'Configurações', exact: true }).tap()
  await page.getByRole('button', { name: /^Sobre/ }).tap()
  const install = page.getByRole('button', { name: 'Baixar e instalar 9.0.0' })
  const recheck = page.getByRole('button', { name: 'Procurar atualizações', exact: true })
  await expect(install).toBeEnabled()
  await expect(recheck).toBeEnabled()
  expect(await page.evaluate(() => window.apkDownloads)).toEqual([])
  await install.tap()
  expect(await page.evaluate(() => window.apkDownloads)).toEqual([apk])
})
