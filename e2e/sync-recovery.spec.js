import { test, expect } from '@playwright/test'
import { signUp } from '../src/sync/account.js'
import { createClient } from '../src/sync/client.js'
import { decryptNote } from '../src/sync/crypto.js'
import { createServer, memoryDirectory } from '../server/accounts.js'
import { memoryStore } from '../server/memory-store.js'

const SERVER = 'https://sync.example.test'
const INVITE = 'AAAA-BBBB-CCCC-DDDD'

/** A page already signed in; `net` decides what happens to each request. */
async function signedIn(page, net) {
  const directory = memoryDirectory()
  await directory.addInvite(INVITE)
  const store = memoryStore()
  const api = createServer({ directory, storeFor: () => store })
  const fetch = (url, init) => api(new Request(url, init))
  const auth = { server: SERVER, email: 'ana@example.com', name: 'Ana' }
  const { token, key } = await signUp({
    ...auth,
    password: 'senha forte 123',
    invite: INVITE,
    fetch,
  })
  await page.route(`${SERVER}/**`, async (route) => {
    const request = route.request()
    if (net.offline) return route.abort()
    await net.hold
    const response = await fetch(request.url(), {
      method: request.method(),
      headers: request.headers(),
      body: ['GET', 'HEAD', 'OPTIONS'].includes(request.method())
        ? undefined
        : request.postDataBuffer(),
    })
    await route.fulfill({
      status: response.status,
      headers: Object.fromEntries(response.headers),
      body: Buffer.from(await response.arrayBuffer()),
    })
  })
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
  const client = createClient({ server: SERVER, token, fetch })
  return async () => {
    const { changes } = await client.changes(null)
    const bodies = []
    for (const { id, deleted } of changes)
      if (!deleted)
        bodies.push((await decryptNote(key, id, (await client.getNote(id)).envelope)).body)
    return bodies.join('\n')
  }
}

async function type(page, text) {
  await page.locator('.cm-content').first().focus()
  await page.keyboard.press('Control+End')
  await page.keyboard.type(text)
}

test('an edit made while a sync is running is sent as soon as it ends', async ({ page }) => {
  const net = {}
  const remote = await signedIn(page, net)
  await expect.poll(remote).toContain('Rascunho')

  const check = () => document.dispatchEvent(new Event('visibilitychange'))
  // The check after a push still advances the cursor and saves; the next one changes nothing.
  const settled = page.waitForResponse(`${SERVER}/v1/changes*`)
  await page.evaluate(check)
  await settled
  await page.waitForTimeout(4000)

  let release
  net.hold = new Promise((resolve) => (release = resolve))
  const waiting = page.waitForRequest(`${SERVER}/v1/changes*`)
  await page.evaluate(check)
  await waiting
  await type(page, ' segunda')
  // The timer of the edit fires while that check still waits for the server.
  await page.waitForTimeout(5000)
  release()
  await expect.poll(remote, { timeout: 5000 }).toContain('segunda')
})

test('coming back online sends the pending edit without waiting for the next check', async ({
  page,
}) => {
  const net = {}
  const remote = await signedIn(page, net)
  await expect.poll(remote).toContain('Rascunho')
  net.offline = true
  const failed = page.waitForEvent('requestfailed')
  await type(page, ' escrito sem rede')
  await failed
  expect(await remote()).not.toContain('sem rede')
  net.offline = false
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
  await expect.poll(remote, { timeout: 5000 }).toContain('escrito sem rede')
})
