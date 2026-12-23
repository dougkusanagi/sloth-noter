import { signUp } from '../src/sync/account.js'
import { createSpaceSyncClient, createSpacesClient } from '../src/sync/spaces.js'
import { publishSharedNote } from '../src/sync/shared-notes.js'
import { createServer, memoryDirectory } from '../server/accounts.js'
import { memoryStore } from '../server/memory-store.js'
import { memorySpaces } from '../server/spaces.js'

const SERVER = 'https://sync.example.test'
const INVITE = 'AAAA-BBBB-CCCC-DDDD'
const base64 = (bytes) => Buffer.from(bytes).toString('base64')

/** Signs the page in to an in-memory server that already has one space with notes. */
export async function openWithSpace(page, { spaceName = 'Projeto Casa', notes, images = {} }) {
  const directory = memoryDirectory()
  await directory.addInvite(INVITE)
  const stores = new Map()
  const storeFor = (id) => stores.get(id) ?? stores.set(id, memoryStore()).get(id)
  const api = createServer({
    directory,
    spaces: memorySpaces(directory),
    storeFor,
    spaceStoreFor: (id) => storeFor('space:' + id),
  })
  const fetch = (url, init) => api(new Request(url, init))
  const auth = { server: SERVER, fetch, email: 'ana@example.com', name: 'Ana' }
  const session = await signUp({ ...auth, password: 'senha forte 123', invite: INVITE })
  const spaces = createSpacesClient({ server: SERVER, token: session.token, fetch })
  const { id: spaceId } = await spaces.createSpace({
    name: spaceName,
    ownerPublicKey: session.publicKey,
  })
  const space = await spaces.getSpace(spaceId)
  const context = {
    client: createSpaceSyncClient({ server: SERVER, token: session.token, spaceId, fetch }),
    ...(await spaces.keyContext(spaceId, space.wrappedSpaceKey, session.privateKey)),
    space,
  }
  for (const note of notes)
    await publishSharedNote({ ...context, note, readImage: (name) => images[name] })
  await page.context().route(`${SERVER}/**`, async (route) => {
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
  await page.addInitScript(
    (saved) => {
      window.SlothSecrets = {
        get: () => saved,
        set: (_, value) => ((saved = value), 'ok'),
        delete: () => ((saved = ''), 'ok'),
      }
    },
    JSON.stringify({
      server: SERVER,
      email: auth.email,
      name: auth.name,
      token: session.token,
      key: base64(session.key),
      publicKey: session.publicKey,
      privateKey: base64(session.privateKey),
    }),
  )
  return { context, server: SERVER }
}
