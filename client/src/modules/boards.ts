import { boardBase } from '@/modules/boardAddress'
import { computed, shallowRef, watch } from 'vue'
import ZenBridge, { BoardHttpError, BoardNetworkError, Danbooru2, Moebooru, type BooruResult } from 'zen-bridge'
import { gated, type Lane } from '@/modules/boardGate'
import { postPoolIds } from '@/modules/postPools'
import { DanbooruBoard, MoebooruBoard, type Post, type PostComments, type PostCursor, type PoolInfo, type PoolFilters } from '@/modules/safebooru'
import { tanakaRequest } from '@/modules/tanakaApi'
import { offlineStatus } from '@/modules/offlineStatus'
import { useAuthStore } from '@/stores/auth'
import { loadVault, lockVault, openSecret, requestUnlock, vaultState, waitForVault } from '@/modules/vault'
import { ratingTerms, searchOrder, type SearchFilters } from '@/modules/searchQuery'
import type { Artist } from '@/modules/artistLinks'

export type BoardFamily = 'danbooru2' | 'moebooru'

export interface BoardAccount {
  username: string
  userId: number
  syncFavorites: boolean
  allowRelayReads?: boolean
  /** Encrypted in the browser with the vault key; see vault.ts. */
  secret: string
}

// A board is named by its key: the host, plus any path with "/" written as
// "~". Keys appear in post URLs (/posts/danbooru.donmai.us/123) and in every
// stored record, so links and shared albums work for anyone.
export type BoardRelayStatus = 'ok' | 'blocked' | 'challenge' | 'unreachable'

export interface BoardDefinition {
  key: string
  base: string
  family: BoardFamily
  account?: BoardAccount
  relayStatus?: BoardRelayStatus
  relayCheckedAt?: string
  corsReads?: boolean
  corsCheckedAt?: string
}

export function boardKey(base: string) {
  const url = new URL(base)
  return url.host.toLowerCase() + url.pathname.replace(/\/+$/, '').replaceAll('/', '~')
}

const keyPattern = /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:[0-9]{1,5})?(~[A-Za-z0-9._-]+)*$/
export function validBoardKey(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 255 && keyPattern.test(value)
}

function preset(base: string, family: BoardFamily, label: string, note: string) {
  return { key: boardKey(base), base, family, label, note }
}

// Well-known boards offered for one-click adding. Their family is known, so
// links to them resolve without detection.
export const boardCatalog = [
  preset('https://safebooru.donmai.us', 'danbooru2', 'Safebooru', 'Danbooru without questionable or explicit posts'),
  preset('https://danbooru.donmai.us', 'danbooru2', 'Danbooru', 'The full Danbooru archive'),
  preset('https://konachan.net', 'moebooru', 'Konachan.net', 'Wallpapers, safe-rated mirror'),
  preset('https://konachan.com', 'moebooru', 'Konachan.com', 'Wallpapers'),
  preset('https://yande.re', 'moebooru', 'yande.re', 'High-resolution scans'),
  ...(import.meta.env.DEV ? [preset('https://testbooru.donmai.us', 'danbooru2', 'Testbooru', 'Danbooru test instance for development')] : [])
]

// Danbooru replaces Safebooru as the first board: Safebooru's Cloudflare
// challenge blocks browser reads often enough to make the start page fail.
// Safebooru stays in the catalog for anyone who adds it.
const defaultKeys = ['danbooru.donmai.us']

// Moebooru boards hash the password with a site-specific salt before sending it.
export const moebooruSalts: Record<string, string> = {
  'konachan.com': 'So-I-Heard-You-Like-Mupkids-?--{}--',
  'konachan.net': 'So-I-Heard-You-Like-Mupkids-?--{}--',
  'yande.re': 'choujin-steiner--{}--'
}
/** Every board can connect an account: Moebooru with an API key, or a password where Tanaka knows the salt. */
export function canConnectAccount(board: BoardDefinition) {
  return board.family === 'danbooru2' || board.family === 'moebooru'
}

/** Whether Tanaka can sign in to this Moebooru board with a password, which it hashes with the board's salt. */
export function moebooruPasswordSignIn(board: BoardDefinition) {
  return board.family === 'moebooru' && board.key.split('~')[0] in moebooruSalts
}

/** A stored Moebooru secret with this prefix is an API key; any other is the salted password hash. */
export const moebooruKeyPrefix = 'apikey:'

export function boardLabel(key: string) {
  return boardCatalog.find((board) => board.key === key)?.label ?? key.replaceAll('~', '/')
}

// Guests keep their board list in this browser; accounts keep it on the server.
const guestKey = 'tanaka-boards'
function readGuestBoards(): BoardDefinition[] {
  try {
    const saved = JSON.parse(localStorage.getItem(guestKey) ?? 'null')
    if (Array.isArray(saved)) {
      return saved.flatMap((item) => {
        const base = typeof item?.base === 'string' ? boardBase(item.base) : undefined
        return base && (item.family === 'danbooru2' || item.family === 'moebooru')
          ? [{ key: boardKey(base), base, family: item.family as BoardFamily }] : []
      })
    }
  } catch {
    // Fall back to the defaults.
  }
  return boardCatalog.filter((board) => defaultKeys.includes(board.key)).map(({ key, base, family }) => ({ key, base, family }))
}
function writeGuestBoards(list: BoardDefinition[]) {
  try {
    localStorage.setItem(guestKey, JSON.stringify(list.map(({ base, family }) => ({ base, family }))))
  } catch {
    // The list still applies until the page reloads.
  }
}

const savedBoards = shallowRef<BoardDefinition[]>(readGuestBoards())
const accountList = shallowRef(false)
const visiting = shallowRef(new Map<string, BoardDefinition>())
let requestedUser: number | undefined
let pendingProfile: Promise<void> | undefined

// A board is read directly when it allows it. Boards without CORS headers, or
// plain HTTP boards on an HTTPS site, fall back to a relay through the
// owner's Tanaka session; the choice is remembered for the browser session.
// Media always loads straight from the board.
function proxyBase(definition: BoardDefinition, listed: boolean, shareToken?: string) {
  const key = encodeURIComponent(definition.key)
  if (listed) return `${location.origin}/tanaka-api/profile/boards/${key}/api`
  if (useAuthStore().user) return `${location.origin}/tanaka-api/profile/relay/${definition.family}/${key}`
  if (shareToken) return `${location.origin}/tanaka-api/albums/shared/${encodeURIComponent(shareToken)}/relay/${key}`
  return `${location.origin}/tanaka-api/profile/relay/${definition.family}/${key}`
}

export const boardRetryDelays = [1000, 3000, 6000] as const

const routeKey = 'tanaka-board-relay:'
const relayRetryMs = 5 * 60 * 1000
function relayed(key: string) {
  try {
    const stored = sessionStorage.getItem(routeKey + key)
    if (!stored) return false
    const at = Number(stored)
    if (Number.isFinite(at) && at > 0 && Date.now() - at < relayRetryMs) return true
    sessionStorage.removeItem(routeKey + key)
    return false
  } catch {
    return false
  }
}
function rememberRelay(key: string) {
  try {
    sessionStorage.setItem(routeKey + key, String(Date.now()))
  } catch {
    // The relay is still used for this request.
  }
}
function forgetRelay(key: string) {
  try {
    sessionStorage.removeItem(routeKey + key)
  } catch {
    // Ignore storage failures.
  }
}

/** A board that refuses reads from this site can still be read through Tanaka after signing in. */
export function needsSignInToRead(reason: unknown) {
  return reason instanceof BoardNetworkError && !useAuthStore().user
}

function mediaFixer(apiBase: string, base: string) {
  const fix = (url?: string) => {
    if (!url) return url
    if (url.startsWith(apiBase + '/')) return base + url.slice(apiBase.length)
    if (url.startsWith(location.origin + '/')) return new URL(url.slice(location.origin.length), base).href
    return url
  }
  return (post: Post): Post => ({
    ...post,
    files: { ...post.files, full: fix(post.files.full), preview: fix(post.files.preview), sample: fix(post.files.sample) }
  })
}

type Adapter = DanbooruBoard | MoebooruBoard

/** Wiki titles are tag names: lower case, with underscores for spaces. */
export function wikiTitle(value: string) {
  return value.trim().toLowerCase().replace(/\s+/g, '_')
}

// A board refuses a read with 401 or 403 when the key is bad or revoked, and
// with 422 when the query is past the limit for the caller (tags, for example).
// Those statuses decide whether the page offers to unlock or connect an account.
function refused(reason: unknown): reason is BoardHttpError {
  return reason instanceof BoardHttpError && [401, 403, 422].includes(reason.status)
}

type AccountHint = 'unlock' | 'connect'
const accountHints = new WeakMap<object, AccountHint>()

/** What the user can do about a failed board read: unlock the vault or connect an account. */
export function accountHint(reason: unknown): AccountHint | undefined {
  return typeof reason === 'object' && reason !== null ? accountHints.get(reason) : undefined
}

// listed: the board is in the signed-in user's server list. Other boards relay
// through the linked-board route (signed in) or a shared album's scoped relay
// (guest viewing a shared album).
function connectBoard(definition: BoardDefinition, listed: boolean, shareToken?: string) {
  const { key, base, family } = definition
  const danbooru = family === 'danbooru2'
  const adapterFor = (url: string) => danbooru ? new DanbooruBoard(url) : new MoebooruBoard(url)
  const direct = adapterFor(base)
  const relayBase = proxyBase(definition, listed, shareToken)
  const relay = listed || useAuthStore().user || shareToken ? adapterFor(relayBase) : undefined
  const fromRelay = mediaFixer(relayBase, base)

  function currentAccount() {
    const saved = savedBoards.value.find((item) => item.key === key)
    return saved ? saved.account : definition.account
  }

  // Direct reads use the account when the vault is unlocked, which lifts the
  // board's guest limits. Signed relay reads run only when the user opted in.
  async function signedAdapter(): Promise<Adapter | undefined> {
    const account = currentAccount()
    const owner = useAuthStore().user?.id
    if (!account || owner === undefined || vaultState.value !== 'unlocked') return undefined
    try {
      const adapter = adapterFor(base)
      adapter.signIn(account.username, await openSecret(owner, key, account.secret))
      return adapter
    } catch {
      return undefined
    }
  }

  async function signedRelayAdapter(): Promise<Adapter | undefined> {
    const auth = useAuthStore()
    const account = currentAccount()
    if (!listed || !relay || !account?.allowRelayReads || auth.user === null || !auth.csrfToken || vaultState.value !== 'unlocked') {
      return undefined
    }
    try {
      const adapter = adapterFor(relayBase)
      adapter.signInViaRelay(account.username, await openSecret(auth.user.id, key, account.secret), auth.csrfToken)
      return adapter
    } catch {
      return undefined
    }
  }

  async function handleRefusal<T>(reason: BoardHttpError, usedSigned: boolean, work: (adapter: Adapter) => Promise<T>) {
    if (usedSigned) {
      // The account was refused: a bad key is worth reconnecting. A 422 is
      // the account's own limit and is shown as it is.
      if (reason.status !== 422) accountHints.set(reason, 'connect')
      throw reason
    }
    const owner = useAuthStore().user
    if (currentAccount() && owner && vaultState.value === 'locked') {
      // The board refused the guest request. Unlock to retry as the account.
      if (await requestUnlock()) {
        const retry = await signedAdapter()
        if (retry) return { value: await work(retry), relayed: false }
      }
      accountHints.set(reason, 'unlock')
    } else if (owner && listed && canConnectAccount(definition)) {
      accountHints.set(reason, 'connect')
    }
    throw reason
  }

  // Every read goes through the board gate: a board gets a bounded number of
  // requests, and background work (copying favorites) yields to the page.
  function read<T>(work: (adapter: Adapter) => Promise<T>, signal?: AbortSignal, lane: Lane = 'foreground') {
    return gated(key, lane, () => readUngated(work, signal), signal)
  }

  async function readUngated<T>(work: (adapter: Adapter) => Promise<T>, signal?: AbortSignal) {
    signal?.throwIfAborted()
    const auth = useAuthStore()
    if (!auth.loaded) {
      await auth.ensureSession()
      signal?.throwIfAborted()
    }
    if (auth.user) {
      if (pendingProfile) await pendingProfile
      await waitForVault()
      signal?.throwIfAborted()
    }
    const signed = await signedAdapter()
    // Signed reads always try direct first unless the user explicitly allowed
    // Tanaka to read with their account over the relay.
    if (relay && !signed && relayed(key)) {
      const relaySigned = await signedRelayAdapter()
      try {
        return { value: await work(relaySigned ?? relay), relayed: true }
      } catch (reason) {
        signal?.throwIfAborted()
        if (refused(reason)) return await handleRefusal(reason, Boolean(relaySigned), work)
        throw reason
      }
    }
    try {
      const value = await work(signed ?? direct)
      forgetRelay(key)
      return { value, relayed: false }
    } catch (reason) {
      signal?.throwIfAborted()
      if (refused(reason)) return await handleRefusal(reason, Boolean(signed), work)
      if (!relay || !(reason instanceof BoardNetworkError)) throw reason
      rememberRelay(key)
      const relaySigned = await signedRelayAdapter()
      try {
        return { value: await work(relaySigned ?? relay), relayed: true }
      } catch (relayReason) {
        signal?.throwIfAborted()
        if (refused(relayReason)) return await handleRefusal(relayReason, Boolean(relaySigned), work)
        throw relayReason
      }
    }
  }
  async function readPosts(work: (adapter: Adapter) => Promise<Post[]>, lane: Lane = 'foreground', signal?: AbortSignal) {
    const result = await read(work, signal, lane)
    return result.relayed ? result.value.map(fromRelay) : result.value
  }

  return {
    ...definition,
    label: boardLabel(key),
    aggregate: false,
    async post(postId: number, lane: Lane = 'foreground') {
      const result = await read((adapter) => adapter.post(postId), undefined, lane)
      return result.relayed ? fromRelay(result.value) : result.value
    },
    posts: (tags: string[], limit: number, lane: Lane = 'foreground') => readPosts((adapter) => adapter.posts({ tags, limit }), lane),
    /** A post's parent, siblings and children. */
    async relations(post: Post) {
      const { value, relayed } = await read((adapter) => adapter.relations(post))
      if (!relayed) return value
      return {
        ...value,
        parent: value.parent && fromRelay(value.parent),
        siblings: value.siblings.map(fromRelay),
        children: value.children.map(fromRelay)
      }
    },
    async poolDetail(id: number) {
      return (await read(adapter => adapter.poolDetail(id))).value
    },
    poolPosts(id: number, page: number, limit: number, lane: Lane = 'foreground', signal?: AbortSignal) {
      return readPosts(adapter => adapter.posts({ tags: [`pool:${id}`], page, limit }), lane, signal)
    },
    async listPools(filters: PoolFilters, page: number) {
      return (await read((adapter) => adapter.listPools(filters, page))).value
    },
    /** The pools a post belongs to, each with the ids of its posts in order. */
    async postPools(post: Post) {
      const { value } = await read(async (adapter) => {
        if (adapter instanceof DanbooruBoard) return adapter.postPools(post.id)
        const found = await Promise.all(postPoolIds(post).map((id) => adapter.poolInfo(id).catch(() => undefined)))
        return found.filter((pool): pool is PoolInfo => Boolean(pool))
      })
      return value
    },
    /** Why and when the board deleted or removed a post, when it says. */
    async statusDetail(post: Post) {
      return (await read((adapter) => adapter.statusDetail(post))).value
    },
    postUrl: (postId: number) => base + (danbooru ? '/posts/' : '/post/show/') + postId,
    wikiUrl: (title: string) => base + (danbooru ? '/wiki_pages/' : '/wiki/show?title=') + encodeURIComponent(title),
    /** The wiki page titled exactly like the tag, or undefined when the board has none. */
    async wiki(title: string) {
      const wanted = wikiTitle(title)
      const { value } = await read((adapter) => danbooru
        ? adapter.wikis({ title: wanted })
        // Moebooru only searches; the exact page is picked from the matches.
        : adapter.wikis({ contentMatches: wanted }))
      return value.find((page) => wikiTitle(page.title) === wanted && page.active !== false)
    },
    /** The board's artist entry for an artist tag: other names and links. */
    artist: async (name: string) => (await read((adapter) => adapter.artistEntry(wikiTitle(name)))).value,
    artistUrl: (name: string) => base + (danbooru ? '/artists/show_or_new?name=' : '/artist?name=') + encodeURIComponent(wikiTitle(name)),
    /** The tag's category in Danbooru's numbering, or undefined when the board does not say. */
    tagCategory: async (name: string) => (await read((adapter) => adapter.tagCategory(wikiTitle(name)))).value,
    /** Several tags' categories at once; Danbooru only, in batches that keep the address short. */
    tagCategories: danbooru
      ? async (names: string[]) => {
        const found = new Map<string, number>()
        for (const batch of nameBatches(names)) {
          const { value } = await read((adapter) => (adapter as DanbooruBoard).tagCategories(batch))
          value.forEach((category, name) => found.set(name, category))
        }
        return found
      }
      : undefined,
    /** Board-wide post counts (and categories) of several tags; Danbooru only. */
    tagCounts: danbooru
      ? async (names: string[]) => {
        const found = new Map<string, { category: number; count: number }>()
        for (const batch of nameBatches(names)) {
          const { value } = await read((adapter) => (adapter as DanbooruBoard).tagCounts(batch))
          value.forEach((info, name) => found.set(name, info))
        }
        return found
      }
      : undefined,
    /** The artist's commentary on a post; Danbooru only. */
    artistCommentary: danbooru
      ? async (postId: number) => (await read((adapter) => (adapter as DanbooruBoard).artistCommentary(postId))).value
      : undefined,
    async notes(postId: number) {
      return (await read(adapter => adapter instanceof DanbooruBoard ? adapter.postNotes(postId) : adapter.notes({ postId }))).value
    },
    /** The post's comments, oldest first. */
    async comments(postId: number) {
      return (await read((adapter) => adapter.postComments(postId))).value
    },
    mediaAssets: danbooru
      ? async (ids: number[]) => (await read((adapter) => (adapter as DanbooruBoard).mediaAssets(ids))).value
      : undefined,
    async suggestTags(query: string, signal: AbortSignal) {
      return (await read((adapter) => adapter.suggestTags(query, signal), signal)).value
    },
    searchPosts(terms: string[], filters: SearchFilters, page: number | PostCursor, limit: number) {
      return readPosts((adapter) => {
        if (adapter instanceof DanbooruBoard) return adapter.searchPosts(terms, filters, page, limit)
        if (typeof page !== 'number') throw new TypeError('Moebooru uses numbered pages.')
        const rated = terms.some((term) => /^-?rating:/i.test(term)) ? [] : ratingTerms('moebooru', filters.ratings)
        return adapter.posts({ tags: [...terms, ...rated], page, limit })
      })
    }
  }
}

export type Board = ReturnType<typeof connectBoard>

/** The boards in the user's list, in their order. */
export const boards = computed(() => savedBoards.value.map((board) => connectBoard(board, accountList.value)))
export const defaultBoard = computed(() => boards.value[0])

// "All boards" searches every listed board at once. Each result remembers the
// board it came from, and posts shared between boards (same md5) appear once.
/** Tag names in batches that keep a request's address short. */
function nameBatches(names: string[]) {
  const batches: string[][] = [[]]
  for (const name of names) {
    const batch = batches.at(-1)!
    if (batch.length >= 100 || batch.join(',').length + name.length > 1200) batches.push([name])
    else batch.push(name)
  }
  return batches.filter((list) => list.length)
}

export const everywhereId = 'all'
const postBoards = new WeakMap<Post, string>()
export const everywhereFailures = shallowRef<string[]>([])

export function postBoard(post: Post) {
  return postBoards.get(post)
}

export function tagPostBoard(post: Post, board: string) {
  postBoards.set(post, board)
  return post
}

function uniquePost(current: Post, seen: Post[]) {
  return !current.md5 || ZenBridge.builtInComparers.posts(current, seen)
}

function interleave(lists: Post[][], byDate: boolean) {
  if (byDate) {
    const time = (post: Post) => Date.parse(String(post.createdAt ?? '')) || 0
    return lists.flat().sort((a, b) => time(b) - time(a))
  }
  const merged: Post[] = []
  for (let index = 0; lists.some((list) => index < list.length); index++) {
    for (const list of lists) if (index < list.length) merged.push(list[index])
  }
  return merged
}

const everywhere = computed(() => {
  const sources = boards.value
  const suggester = sources.find((board) => board.family === 'danbooru2') ?? sources[0]
  return {
    key: everywhereId,
    base: '',
    family: 'danbooru2' as BoardFamily,
    account: undefined,
    label: 'All boards',
    aggregate: true,
    post: (): Promise<Post> => Promise.reject(new Error('Open a post from its own board.')),
    posts: async (): Promise<Post[]> => [],
    relations: async () => ({ siblings: [] as Post[], children: [] as Post[], complete: true }),
    poolDetail: async () => undefined,
    poolPosts: async () => [],
    listPools: async () => [],
    postPools: async (): Promise<PoolInfo[]> => [],
    statusDetail: async (): Promise<undefined> => undefined,
    postUrl: () => '',
    wikiUrl: () => '',
    wiki: async () => undefined,
    artistCommentary: undefined,
    notes: async () => [],
    comments: async (): Promise<PostComments> => ({ comments: [], capped: false }),
    mediaAssets: undefined,
    tagCategories: undefined,
    tagCounts: undefined,
    artist: async (): Promise<Artist | undefined> => undefined,
    artistUrl: () => '',
    tagCategory: async (): Promise<number | undefined> => undefined,
    suggestTags: suggester?.suggestTags,
    async searchPosts(terms: string[], filters: SearchFilters, page: number | PostCursor, limit: number) {
      if (typeof page !== 'number') throw new TypeError('All boards use numbered pages.')
      if (!sources.length) return []
      const search = (board: Board) =>
        board.searchPosts(terms, board.family === 'danbooru2' ? filters : { sort: 'newest', ratings: filters.ratings }, page, limit)
      // One board failing should not hide the rest, so each gets a second try on its own.
      const settled = await Promise.allSettled(sources.map((board) =>
        search(board).catch(() => new Promise<Post[]>((resolve) => setTimeout(resolve, 1200)).then(() => search(board)))))
      const results = settled.map((result, index): BooruResult<Post> => {
        const base = sources[index].key
        return result.status === 'fulfilled'
          ? { base, status: 'ok', data: result.value }
          : { base, status: 'error', data: result.reason }
      })
      const failed = results.filter((result) => result.status === 'error')
      everywhereFailures.value = failed.map((result) => boardLabel(result.base))
      if (failed.length === results.length && failed[0]) throw failed[0].data
      const unique = new ZenBridge([]).dedupe<Post>(results, uniquePost)
      const lists = unique.filter((result) => result.status === 'ok').map((result) => {
        const posts = result.data
        for (const post of posts) postBoards.set(post, result.base)
        return posts
      })
      // Without an order of their own, posts from every board merge by date.
      const order = searchOrder(terms)
      return interleave(lists, filters.sort === 'newest' && (!order || order === 'id_desc'))
    }
  }
})

export type AnyBoard = Board | typeof everywhere.value

/**
 * Finds a board by key without network access: the user's list first, then
 * the catalog and boards detected earlier. Undefined selects the default board.
 */
export function resolveBoard(value: unknown): AnyBoard | undefined {
  if (value === everywhereId) return everywhere.value
  if (value === undefined || value === null || value === '') return defaultBoard.value
  if (!validBoardKey(value)) return
  const saved = boards.value.find((board) => board.key === value)
  if (saved) return saved
  const known = boardCatalog.find((board) => board.key === value) ?? visiting.value.get(value)
  return known && connectBoard(known, false)
}

const detecting = new Map<string, Promise<Board | undefined>>()

/**
 * Registers custom boards returned with an album or shared album so viewers
 * and members can resolve them immediately without guessing https or running
 * live detection.
 */
export function rememberAlbumBoards(map?: Record<string, {
  base: string
  family: BoardFamily
  relayStatus?: BoardRelayStatus
  relayCheckedAt?: string
  corsReads?: boolean
  corsCheckedAt?: string
}>) {
  if (!map) return
  let next: Map<string, BoardDefinition> | undefined
  for (const [key, info] of Object.entries(map)) {
    if (!validBoardKey(key) || !info?.base || (info.family !== 'danbooru2' && info.family !== 'moebooru')) continue
    if (savedBoards.value.some((board) => board.key === key)) continue
    if (boardCatalog.some((board) => board.key === key)) continue
    if (visiting.value.has(key)) continue
    next ??= new Map(visiting.value)
    next.set(key, {
      key,
      base: info.base,
      family: info.family,
      relayStatus: info.relayStatus,
      relayCheckedAt: info.relayCheckedAt,
      corsReads: info.corsReads,
      corsCheckedAt: info.corsCheckedAt
    })
  }
  if (next) visiting.value = next
}

function resolveSharedAlbumBoard(key: string, shareToken: string): Board | undefined {
  if (!validBoardKey(key)) return
  if (useAuthStore().user) {
    const found = resolveBoard(key)
    return found && !found.aggregate ? found : undefined
  }
  const definition = savedBoards.value.find((board) => board.key === key)
    ?? boardCatalog.find((board) => board.key === key)
    ?? visiting.value.get(key)
  return definition && connectBoard(definition, false, shareToken)
}

/** Resolves a board, waiting for the account list and detecting unknown boards. */
export function ensureBoard(key: string, shareToken?: string): Promise<AnyBoard | undefined> {
  if (shareToken && !useAuthStore().user) {
    const shared = resolveSharedAlbumBoard(key, shareToken)
    if (shared) return Promise.resolve(shared)
    return ensureBoard(key).then((found) => found && !found.aggregate ? resolveSharedAlbumBoard(key, shareToken) ?? found : found)
  }
  const found = resolveBoard(key)
  if (found || !validBoardKey(key)) return Promise.resolve(found)
  let pending = detecting.get(key)
  if (!pending) {
    pending = (async () => {
      await pendingProfile
      const listed = resolveBoard(key)
      if (listed) return listed as Board
      const base = 'https://' + key.replaceAll('~', '/')
      try {
        const family = await detectBoard(base)
        visiting.value = new Map(visiting.value).set(key, { key, base, family })
        return resolveBoard(key) as Board
      } catch {
        detecting.delete(key)
      }
    })()
    detecting.set(key, pending)
  }
  return pending
}

export function postLink(board: string, id: number) {
  return { name: 'post', params: { board, id } }
}

export function poolLink(board: string, id: number) {
  return { name: 'pool', params: { id }, query: { board } }
}

export function galleryLink(board: string, query: Record<string, string | undefined> = {}) {
  return { name: 'posts', query: { board, ...query } }
}

export function watchBoardProfile() {
  const auth = useAuthStore()
  watch(() => auth.user?.id, (id) => {
    requestedUser = id
    pendingProfile = undefined
    if (id === undefined) {
      accountList.value = false
      savedBoards.value = readGuestBoards()
      void lockVault()
    } else {
      void loadVault(id)
      void loadBoardProfile()
    }
  }, { immediate: true, flush: 'sync' })
  watch(() => offlineStatus.online, (online) => {
    if (online && requestedUser !== undefined && !accountList.value) void loadBoardProfile()
  })
}

export function loadBoardProfile() {
  if (pendingProfile) return pendingProfile
  const user = requestedUser
  if (user === undefined) return Promise.resolve()
  const request = tanakaRequest<BoardDefinition[]>('/profile/boards').then((rows) => {
    if (requestedUser === user && pendingProfile === request) {
      savedBoards.value = rows
      accountList.value = true
    }
  }).catch(() => {
    // Browsing stays available with the boards already listed.
  }).finally(() => {
    if (pendingProfile === request) pendingProfile = undefined
  })
  pendingProfile = request
  return request
}

function signedIn() {
  const auth = useAuthStore()
  return auth.user ? auth : undefined
}

function replaceBoard(row: BoardDefinition) {
  const list = savedBoards.value
  const index = list.findIndex((board) => board.key === row.key)
  savedBoards.value = index === -1 ? [...list, row] : list.map((board, at) => at === index ? row : board)
}

export async function addBoard(base: string, family: BoardFamily) {
  const auth = signedIn()
  if (!auth) {
    const row = { key: boardKey(base), base, family }
    if (savedBoards.value.some((board) => board.key === row.key && board.family !== family)) {
      throw new Error('This board is already listed with a different board type.')
    }
    replaceBoard({ ...row, ...savedBoards.value.find((board) => board.key === row.key) })
    writeGuestBoards(savedBoards.value)
    return row.key
  }
  const user = auth.user?.id
  await loadBoardProfile()
  const row = await tanakaRequest<BoardDefinition>('/profile/boards', 'POST', { base, family }, auth.csrfToken)
  if (auth.user?.id !== user) throw new Error('The active account changed.')
  replaceBoard({ ...savedBoards.value.find((board) => board.key === row.key), ...row })
  return row.key
}

export async function removeBoard(key: string) {
  const auth = signedIn()
  if (auth) await tanakaRequest('/profile/boards/' + encodeURIComponent(key), 'DELETE', undefined, auth.csrfToken)
  savedBoards.value = savedBoards.value.filter((board) => board.key !== key)
  if (!auth) writeGuestBoards(savedBoards.value)
}

export function updateAccount(key: string, account: BoardAccount | undefined) {
  const board = savedBoards.value.find((item) => item.key === key)
  if (board) replaceBoard({ ...board, account })
}

async function detectDirect(base: string): Promise<BoardFamily> {
  const adapters = [
    { family: 'danbooru2' as const, adapter: new Danbooru2(base) },
    { family: 'moebooru' as const, adapter: new Moebooru(base) }
  ]
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      Promise.any(adapters.map(async ({ family, adapter }) => {
        const posts = await adapter.posts({ limit: 1 })
        if (!Array.isArray(posts)) throw new TypeError('Not a post list.')
        return family
      })),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Board detection timed out.')), 5000)
      })
    ])
  } finally {
    clearTimeout(timer)
  }
}

// Detection tries the board directly first, then asks the server, which can
// reach boards that do not allow reads from this site.
export async function detectBoard(base: string): Promise<BoardFamily> {
  try {
    return await detectDirect(base)
  } catch (reason) {
    const auth = signedIn()
    if (!auth) throw reason
    const result = await tanakaRequest<{ family: BoardFamily }>('/profile/boards/detect', 'POST', { base }, auth.csrfToken)
    return result.family
  }
}
