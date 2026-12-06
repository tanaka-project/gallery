import { ref } from 'vue'
import { tanakaRequest } from '@/modules/tanakaApi'

// Board credentials are encrypted here, with a key derived from the Tanaka
// password, before they reach the server. The server keeps only the salt, the
// iteration count, a verifier and the ciphertext, so it cannot read them.
//
// The derived AES-GCM key is non-extractable and kept in IndexedDB for the
// signed-in account, so a session restored without the password stays
// unlocked on this device. Signing out deletes it.

interface VaultParameters {
  salt: string
  iterations: number
  check: string
}

const iterations = 600_000
const verifierText = 'tanaka-vault-v1'
const databaseName = 'tanaka-vault'

export type VaultState = 'locked' | 'unlocked'
export const vaultState = ref<VaultState>('locked')
let vaultKey: { user: number; key: CryptoKey } | undefined

const encoder = new TextEncoder()

function encode(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
}

function decode(text: string) {
  const binary = atob(text.replaceAll('-', '+').replaceAll('_', '/'))
  return Uint8Array.from(binary, (character) => character.charCodeAt(0))
}

async function derive(password: string, salt: string, rounds: number) {
  // Browsers expose WebCrypto only on HTTPS or localhost.
  if (!globalThis.crypto?.subtle) throw new Error('This page is not served over HTTPS, so the browser cannot unlock keys here.')
  const material = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: decode(salt), iterations: rounds },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  )
}

async function seal(key: CryptoKey, text: string, context: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: encoder.encode(context) }, key, encoder.encode(text))
  return `v1.${encode(iv)}.${encode(new Uint8Array(cipher))}`
}

async function open(key: CryptoKey, blob: string, context: string) {
  const [version, iv, cipher] = blob.split('.')
  if (version !== 'v1' || !iv || !cipher) throw new Error('Unknown secret format.')
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: decode(iv), additionalData: encoder.encode(context) }, key, decode(cipher))
  return new TextDecoder().decode(plain)
}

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

function remember(user: number, key: CryptoKey) {
  vaultKey = { user, key }
  vaultState.value = 'unlocked'
  void store('readwrite', (keys) => keys.put(key, user)).catch(() => {
    // Without IndexedDB the vault stays unlocked until the page reloads.
  })
}

/** Restores this device's key for the account, if it was unlocked here before. */
export async function loadVault(user: number) {
  if (vaultKey?.user === user) return
  vaultKey = undefined
  vaultState.value = 'locked'
  try {
    const key = await store('readonly', (keys) => keys.get(user))
    if (key instanceof CryptoKey) {
      vaultKey = { user, key }
      vaultState.value = 'unlocked'
    }
  } catch {
    // The vault stays locked and asks for the password when needed.
  }
}

/**
 * Derives the key from a password the server has just accepted. The first
 * unlock on any device creates the account's vault parameters.
 */
export async function unlockVault(user: number, password: string, csrfToken: string) {
  let { vault } = await tanakaRequest<{ vault: VaultParameters | null }>('/profile/vault')
  if (!vault) {
    const salt = encode(crypto.getRandomValues(new Uint8Array(16)))
    const key = await derive(password, salt, iterations)
    const check = await seal(key, verifierText, `vault:${user}`)
    vault = (await tanakaRequest<{ vault: VaultParameters }>('/profile/vault', 'PUT', { salt, iterations, check }, csrfToken)).vault
  }
  const key = await derive(password, vault.salt, vault.iterations)
  if (await open(key, vault.check, `vault:${user}`).catch(() => '') !== verifierText) {
    throw new Error('This password does not open your board accounts.')
  }
  remember(user, key)
}

export async function lockVault(user?: number) {
  vaultKey = undefined
  vaultState.value = 'locked'
  if (user !== undefined) await store('readwrite', (keys) => keys.delete(user)).catch(() => {})
}

function unlockedKey(user: number) {
  if (vaultKey?.user !== user) throw new VaultLockedError()
  return vaultKey.key
}

export class VaultLockedError extends Error {
  constructor() {
    super('Unlock your board accounts with your Tanaka password in Preferences.')
  }
}

/** Secrets are bound to the account and board, so a blob cannot be moved between them. */
export async function sealSecret(user: number, board: string, secret: string) {
  return seal(unlockedKey(user), secret, `board:${user}:${board}`)
}

export async function openSecret(user: number, board: string, blob: string) {
  return open(unlockedKey(user), blob, `board:${user}:${board}`)
}

// Anything that finds the vault locked can ask for the password; the
// VaultUnlock dialog answers whether the vault was unlocked.
export const unlockRequest = ref<{ resolve: (unlocked: boolean) => void }>()

export function requestUnlock() {
  if (vaultState.value === 'unlocked') return Promise.resolve(true)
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
