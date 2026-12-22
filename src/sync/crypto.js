// End-to-end encryption for sync (ADR 0018), on the platform Web Crypto API:
// AES-256-GCM with a random 96-bit IV per envelope. Nothing here is custom crypto.
// The note id is authenticated data, so an envelope cannot be moved to another note.

const VERSION = 1
const encoder = new TextEncoder()
const decoder = new TextDecoder()

const toBase64Url = (bytes) => {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
const fromBase64Url = (text) => {
  if (!/^[A-Za-z0-9_-]+$/.test(text)) throw new Error('invalid envelope')
  const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(binary, (char) => char.charCodeAt(0))
}

export async function sha256Hex(data) {
  const bytes = typeof data === 'string' ? encoder.encode(data) : data
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  return [...digest].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

const importKey = (raw) =>
  crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt'])

/** New random 256-bit key, returned as raw bytes for the vault. */
export function generateKeyBytes() {
  return crypto.getRandomValues(new Uint8Array(32))
}

async function seal(rawKey, plain, context) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const cipher = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: encoder.encode(context) },
      await importKey(rawKey),
      plain,
    ),
  )
  const out = new Uint8Array(1 + iv.length + cipher.length)
  out[0] = VERSION
  out.set(iv, 1)
  out.set(cipher, 1 + iv.length)
  return out
}

async function open(rawKey, sealed, context) {
  if (sealed[0] !== VERSION || sealed.length < 1 + 12 + 16) throw new Error('invalid envelope')
  return new Uint8Array(
    await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: sealed.slice(1, 13), additionalData: encoder.encode(context) },
      await importKey(rawKey),
      sealed.slice(13),
    ),
  )
}

/** Encrypts a note payload (any JSON value) into the text envelope the server stores. */
export async function encryptNote(rawKey, id, payload) {
  const envelope = toBase64Url(
    await seal(rawKey, encoder.encode(JSON.stringify(payload)), `note:${id}`),
  )
  return { envelope, hash: await sha256Hex(envelope) }
}

/** Throws when the key is wrong, the envelope was changed or belongs to another note. */
export async function decryptNote(rawKey, id, envelope) {
  return JSON.parse(decoder.decode(await open(rawKey, fromBase64Url(envelope), `note:${id}`)))
}

/** Encrypts image bytes once; `sha256` (of the envelope) is the blob address. */
export async function encryptBlob(rawKey, imageId, bytes) {
  const sealed = await seal(rawKey, bytes, `blob:${imageId}`)
  return { bytes: sealed, sha256: await sha256Hex(sealed) }
}

export async function decryptBlob(rawKey, imageId, sealed, sha256) {
  if ((await sha256Hex(sealed)) !== sha256) throw new Error('blob hash mismatch')
  return open(rawKey, sealed, `blob:${imageId}`)
}

// Recovery key: Crockford base32 of key + 2-byte checksum, in groups of five.
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'

export async function recoveryKey(rawKey) {
  const check = new Uint8Array(await crypto.subtle.digest('SHA-256', rawKey)).slice(0, 2)
  const bytes = new Uint8Array([...rawKey, ...check])
  let bits = 0
  let value = 0
  let out = ''
  for (const byte of bytes) {
    value = (value << 8) | byte
    bits += 8
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31]
      bits -= 5
    }
  }
  if (bits) out += ALPHABET[(value << (5 - bits)) & 31]
  return out.match(/.{1,5}/g).join('-')
}

/** Accepts the typed recovery key with any case, spaces or dashes; null if invalid. */
export async function keyFromRecovery(text) {
  const clean = String(text)
    .toUpperCase()
    .replace(/[\s-]/g, '')
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1')
  if (!/^[0-9A-HJKMNP-TV-Z]+$/.test(clean)) return null
  let bits = 0
  let value = 0
  const bytes = []
  for (const char of clean) {
    value = (value << 5) | ALPHABET.indexOf(char)
    bits += 5
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255)
      bits -= 8
    }
  }
  if (bytes.length !== 34) return null
  const key = new Uint8Array(bytes.slice(0, 32))
  const check = new Uint8Array(await crypto.subtle.digest('SHA-256', key)).slice(0, 2)
  return check[0] === bytes[32] && check[1] === bytes[33] ? key : null
}

// Accounts (ADR 0024). PBKDF2 turns the password into a master secret on the device;
// HKDF splits it in two: `authKey` goes to the server to prove the password, `wrapKey`
// never leaves the device and wraps the note key stored on the server.
export const PASSWORD_ITERATIONS = 600_000

async function hkdf(secret, info) {
  const base = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits'])
  return new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(), info: encoder.encode(info) },
      base,
      256,
    ),
  )
}

/** `email` must already be normalized (trimmed, lower case): it is the salt. */
export async function accountKeys(email, password, iterations = PASSWORD_ITERATIONS) {
  const base = await crypto.subtle.importKey(
    'raw',
    encoder.encode(String(password).normalize('NFC')),
    'PBKDF2',
    false,
    ['deriveBits'],
  )
  const master = new Uint8Array(
    await crypto.subtle.deriveBits(
      {
        name: 'PBKDF2',
        hash: 'SHA-256',
        salt: encoder.encode(`sloth-note/account/${email}`),
        iterations,
      },
      base,
      256,
    ),
  )
  return {
    authKey: toBase64Url(await hkdf(master, 'sloth-note auth')),
    wrapKey: await hkdf(master, 'sloth-note wrap'),
  }
}

export async function wrapNoteKey(wrapKey, noteKey, email) {
  return toBase64Url(await seal(wrapKey, noteKey, `account-key:${email}`))
}

/** Throws when the password (and so `wrapKey`) is not the one that wrapped the key. */
export async function unwrapNoteKey(wrapKey, wrapped, email) {
  return open(wrapKey, fromBase64Url(wrapped), `account-key:${email}`)
}

/** Proof that someone holds the recovery key, without revealing the key. */
export async function recoveryProof(noteKey) {
  return toBase64Url(await hkdf(noteKey, 'sloth-note recovery'))
}

// Shared spaces asymmetric keys (ADR 0054): ECDH P-256 via Web Crypto.
export async function generateAccountKeyPair() {
  const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, [
    'deriveBits',
  ])
  const publicKeyJwk = JSON.stringify(await crypto.subtle.exportKey('jwk', pair.publicKey))
  const privateKeyPkcs8 = new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey))
  return { publicKeyJwk, privateKeyPkcs8 }
}

export async function wrapPrivateKey(wrapKey, privateKeyPkcs8, email) {
  return toBase64Url(await seal(wrapKey, privateKeyPkcs8, `account-private-key:${email}`))
}

export async function unwrapPrivateKey(wrapKey, wrapped, email) {
  return open(wrapKey, fromBase64Url(wrapped), `account-private-key:${email}`)
}

/**
 * Copy of the private key that survives a password reset (ADR 0064): the note key, which the
 * recovery key restores, opens it. The server never holds the note key.
 */
export async function sealKeyBackup(noteKey, privateKeyPkcs8, email) {
  const key = await hkdf(noteKey, 'sloth-note private-key backup')
  return toBase64Url(await seal(key, privateKeyPkcs8, `account-private-key-backup:${email}`))
}

export async function openKeyBackup(noteKey, sealed, email) {
  const key = await hkdf(noteKey, 'sloth-note private-key backup')
  return open(key, fromBase64Url(sealed), `account-private-key-backup:${email}`)
}

const SPACE_KEY_CONTEXT = 'sloth-note space-key'

/** Wraps a 32-byte space AES key for a recipient's ECDH P-256 public key (JWK string). */
export async function wrapSpaceKey(spaceKeyBytes, recipientPublicKeyJwk) {
  const recipientPub = await crypto.subtle.importKey(
    'jwk',
    JSON.parse(recipientPublicKeyJwk),
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    [],
  )
  const ephemeral = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, [
    'deriveBits',
  ])
  const shared = new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: 'ECDH', public: recipientPub },
      ephemeral.privateKey,
      256,
    ),
  )
  const transportKey = await hkdf(shared, SPACE_KEY_CONTEXT)
  const sealed = await seal(transportKey, spaceKeyBytes, SPACE_KEY_CONTEXT)
  const epk = await crypto.subtle.exportKey('jwk', ephemeral.publicKey)
  return JSON.stringify({ v: 1, epk, ct: toBase64Url(sealed) })
}

/** Unwraps a space AES key using the member's ECDH P-256 PKCS#8 private key bytes. */
export async function unwrapSpaceKey(wrappedSpaceKey, privateKeyPkcs8) {
  const parsed = JSON.parse(wrappedSpaceKey)
  if (parsed?.v !== 1 || !parsed.epk || typeof parsed.ct !== 'string')
    throw new Error('invalid wrapped space key')
  const privKey = await crypto.subtle.importKey(
    'pkcs8',
    privateKeyPkcs8,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    ['deriveBits'],
  )
  const epk = await crypto.subtle.importKey(
    'jwk',
    parsed.epk,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    [],
  )
  const shared = new Uint8Array(
    await crypto.subtle.deriveBits({ name: 'ECDH', public: epk }, privKey, 256),
  )
  const transportKey = await hkdf(shared, SPACE_KEY_CONTEXT)
  return open(transportKey, fromBase64Url(parsed.ct), SPACE_KEY_CONTEXT)
}
