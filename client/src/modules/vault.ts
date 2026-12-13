import { ref } from 'vue'
import { tanakaRequest } from '@/modules/tanakaApi'

// Board credentials are encrypted here before they reach the server, which
// cannot read them (docs/security.md, "Client: vault v2").
//
// A random data key (DEK) seals every secret. Each way to unlock the vault
// keeps the DEK encrypted under its own key ("a wrap"): the vault password
// (PBKDF2) and each passkey that can derive keys (PRF, then HKDF). The server
// stores the wraps and cannot open them.
//
// Unlocked, the DEK is kept non-extractable in IndexedDB for the account, so
// a restored session stays unlocked on this device; signing out deletes it.
// The DEK's raw bytes stay in memory for ten minutes after an unlock, the
// same window as a recent proof, so a new passkey can wrap it without asking
// again. After that, adding a wrap asks to unlock first.
//
// v1 sealed secrets with the password-derived key itself. The first password
// unlock after the update migrates the account: it makes a DEK, re-seals
// every secret and stores both at once.

interface LegacyParameters {
  salt: string
  iterations: number
  check: string
}

interface VaultWrap {
  id: number
  kind: 'password' | 'prf'
  credential: string | null
  params: string
  wrapped: string
}

interface SealedSecret {
  board: string
  secret: string
}

interface VaultRecord {
  vault: LegacyParameters | null
  wraps: VaultWrap[]
  secrets: SealedSecret[]
  csrfToken: string
}

const iterations = 600_000
const legacyVerifier = 'tanaka-vault-v1'
const databaseName = 'tanaka-vault'
const rawKeyLife = 10 * 60_000
const vaultPath = '/profile/vault'

/** What every passkey ceremony asks the passkey to derive (`prf.eval.first`). */
export const prfInput = new TextEncoder().encode('tanaka-vault-prf-v1')

export type VaultState = 'locked' | 'unlocked'
export const vaultState = ref<VaultState>('locked')
let vaultKey: { user: number; key: CryptoKey } | undefined
let rawKey: { user: number; bytes: Uint8Array<ArrayBuffer>; timer: ReturnType<typeof setTimeout> } | undefined

const encoder = new TextEncoder()

function encode(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
}

function decode(text: string) {
  const binary = atob(text.replaceAll('-', '+').replaceAll('_', '/'))
  return Uint8Array.from(binary, (character) => character.charCodeAt(0))
}

function subtle() {
  // Browsers expose WebCrypto only on HTTPS or localhost.
  if (!globalThis.crypto?.subtle) throw new Error('This page is not served over HTTPS, so the browser cannot unlock keys here.')
  return crypto.subtle
}

async function passwordKey(password: string, salt: string, rounds: number) {
  const material = await subtle().importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveKey'])
  return subtle().deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: decode(salt), iterations: rounds },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  )
}

async function prfKey(user: number, output: BufferSource) {
  const material = await subtle().importKey('raw', output, 'HKDF', false, ['deriveKey'])
  return subtle().deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: encoder.encode('tanaka-vault-v2'), info: encoder.encode(`vault:${user}:prf`) },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  )
}

async function sealBytes(key: CryptoKey, plain: Uint8Array<ArrayBuffer>, context: string, version = 'v2') {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const cipher = await subtle().encrypt({ name: 'AES-GCM', iv, additionalData: encoder.encode(context) }, key, plain)
  return `${version}.${encode(iv)}.${encode(new Uint8Array(cipher))}`
}

async function openBytes(key: CryptoKey, blob: string, context: string, version = 'v2') {
  const [format, iv, cipher] = blob.split('.')
  if (format !== version || !iv || !cipher) throw new Error('Unknown secret format.')
  return new Uint8Array(await subtle().decrypt({ name: 'AES-GCM', iv: decode(iv), additionalData: encoder.encode(context) }, key, decode(cipher)))
}

const passwordContext = (user: number) => `vault:${user}:password`
const prfContext = (user: number, credential: string) => `vault:${user}:prf:${credential}`
const secretContext = (user: number, board: string) => `board:${user}:${board}`

function database() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(databaseName, 1)
    request.onupgradeneeded = () => request.result.createObjectStore('keys')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function store(mode: IDBTransactionMode, work: (keys: IDBObjectStore) => IDBRequest) {
  const db = await database()
  try {
    return await new Promise<unknown>((resolve, reject) => {
      const request = work(db.transaction('keys', mode).objectStore('keys'))
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
  } finally {
    db.close()
  }
}

function forgetRawKey() {
  if (!rawKey) return
  clearTimeout(rawKey.timer)
  rawKey.bytes.fill(0)
  rawKey = undefined
}

/** Holds an unwrapped DEK: non-extractable for use and storage, raw for a while to add wraps. */
async function remember(user: number, bytes: Uint8Array<ArrayBuffer>) {
  const key = await subtle().importKey('raw', bytes, 'AES-GCM', false, ['encrypt', 'decrypt'])
  vaultKey = { user, key }
  vaultState.value = 'unlocked'
  forgetRawKey()
  rawKey = { user, bytes, timer: setTimeout(forgetRawKey, rawKeyLife) }
  void store('readwrite', (keys) => keys.put({ version: 2, key }, user)).catch(() => {
    // Without IndexedDB the vault stays unlocked until the page reloads.
  })
}

/** Restores this device's key for the account, if it was unlocked here before. */
export async function loadVault(user: number) {
  if (vaultKey?.user === user) return
  vaultKey = undefined
  vaultState.value = 'locked'
  try {
    // A v1 key (a bare CryptoKey) is not restored: the next unlock migrates.
    const saved = await store('readonly', (keys) => keys.get(user)) as { version?: number; key?: unknown } | undefined
    if (saved?.version === 2 && saved.key instanceof CryptoKey) {
      vaultKey = { user, key: saved.key }
      vaultState.value = 'unlocked'
    }
  } catch {
    // The vault stays locked and asks when needed.
  }
}

async function readRecord() {
  return tanakaRequest<VaultRecord>(vaultPath)
}

/** Re-seals every v1 secret under a new DEK and stores it with the password's wrap. */
async function migrate(user: number, password: string, record: VaultRecord, csrfToken: string) {
  const legacy = record.vault!
  const oldKey = await passwordKey(password, legacy.salt, legacy.iterations)
  const check = await openBytes(oldKey, legacy.check, `vault:${user}`, 'v1').catch(() => undefined)
  if (!check || new TextDecoder().decode(check) !== legacyVerifier) throw new Error('This password does not open your board accounts.')
  const dek = crypto.getRandomValues(new Uint8Array(32))
  const key = await subtle().importKey('raw', dek, 'AES-GCM', false, ['encrypt'])
  const secrets: SealedSecret[] = []
  for (const { board, secret } of record.secrets) {
    // A secret already in v2 was sealed by another migrated device; keep it.
    if (secret.startsWith('v2.')) continue
    const plain = await openBytes(oldKey, secret, secretContext(user, board), 'v1')
    secrets.push({ board, secret: await sealBytes(key, plain, secretContext(user, board)) })
  }
  const salt = encode(crypto.getRandomValues(new Uint8Array(16)))
  const wrapped = await sealBytes(await passwordKey(password, salt, iterations), dek, passwordContext(user))
  await tanakaRequest(vaultPath + '/migrate', 'POST', { params: JSON.stringify({ salt, iterations }), wrapped, secrets }, csrfToken)
  return dek
}

/**
 * Opens the vault with a password the server has just accepted (sign-in or
 * a confirmation, which also count as a recent proof). The first unlock of an
 * account creates its vault, and the first after v1 migrates it.
 */
export async function unlockVault(user: number, password: string, csrfToken: string) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const record = await readRecord()
    const wrap = record.wraps.find((wrap) => wrap.kind === 'password')
    try {
      if (wrap) {
        const { salt, iterations: rounds } = JSON.parse(wrap.params) as { salt: string; iterations: number }
        const key = await passwordKey(password, salt, rounds)
        const dek = await openBytes(key, wrap.wrapped, passwordContext(user)).catch(() => undefined)
        if (!dek) throw new Error('This password does not open your board accounts.')
        return remember(user, dek)
      }
      if (record.vault) return remember(user, await migrate(user, password, record, record.csrfToken || csrfToken))
      if (record.wraps.length) throw new Error('This account has no vault password. Unlock with a passkey.')
      // A new vault: its DEK and the password's wrap.
      const dek = crypto.getRandomValues(new Uint8Array(32))
      const salt = encode(crypto.getRandomValues(new Uint8Array(16)))
      const wrapped = await sealBytes(await passwordKey(password, salt, iterations), dek, passwordContext(user))
      await tanakaRequest(vaultPath + '/wraps', 'POST', { kind: 'password', params: JSON.stringify({ salt, iterations }), wrapped }, record.csrfToken || csrfToken)
      return remember(user, dek)
    } catch (reason) {
      // Another device created or migrated the vault first: open theirs.
      if ((reason as { status?: number }).status !== 409 || attempt > 0) throw reason
    }
  }
}

/** Opens the vault with a passkey's PRF output, when that passkey has a wrap. */
export async function unlockVaultWithPasskey(user: number, credential: string, output: BufferSource) {
  const wrap = (await readRecord()).wraps.find((wrap) => wrap.kind === 'prf' && wrap.credential === credential)
  if (!wrap) return false
  const dek = await openBytes(await prfKey(user, output), wrap.wrapped, prfContext(user, credential)).catch(() => undefined)
  if (!dek) return false
  await remember(user, dek)
  return true
}

/** Whether a wrap can be added now without unlocking again. */
export function canAddWrap(user: number) {
  return rawKey?.user === user
}

/** Lets a passkey open the vault: wraps the DEK with its PRF output. */
export async function addPasskeyWrap(user: number, credential: string, output: BufferSource, csrfToken: string) {
  if (rawKey?.user !== user) throw new VaultLockedError()
  const wrapped = await sealBytes(await prfKey(user, output), rawKey.bytes, prfContext(user, credential))
  await tanakaRequest(vaultPath + '/wraps', 'POST', { kind: 'prf', credential, params: '{}', wrapped }, csrfToken)
}

export async function lockVault(user?: number) {
  vaultKey = undefined
  forgetRawKey()
  vaultState.value = 'locked'
  if (user !== undefined) await store('readwrite', (keys) => keys.delete(user)).catch(() => {})
}

function unlockedKey(user: number) {
  if (vaultKey?.user !== user) throw new VaultLockedError()
  return vaultKey.key
}

export class VaultLockedError extends Error {
  constructor() {
    super('Unlock your board accounts in Preferences.')
  }
}

/** Secrets are bound to the account and board, so a blob cannot be moved between them. */
export async function sealSecret(user: number, board: string, secret: string) {
  return sealBytes(unlockedKey(user), encoder.encode(secret), secretContext(user, board))
}

export async function openSecret(user: number, board: string, blob: string) {
  if (blob.startsWith('v1.')) throw new Error('This board account was saved by an older Tanaka. Connect it again.')
  return new TextDecoder().decode(await openBytes(unlockedKey(user), blob, secretContext(user, board)))
}

// Anything that finds the vault locked can ask to unlock it; the VaultUnlock
// dialog answers whether it did. `fresh` asks even when the vault is open,
// for work that needs the DEK's raw bytes again (adding a wrap).
export const unlockRequest = ref<{ resolve: (unlocked: boolean) => void }>()

export function requestUnlock(fresh = false) {
  if (vaultState.value === 'unlocked' && !fresh) return Promise.resolve(true)
  unlockRequest.value?.resolve(false)
  return new Promise<boolean>((resolve) => {
    unlockRequest.value = { resolve: (unlocked) => { unlockRequest.value = undefined; resolve(unlocked) } }
  })
}

/** Runs work that needs the vault, asking to unlock it first when locked. */
export async function withVault<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work()
  } catch (reason) {
    if (!(reason instanceof VaultLockedError) || !await requestUnlock()) throw reason
    return work()
  }
}
