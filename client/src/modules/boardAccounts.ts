import { boards, resolveBoard, moebooruKeyPrefix, moebooruSalts, updateAccount, type BoardAccount, type BoardDefinition } from '@/modules/boards'
import { tanakaRequest } from '@/modules/tanakaApi'
import { flushPostTags, rememberPostTags, type PostTags } from '@/modules/favoriteSearch'
import { openSecret, sealSecret, vaultState, withVault } from '@/modules/vault'
import { useAuthStore } from '@/stores/auth'
import type { PostComment } from '@/modules/safebooru'

// Danbooru2 account requests go from the browser, which passes the Cloudflare
// challenge donmai.us shows to servers. Credentials travel as login/api_key
// parameters and writes are form posts, so no request needs a CORS preflight.
// They stay in the query, writes included: Danbooru reads them only from the
// query string or an Authorization header (SessionLoader uses
// request.query_parameters), and with them in a form body a write is treated
// as a cookie session without a CSRF token and refused with 403. The header
// needs a preflight, which carries no cookies and so fails while Cloudflare
// challenges the browser (docs/security-model.md, "Board credentials").
// Moebooru boards send no CORS headers; the server makes those requests with
// the password hash the browser decrypts for each one.

// Import only ever adds to Tanaka. A board favorite that Tanaka does not have
// yet is read and copied, never removed. Only a favorite the user changes in
// Tanaka is written back to the board.
//
// A full import reads the whole list, newest first, and sends it to Tanaka
// oldest first in parts, so the server can place every favorite in time
// (see server/favorite_import.go). Danbooru2 pages hold 1000 rows and follow
// the last row's ID; favoriting casts an upvote, whose created_at gives the
// exact time. Moebooru pages hold 100 posts and the server reads five a call.
const danbooruPage = 1000
const moebooruPages = 5
const importChunk = 1000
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

/** A board favorite. Times are Unix milliseconds: at is exact, posted the post's upload. */
interface FavoriteItem { id: number; at?: number; posted?: number }

function milliseconds(value: unknown) {
  const time = typeof value === 'string' ? Date.parse(value) : NaN
  return Number.isFinite(time) && time > 0 ? time : undefined
}

/** Reads a Danbooru list newest first, a page at a time, until visit returns false. */
async function danbooruPages(board: BoardDefinition, account: BoardAccount, apiKey: string, path: string,
  query: Record<string, string>, limit: number, visit: (rows: any[]) => boolean) {
  let before: number | undefined
  for (;;) {
    const url = danbooruUrl(board.base, path, account.username, apiKey, {
      ...query, limit: String(limit), ...(before === undefined ? {} : { page: 'b' + before })
    })
    const response = await danbooruRequest(url, {}, board.key)
    const rows = await response.json().catch(() => undefined)
    if (!response.ok || !Array.isArray(rows)) throw new Error(`${board.key} did not return your favorites (HTTP ${response.status}).`)
    const last = rows.at(-1)?.id
    if (!visit(rows) || rows.length < limit || !Number.isSafeInteger(last)) return
    before = last
  }
}

async function danbooruFavorites(board: BoardDefinition, account: BoardAccount, apiKey: string, recent: boolean,
  progress: (count: number) => void, tags: PostTags[]) {
  const limit = recent ? recentLimit : danbooruPage
  const items: FavoriteItem[] = []
  const text = (value: unknown) => typeof value === 'string' ? value : ''
  await danbooruPages(board, account, apiKey, '/favorites.json', {
    'search[user_id]': String(account.userId),
    only: 'id,post_id,post[created_at,rating,tag_string,tag_string_artist,tag_string_character,tag_string_copyright,tag_string_meta]'
  }, limit, (rows) => {
    for (const row of rows) {
      if (!Number.isSafeInteger(row?.post_id)) continue
      const posted = milliseconds(row.post?.created_at)
      items.push({ id: row.post_id, posted })
      // The rows carry each post's tags, kept for favorites search.
      if (row.post) {
        tags.push({
          board: board.key, postId: row.post_id, rating: text(row.post.rating), tags: text(row.post.tag_string),
          artists: text(row.post.tag_string_artist), characters: text(row.post.tag_string_character),
          copyrights: text(row.post.tag_string_copyright), metas: text(row.post.tag_string_meta), posted
        })
      }
    }
    progress(items.length)
    return !recent
  })
  // Upvotes give exact times. Votes for posts that are not favorites share
  // the list, so reading stops after about twice as many votes as favorites.
  const pending = new Map(items.map((item) => [item.id, item]))
  let budget = recent ? 1 : Math.ceil(items.length * 2 / limit) + 1
  try {
    if (pending.size) {
      await danbooruPages(board, account, apiKey, '/post_votes.json', {
        'search[user_id]': String(account.userId), 'search[score]': '1', 'search[is_deleted]': 'false', only: 'id,post_id,created_at'
      }, limit, (rows) => {
        for (const row of rows) {
          const item = pending.get(row?.post_id)
          const at = milliseconds(row?.created_at)
          if (item && at) {
            item.at = at
            pending.delete(row.post_id)
          }
        }
        return pending.size > 0 && --budget > 0
      })
    }
  } catch {
    // A key without post_votes:index still imports, with estimated times.
  }
  return items
}

async function moebooruFavorites(key: string, secret: string, recent: boolean, progress: (count: number) => void, tags: PostTags[]) {
  const { auth } = signedIn()
  const items: FavoriteItem[] = []
  for (let page = 1; page;) {
    const read = await tanakaRequest<{ items: FavoriteItem[]; posts?: PostTags[]; next: number }>(accountPath(key) + '/favorites', 'POST',
      { secret, page, pages: recent ? 1 : moebooruPages }, auth.csrfToken)
    items.push(...read.items)
    tags.push(...read.posts ?? [])
    progress(items.length)
    page = recent ? 0 : read.next
  }
  return items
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

/**
 * Checks the credentials where the board allows it, encrypts them and saves
 * the account. A Moebooru board takes an API key (checked by the server now)
 * or a password (hashed here, and checked by the board on the first favorite).
 */
export async function connectBoardAccount(key: string, username: string, secret: string, kind: 'apikey' | 'password' = 'apikey') {
  const { auth, user } = signedIn()
  const board = listedBoard(key)
  let body: { username: string; boardUserId?: number; secret: string; apiKey?: string }
  if (board.family === 'danbooru2') {
    const profile = await danbooruProfile(board.base, board.key, username.trim(), secret.trim())
    body = { username: profile.name, boardUserId: profile.id, secret: await sealSecret(user, key, secret.trim()) }
  } else if (kind === 'apikey') {
    const apiKey = secret.trim()
    body = { username: username.trim(), secret: await sealSecret(user, key, moebooruKeyPrefix + apiKey), apiKey }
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

export type SyncProgress = (stage: 'reading' | 'importing', count: number, total?: number) => void

/**
 * Imports the board's favorites into Tanaka and returns how many were new.
 * Recent reads only the newest page. Nothing is removed on either side.
 */
export async function syncFavoritesNow(key: string, recent = false, progress: SyncProgress = () => {}) {
  const { auth, user } = signedIn()
  const board = listedBoard(key)
  const account = board.account
  if (!account) throw new Error('Connect an account on this board first.')
  const secret = await openSecret(user, key, account.secret)
  const reading = (count: number) => progress('reading', count)
  const tags: PostTags[] = []
  const items = board.family === 'danbooru2'
    ? await danbooruFavorites(board, account, secret, recent, reading, tags)
    : await moebooruFavorites(key, secret, recent, reading, tags)
  const oldestFirst = items.reverse()
  let imported = 0
  let floor: number | undefined
  for (let start = 0; ; start += importChunk) {
    const final = start + importChunk >= oldestFirst.length
    progress('importing', Math.min(start, oldestFirst.length), oldestFirst.length)
    const part = await tanakaRequest<{ imported: number; floor?: number }>(accountPath(key) + '/sync', 'POST',
      { items: oldestFirst.slice(start, start + importChunk), floor, final }, auth.csrfToken)
    imported += part.imported
    floor = part.floor ?? floor
    if (final) break
  }
  recentChecks.set(`${user}:${key}`, Date.now())
  // Once the favorites are in, their tags can be stored for search.
  rememberPostTags(tags)
  void flushPostTags()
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

export async function setFavoriteSync(key: string, enabled: boolean, progress?: SyncProgress) {
  const { auth } = signedIn()
  const account = listedBoard(key).account
  if (!account) throw new Error('Connect an account on this board first.')
  await tanakaRequest(accountPath(key) + '/sync', 'PUT', { enabled }, auth.csrfToken)
  updateAccount(key, { ...account, syncFavorites: enabled })
  return enabled ? syncFavoritesNow(key, false, progress) : 0
}

export async function setRelayReads(key: string, enabled: boolean) {
  const { auth } = signedIn()
  const account = listedBoard(key).account
  if (!account) throw new Error('Connect an account on this board first.')
  await tanakaRequest(accountPath(key) + '/relay-reads', 'PUT', { enabled }, auth.csrfToken)
  updateAccount(key, { ...account, allowRelayReads: enabled })
}

/**
 * Changes a Tanaka favorite. With favorite sync on, the board is written
 * first, so a rejected board write leaves both sides unchanged.
 */
/** True when a favorite on this board is also written to the board's own account. */
export function syncsFavorites(key: string) {
  const board = resolveBoard(key)
  return Boolean(board && !board.aggregate && board.account?.syncFavorites)
}

/** Tags sent with a favorite are stored with it, for favorites search. */
export function writeFavorite(key: string, postId: number, wanted: boolean, tags?: PostTags) {
  return withVault(() => writeFavoriteUnlocked(key, postId, wanted, tags))
}

async function writeFavoriteUnlocked(key: string, postId: number, wanted: boolean, tags?: PostTags) {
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
  return (await tanakaRequest<{ favorite: boolean }>(path, 'PUT', { favorite: wanted, secret, tags }, auth.csrfToken)).favorite
}

// Comments are written to Danbooru2 boards with the connected account, from
// the browser like favorites. Moebooru boards are not offered yet. A failed
// write keeps the draft; nothing is queued, since a comment sent later can be
// out of its conversation.

/** The board account comments are written with, when the board allows it here. */
export function commentAccount(key: string) {
  const board = resolveBoard(key)
  if (!board || board.aggregate || board.family !== 'danbooru2' || !board.account || !useAuthStore().user) return undefined
  return board.account
}

async function commentCredential(key: string) {
  const { user } = signedIn()
  const board = resolveBoard(key)
  const account = commentAccount(key)
  if (!board || board.aggregate || !account) throw new Error('Connect an account for this board to comment.')
  return { board, account, apiKey: await openSecret(user, key, account.secret) }
}

async function boardError(response: Response, host: string, doing: string) {
  // Danbooru explains a refused write in JSON ("message" or field errors).
  const detail = await response.json().catch(() => undefined)
  const reasons = typeof detail?.message === 'string' ? [detail.message]
    : detail?.errors && typeof detail.errors === 'object' ? Object.values(detail.errors).flat().map(String) : []
  return new Error(`${host} did not ${doing}${reasons.length ? `: ${reasons.join(' ')}` : ` (HTTP ${response.status}).`}`)
}

/** Posts a comment and returns it as the board stored it. */
export function postComment(key: string, postId: number, body: string) {
  return withVault(async (): Promise<PostComment> => {
    const { board, account, apiKey } = await commentCredential(key)
    const url = danbooruUrl(board.base, '/comments.json', account.username, apiKey)
    const form = new URLSearchParams({ 'comment[post_id]': String(postId), 'comment[body]': body })
    const response = await danbooruRequest(url, { method: 'POST', body: form }, board.key)
    if (!response.ok) throw await boardError(response, board.key, 'post the comment')
    const row = await response.json().catch(() => undefined)
    const id = Number(row?.id)
    if (!Number.isSafeInteger(id) || id <= 0) throw new Error(`${board.key} did not confirm the comment.`)
    return {
      id,
      author: account.username,
      authorId: account.userId,
      body: typeof row.body === 'string' ? row.body : body,
      score: typeof row.score === 'number' ? row.score : 0,
      createdAt: typeof row.created_at === 'string' ? row.created_at : new Date().toISOString(),
      deleted: false,
      sticky: false
    }
  })
}

/** Deletes one of the account's own comments; Danbooru keeps it as deleted. */
export function deleteComment(key: string, commentId: number) {
  return withVault(async () => {
    const { board, account, apiKey } = await commentCredential(key)
    const url = danbooruUrl(board.base, `/comments/${commentId}.json`, account.username, apiKey)
    const response = await danbooruRequest(url, { method: 'POST', body: new URLSearchParams({ _method: 'delete' }) }, board.key)
    // 404: already gone.
    if (!response.ok && response.status !== 404) throw await boardError(response, board.key, 'delete the comment')
  })
}
