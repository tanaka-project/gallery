import { boards, resolveBoard, moebooruSalts, updateAccount, type BoardAccount, type BoardDefinition } from '@/modules/boards'
import { tanakaRequest } from '@/modules/tanakaApi'
import { openSecret, sealSecret, vaultState, withVault } from '@/modules/vault'
import { useAuthStore } from '@/stores/auth'

// Danbooru2 account requests go from the browser, which passes the Cloudflare
// challenge donmai.us shows to servers. Credentials travel as login/api_key
// parameters and writes are form posts, so no request needs a CORS preflight.
// Moebooru boards send no CORS headers; the server makes those requests with
// the password hash the browser decrypts for each one.

// Import only ever adds to Tanaka. A board favorite that Tanaka does not have
// yet is read and copied, never removed. Only a favorite the user changes in
// Tanaka is written back to the board.
const importLimit = 1000
// The automatic check reads one page of the newest favorites, which covers
// favorites added on the board's own site since the last visit.
const recentLimit = 200
const recentInterval = 5 * 60_000
const recentChecks = new Map<string, number>()

function signedIn() {
  const auth = useAuthStore()
  if (!auth.user) throw new Error('Sign in to Tanaka to use board accounts.')
  return { auth, user: auth.user.id }
}

function accountPath(key: string) {
  return '/profile/boards/' + encodeURIComponent(key) + '/account'
}

function danbooruUrl(base: string, path: string, username: string, apiKey: string, query: Record<string, string> = {}) {
  const url = new URL(base + path)
  for (const [name, value] of Object.entries({ ...query, login: username, api_key: apiKey })) url.searchParams.set(name, value)
  return url
}

async function danbooruRequest(url: URL, init: RequestInit, host: string) {
  let response: Response
  try {
    response = await fetch(url, { ...init, credentials: 'omit', referrerPolicy: 'no-referrer' })
  } catch {
    // Danbooru omits CORS headers on errors, so a rejected key looks like a network failure.
    throw new Error(`${host} rejected the request. Check the username and API key, and that the key allows this action.`)
  }
  return response
}

async function danbooruProfile(base: string, host: string, username: string, apiKey: string) {
  const response = await danbooruRequest(danbooruUrl(base, '/profile.json', username, apiKey), {}, host)
  const profile = await response.json().catch(() => undefined)
  if (!response.ok || !Number.isInteger(profile?.id) || typeof profile?.name !== 'string') {
    throw new Error(`${host} rejected the username or API key.`)
  }
  return { id: profile.id as number, name: profile.name as string }
}

async function danbooruSetFavorite(board: BoardDefinition, account: BoardAccount, apiKey: string, postId: number, wanted: boolean) {
  const host = board.key
  const url = wanted
    ? danbooruUrl(board.base, '/favorites.json', account.username, apiKey, { post_id: String(postId) })
    : danbooruUrl(board.base, `/favorites/${postId}.json`, account.username, apiKey)
  const body = wanted ? undefined : new URLSearchParams({ _method: 'delete' })
  const response = await danbooruRequest(url, { method: 'POST', body }, host)
  // 422: already favorited. 404: already removed.
  if (response.ok || (wanted && response.status === 422) || (!wanted && response.status === 404)) return
  throw new Error(`${host} did not save the favorite (HTTP ${response.status}).`)
}

async function danbooruFavoriteIds(board: BoardDefinition, account: BoardAccount, apiKey: string, limit: number) {
  const ids: number[] = []
  for (let page = 1; ids.length < limit; page++) {
    const url = danbooruUrl(board.base, '/favorites.json', account.username, apiKey, {
      'search[user_id]': String(account.userId), limit: '200', page: String(page)
    })
    const response = await danbooruRequest(url, {}, board.key)
    const rows = await response.json().catch(() => undefined)
    if (!response.ok || !Array.isArray(rows)) throw new Error(`${board.key} did not return your favorites.`)
    for (const row of rows) if (Number.isSafeInteger(row?.post_id)) ids.push(row.post_id)
    if (rows.length < 200) break
  }
  return ids.slice(0, limit)
}

async function moebooruHash(key: string, password: string) {
  const salt = moebooruSalts[key.split('~')[0]]
  if (!salt) throw new Error('Tanaka does not know how this Moebooru board signs in yet.')
  const digest = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(salt.replace('{}', password)))
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

function listedBoard(key: string) {
  const board = resolveBoard(key)
  if (!board || board.aggregate) throw new Error('Add this board first.')
  return board
}

/** Checks the credentials where the board allows it, encrypts them and saves the account. */
export async function connectBoardAccount(key: string, username: string, secret: string) {
  const { auth, user } = signedIn()
  const board = listedBoard(key)
  let body: { username: string; boardUserId?: number; secret: string }
  if (board.family === 'danbooru2') {
    const profile = await danbooruProfile(board.base, board.key, username.trim(), secret.trim())
    body = { username: profile.name, boardUserId: profile.id, secret: await sealSecret(user, key, secret.trim()) }
  } else {
    body = { username: username.trim(), secret: await sealSecret(user, key, await moebooruHash(key, secret)) }
  }
  const account = await tanakaRequest<BoardAccount>(accountPath(key), 'PUT', body, auth.csrfToken)
  updateAccount(key, account)
  return account
}

export async function disconnectBoardAccount(key: string) {
  const { auth } = signedIn()
  await tanakaRequest(accountPath(key), 'DELETE', undefined, auth.csrfToken)
  updateAccount(key, undefined)
}

/**
 * Imports the board's favorites into Tanaka and returns how many were new.
 * Recent reads only the newest page. Nothing is removed on either side.
 */
export async function syncFavoritesNow(key: string, recent = false) {
  const { auth, user } = signedIn()
  const board = listedBoard(key)
  const account = board.account
  if (!account) throw new Error('Connect an account on this board first.')
  const secret = await openSecret(user, key, account.secret)
  const body = board.family === 'danbooru2'
    ? { postIds: await danbooruFavoriteIds(board, account, secret, recent ? recentLimit : importLimit) }
    : { secret, recent }
  const imported = (await tanakaRequest<{ imported: number }>(accountPath(key) + '/sync', 'POST', body, auth.csrfToken)).imported
  recentChecks.set(`${user}:${key}`, Date.now())
  return imported
}

/**
 * Imports the newest favorites of every board with favorite sync on, at most
 * once per board every few minutes. It runs only while the vault is unlocked
 * and never asks for the password. Returns how many favorites were new.
 */
export async function syncRecentFavorites() {
  const auth = useAuthStore()
  if (!auth.user || vaultState.value !== 'unlocked') return 0
  const user = auth.user.id
  const due = boards.value.filter((board) => {
    const checked = recentChecks.get(`${user}:${board.key}`)
    return board.account?.syncFavorites && (checked === undefined || Date.now() - checked > recentInterval)
  })
  for (const board of due) recentChecks.set(`${user}:${board.key}`, Date.now())
  const results = await Promise.allSettled(due.map((board) => syncFavoritesNow(board.key, true)))
  return results.reduce((total, result) => total + (result.status === 'fulfilled' ? result.value : 0), 0)
}

export async function setFavoriteSync(key: string, enabled: boolean) {
  const { auth } = signedIn()
  const account = listedBoard(key).account
  if (!account) throw new Error('Connect an account on this board first.')
  await tanakaRequest(accountPath(key) + '/sync', 'PUT', { enabled }, auth.csrfToken)
  updateAccount(key, { ...account, syncFavorites: enabled })
  return enabled ? syncFavoritesNow(key) : 0
}

/**
 * Changes a Tanaka favorite. With favorite sync on, the board is written
 * first, so a rejected board write leaves both sides unchanged.
 */
export function writeFavorite(key: string, postId: number, wanted: boolean) {
  return withVault(() => writeFavoriteUnlocked(key, postId, wanted))
}

async function writeFavoriteUnlocked(key: string, postId: number, wanted: boolean) {
  const { auth, user } = signedIn()
  const board = resolveBoard(key)
  const account = board && !board.aggregate ? board.account : undefined
  let secret: string | undefined
  if (board && account?.syncFavorites) {
    const credential = await openSecret(user, key, account.secret)
    if (board.family === 'danbooru2') await danbooruSetFavorite(board, account, credential, postId, wanted)
    else secret = credential
  }
  const path = `/profile/favorites/${encodeURIComponent(key)}/${postId}`
  return (await tanakaRequest<{ favorite: boolean }>(path, 'PUT', { favorite: wanted, secret }, auth.csrfToken)).favorite
}
