import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer, memoryDirectory } from '../server/accounts.js'
import { memoryStore } from '../server/memory-store.js'
import { memorySpaces } from '../server/spaces.js'
import { signIn, signUp } from './sync/account.js'
import {
  generateAccountKeyPair,
  generateKeyBytes,
  unwrapSpaceKey,
  wrapSpaceKey,
} from './sync/crypto.js'
import { emptyState, runSync } from './sync/engine.js'
import { resolveImage } from './images.js'
import {
  listSharedNotes,
  publishSharedNote,
  readSharedNote,
  saveSharedNote,
} from './sync/shared-notes.js'
import { createSpaceSyncClient, createSpacesClient } from './sync/spaces.js'

const labels = { conflict: 'Conflito', end: 'Fim', ours: 'Este', theirs: 'Outro' }

test('ECDH P-256 wraps and unwraps a 256-bit space key and rejects wrong private key', async () => {
  const alice = await generateAccountKeyPair()
  const bob = await generateAccountKeyPair()
  const spaceKey = generateKeyBytes()

  const wrapped = await wrapSpaceKey(spaceKey, bob.publicKeyJwk)
  const unwrapped = await unwrapSpaceKey(wrapped, bob.privateKeyPkcs8)
  assert.deepEqual(unwrapped, spaceKey)

  await assert.rejects(() => unwrapSpaceKey(wrapped, alice.privateKeyPkcs8))
})

test('two accounts share a space E2EE, sync notes, enforce viewer read-only, and rotate key on removal', async () => {
  const directory = memoryDirectory()
  const spaces = memorySpaces(directory)
  const accountStores = new Map()
  const spaceStores = new Map()
  const getOrCreate = (map, id) => {
    if (!map.has(id)) map.set(id, memoryStore())
    return map.get(id)
  }
  const handler = createServer({
    directory,
    spaces,
    storeFor: (id) => getOrCreate(accountStores, id),
    spaceStoreFor: (id) => getOrCreate(spaceStores, id),
  })
  const fakeFetch = (url, init) => handler(new Request(url, init))
  const server = 'https://sync.example'

  await directory.addInvite('INV-ALICE-01')
  await directory.addInvite('INV-BOB-0002')
  await directory.addInvite('INV-CAROL-03')

  const alice = await signUp({
    server,
    name: 'Alice',
    email: 'alice@example.com',
    password: 'password123',
    invite: 'INV-ALICE-01',
    fetch: fakeFetch,
    iterations: 1000,
  })
  const bob = await signUp({
    server,
    name: 'Bob',
    email: 'bob@example.com',
    password: 'password123',
    invite: 'INV-BOB-0002',
    fetch: fakeFetch,
    iterations: 1000,
  })
  const carol = await signUp({
    server,
    name: 'Carol',
    email: 'carol@example.com',
    password: 'password123',
    invite: 'INV-CAROL-03',
    fetch: fakeFetch,
    iterations: 1000,
  })

  // Re-login retrieves the same key pair
  const aliceRelogin = await signIn({
    server,
    email: 'alice@example.com',
    password: 'password123',
    fetch: fakeFetch,
    iterations: 1000,
  })
  assert.equal(aliceRelogin.publicKey, alice.publicKey)
  assert.deepEqual(aliceRelogin.privateKey, alice.privateKey)

  const aliceSpaces = createSpacesClient({ server, token: alice.token, fetch: fakeFetch })
  const bobSpaces = createSpacesClient({ server, token: bob.token, fetch: fakeFetch })
  const carolSpaces = createSpacesClient({ server, token: carol.token, fetch: fakeFetch })

  // Alice creates a shared space
  const space = await aliceSpaces.createSpace({
    name: 'Notas da Família',
    ownerPublicKey: alice.publicKey,
  })
  assert.equal(space.name, 'Notas da Família')

  // Alice invites Bob as editor and Carol as viewer
  await aliceSpaces.inviteMember({
    spaceId: space.id,
    email: 'bob@example.com',
    role: 'editor',
    spaceKey: space.spaceKey,
  })
  await aliceSpaces.inviteMember({
    spaceId: space.id,
    email: 'carol@example.com',
    role: 'viewer',
    spaceKey: space.spaceKey,
  })

  // Bob and Carol accept
  const [bobInv] = await bobSpaces.listInvites()
  const bobJoined = await bobSpaces.acceptInvite(bobInv.id)
  const bobSpaceKey = await bobSpaces.unwrapKey(bobJoined.wrappedSpaceKey, bob.privateKey)
  assert.deepEqual(bobSpaceKey, space.spaceKey)

  const [carolInv] = await carolSpaces.listInvites()
  const carolJoined = await carolSpaces.acceptInvite(carolInv.id)
  const carolSpaceKey = await carolSpaces.unwrapKey(carolJoined.wrappedSpaceKey, carol.privateKey)
  assert.deepEqual(carolSpaceKey, space.spaceKey)

  // Alice syncs a note into the shared space
  const aliceSyncClient = createSpaceSyncClient({
    server,
    token: alice.token,
    spaceId: space.id,
    fetch: fakeFetch,
  })
  const aliceRes = await runSync({
    client: aliceSyncClient,
    key: space.spaceKey,
    local: [{ id: 'n1', payload: { name: 'Lista', body: '# Lista\n- Pão', trashed: false } }],
    state: emptyState(),
    labels,
  })
  assert.equal(aliceRes.error, undefined)

  // Bob pulls the note and edits it
  const bobSyncClient = createSpaceSyncClient({
    server,
    token: bob.token,
    spaceId: space.id,
    fetch: fakeFetch,
  })
  // A move sends the encrypted image before the note and safely accepts a retry.
  const moved = { id: 'n2', name: 'Imagem', body: '# Imagem\n\n![Foto](assets/a.png)' }
  const params = { client: aliceSyncClient, key: space.spaceKey, note: moved }
  await assert.rejects(() => publishSharedNote({ ...params, readImage: () => null }), {
    code: 'missing_image',
  })
  assert.equal(await aliceSyncClient.getNote(moved.id), null)
  const readImage = () => Uint8Array.of(1, 2, 3)
  await publishSharedNote({ ...params, readImage })
  const first = await aliceSyncClient.getNote(moved.id)
  await publishSharedNote({ ...params, readImage })
  assert.equal((await aliceSyncClient.getNote(moved.id)).revision, first.revision)
  await assert.rejects(
    () => publishSharedNote({ ...params, note: { ...moved, body: '# Outro' }, readImage }),
    { code: 'shared_note_exists' },
  )
  const bobContext = { client: bobSyncClient, key: bobSpaceKey }
  assert.ok((await listSharedNotes(bobContext)).some(({ id }) => id === moved.id))
  const opened = await readSharedNote({ ...bobContext, id: moved.id })
  // The text keeps the asset path; the decrypted image is found in memory by that path.
  assert.equal(opened.body, moved.body)
  assert.equal(await resolveImage('assets/a.png'), 'data:image/png;base64,AQID')
  const initialMembers = await aliceSpaces.getSpace(space.id)
  const target = initialMembers.members.find((m) => m.role === 'editor').accountId
  const edit = {
    ...bobContext,
    id: moved.id,
    revision: first.revision,
    space: await bobSpaces.getSpace(space.id),
    body: moved.body + ' atualizado',
  }
  await assert.rejects(() => bobSpaces.restrict(space.id, moved.id, target, true), {
    code: 'forbidden',
  })
  await aliceSpaces.restrict(space.id, moved.id, target, true)
  assert.equal((await bobSpaces.getSpace(space.id)).readers.length, 1)
  await assert.rejects(() => saveSharedNote(edit))
  assert.equal((await aliceSyncClient.getNote(moved.id)).revision, first.revision)
  await aliceSpaces.restrict(space.id, moved.id, target, false)
  const saved = await saveSharedNote(edit)
  const updated = await readSharedNote({
    client: aliceSyncClient,
    key: space.spaceKey,
    id: moved.id,
  })
  assert.equal(updated.body, edit.body)
  // Sending the same text again (the first answer was lost) is not a conflict; another text is.
  assert.equal((await saveSharedNote(edit)).revision, saved.revision)
  await assert.rejects(() => saveSharedNote({ ...edit, body: edit.body + '!' }), {
    code: 'conflict',
  })
  // A new image comes from this device, and the name follows the title.
  const illustrated = {
    ...edit,
    revision: saved.revision,
    body: '# Fotos\n\n![Foto](assets/a.png)\n![Nova](assets/b.png)',
  }
  await assert.rejects(() => saveSharedNote(illustrated), { code: 'missing_image' })
  const added = await saveSharedNote({ ...illustrated, readImage: () => Uint8Array.of(4, 5) })
  assert.equal(added.name, 'Fotos.md')
  await readSharedNote({ ...bobContext, id: moved.id })
  assert.equal(await resolveImage('assets/b.png'), 'data:image/png;base64,BAU=')
  // Deleted from the space it leaves the list; undoing brings it back.
  const trash = { ...illustrated, revision: added.revision, trashed: true }
  const gone = await saveSharedNote(trash)
  const listed = async () => (await listSharedNotes(bobContext)).map(({ id }) => id)
  assert.ok(!(await listed()).includes(moved.id))
  await assert.rejects(() => readSharedNote({ ...bobContext, id: moved.id }), { code: 'not_found' })
  const back = await saveSharedNote({ ...trash, revision: gone.revision, trashed: false })
  assert.ok((await listed()).includes(moved.id))
  await aliceSyncClient.putNote(moved.id, back.revision, {
    envelope: null,
    hash: '0'.repeat(64),
    deleted: true,
  })

  const bobPull = await runSync({
    client: bobSyncClient,
    key: bobSpaceKey,
    local: [],
    state: emptyState(),
    labels,
  })
  assert.equal(bobPull.error, undefined)
  assert.equal(bobPull.apply.upsert.length, 1)
  assert.equal(bobPull.apply.upsert[0].payload.body, '# Lista\n- Pão')

  const bobPush = await runSync({
    client: bobSyncClient,
    key: bobSpaceKey,
    local: [
      { id: 'n1', payload: { name: 'Lista', body: '# Lista\n- Pão\n- Leite', trashed: false } },
    ],
    state: bobPull.state,
    labels,
  })
  assert.equal(bobPush.error, undefined)

  // Carol (viewer) pulls successfully, but trying to push returns 'forbidden'
  const carolSyncClient = createSpaceSyncClient({
    server,
    token: carol.token,
    spaceId: space.id,
    fetch: fakeFetch,
  })
  const carolPull = await runSync({
    client: carolSyncClient,
    key: carolSpaceKey,
    local: [],
    state: emptyState(),
    labels,
  })
  assert.equal(carolPull.error, undefined)
  assert.equal(carolPull.apply.upsert[0].payload.body, '# Lista\n- Pão\n- Leite')

  const carolPush = await runSync({
    client: carolSyncClient,
    key: carolSpaceKey,
    local: [{ id: 'n1', payload: { name: 'Lista', body: '# Hack', trashed: false } }],
    state: carolPull.state,
    labels,
  })
  assert.equal(carolPush.error, 'forbidden')

  // Alice removes Carol and rotates the space key
  const detail = await aliceSpaces.getSpace(space.id)
  const carolMember = detail.members.find((m) => m.email === 'carol@example.com')
  await aliceSpaces.removeMember(space.id, carolMember.accountId)
  const remaining = detail.members.filter((m) => m.accountId !== carolMember.accountId)
  await assert.rejects(() => aliceSpaces.rotateSpaceKey(space.id, remaining), {
    code: 'space_key_history_required',
  })
  const previous = await aliceSpaces.keyContext(space.id, detail.wrappedSpaceKey, alice.privateKey)
  const rotated = await aliceSpaces.rotateSpaceKey(space.id, remaining, previous, detail.keyVersion)
  await assert.rejects(
    () => aliceSpaces.rotateSpaceKey(space.id, remaining, previous, detail.keyVersion),
    { code: 'space_key_changed' },
  )
  assert.equal(rotated.keyVersion, 2)

  // Bob can unwrap the new key after rotation
  const bobDetail = await bobSpaces.getSpace(space.id)
  const bobNewKey = await bobSpaces.unwrapKey(bobDetail.wrappedSpaceKey, bob.privateKey)
  assert.deepEqual(bobNewKey, rotated.spaceKey)
  const rotatedContext = await bobSpaces.keyContext(
    space.id,
    bobDetail.wrappedSpaceKey,
    bob.privateKey,
  )
  assert.deepEqual(rotatedContext.previousKeys, [bobSpaceKey])
  assert.equal(
    (await readSharedNote({ client: bobSyncClient, ...rotatedContext, id: 'n1' })).body,
    '# Lista\n- Pão\n- Leite',
  )
  await assert.rejects(() => carolSyncClient.getBlob(rotatedContext.history), { code: 'forbidden' })
})

test('convite pendente recebe a chave nova quando um membro sai, e uma nota ilegível não esconde as outras', async () => {
  const directory = memoryDirectory()
  const stores = new Map()
  const storeFor = (id) => stores.get(id) ?? stores.set(id, memoryStore()).get(id)
  const handler = createServer({
    directory,
    spaces: memorySpaces(directory),
    storeFor,
    spaceStoreFor: storeFor,
  })
  const server = 'https://sync.example.test'
  const fetch = (url, init) => handler(new Request(url, init))
  const people = {}
  for (const [index, name] of ['ana', 'bruno', 'carla'].entries()) {
    const invite = `AAAA-BBBB-CCCC-DDD${index}`
    await directory.addInvite(invite)
    const email = `${name}@example.com`
    const session = await signUp({
      server,
      fetch,
      email,
      name,
      password: 'senha forte 123',
      invite,
    })
    const client = createSpacesClient({ server, token: session.token, fetch })
    people[name] = { ...session, email, client }
  }
  const { ana, bruno, carla } = people
  const space = await ana.client.createSpace({ name: 'Casa', ownerPublicKey: ana.publicKey })
  const invite = { spaceId: space.id, role: 'editor', spaceKey: space.spaceKey }
  for (const { email } of [bruno, carla]) await ana.client.inviteMember({ ...invite, email })
  const [brunoInvite] = await bruno.client.listInvites()
  await bruno.client.acceptInvite(brunoInvite.id)

  const sync = ({ token }) => createSpaceSyncClient({ server, token, spaceId: space.id, fetch })
  const publish = (key, id) =>
    publishSharedNote({ client: sync(ana), key, note: { id, name: `${id}.md`, body: `# ${id}` } })
  await publish(space.spaceKey, 'antiga')
  const detail = await ana.client.getSpace(space.id)
  const { accountId } = detail.members.find(({ email }) => email === bruno.email)
  const rotated = await ana.client.removeMemberAndRotate(space.id, accountId, ana.privateKey)
  await publish(rotated.spaceKey, 'nova')
  await publish(new Uint8Array(32).fill(7), 'alheia')

  const [carlaInvite] = await carla.client.listInvites()
  await carla.client.acceptInvite(carlaInvite.id)
  const { wrappedSpaceKey } = await carla.client.getSpace(space.id)
  const keys = await carla.client.keyContext(space.id, wrappedSpaceKey, carla.privateKey)
  assert.deepEqual(await listSharedNotes({ client: sync(carla), ...keys }), [
    { id: 'antiga', name: 'antiga.md', body: '# antiga' },
    { id: 'nova', name: 'nova.md', body: '# nova' },
    { id: 'alheia', name: null },
  ])
})
