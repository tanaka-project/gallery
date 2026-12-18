import { reactive } from 'vue'
import { resolveBoard } from '@/modules/boards'
import { fetchPosts, postsRead, type AlbumItem } from '@/modules/albums'
import { storedPosts } from '@/modules/postCache'
import { favoriteKey, mirror } from '@/modules/accountMirror'
import { offlineStatus } from '@/modules/offlineStatus'
import { tanakaRequest } from '@/modules/tanakaApi'
import type { Post } from '@/modules/safebooru'
import { parseRatings, parseTagQuery, ratingOptions, type SearchRating } from '@/modules/searchQuery'
import { useAuthStore } from '@/stores/auth'

// Favorites search runs on the server, over a copy of the tags of the posts
// each user saved (see server/favorite_search.go). The browser reads posts
// from the boards anyway, so it sends their tags along: posts read for a
// grid, favorites read by a board sync, and in the background the favorites
// that have no tags yet.

export type FavoriteSort = 'newest' | 'oldest' | 'posted'

/** The search's scope for favorites, beside the board keys in the board choice. */
export const favoritesScope = 'favorites'

export const favoriteSortOptions = [
  { value: 'newest', label: 'Recently favorited' },
  { value: 'oldest', label: 'First favorited' },
  { value: 'posted', label: 'Newest posts' }
] as const satisfies readonly { value: FavoriteSort; label: string }[]

export interface FavoriteFacet { tag: string; count: number }

export interface FavoriteFacets {
  artist: FavoriteFacet[]
  copyright: FavoriteFacet[]
  character: FavoriteFacet[]
  general: FavoriteFacet[]
}

export interface FavoriteSearchResult {
  items: AlbumItem[]
  /** Favorites per board, counted as if no board were chosen. */
  boards: { board: string; count: number }[]
  /** Favorites whose tags Tanaka has not read yet; they cannot match tags. */
  waiting: number
  facets: FavoriteFacets
}

export interface FavoriteSearch {
  tags: string[]
  /** Allowed ratings; undefined allows every rating. */
  ratings?: SearchRating[]
  boards: string[]
  sort: FavoriteSort
}

export interface PostTags {
  board: string
  postId: number
  rating?: string
  tags: string
  artists?: string
  characters?: string
  copyrights?: string
  metas?: string
  posted?: number
}

/**
 * Reads a favorites search from the page's address. Unlike a board search,
 * an absent rating allows every rating: favorites are the user's own picks.
 */
export function favoriteSearchFrom(query: Record<string, unknown>): FavoriteSearch {
  const sort = favoriteSortOptions.find((option) => option.value === query.sort)?.value ?? 'newest'
  const boards = typeof query.board === 'string' ? query.board.split(',').filter(Boolean) : []
  return { tags: parseTagQuery(query.tags), ratings: parseRatings(query.rating), boards: [...new Set(boards)], sort }
}

/** The address query of a favorites search; defaults are left out. */
export function favoriteSearchQuery(search: FavoriteSearch) {
  const ratings = search.ratings && search.ratings.length < ratingOptions.length ? search.ratings : undefined
  return {
    tags: search.tags.length ? search.tags.join(' ') : undefined,
    rating: ratings?.join(','),
    board: search.boards.length ? search.boards.join(',') : undefined,
    sort: search.sort === 'newest' ? undefined : search.sort
  }
}

export function isFiltered(search: FavoriteSearch) {
  return Boolean(search.tags.length || search.ratings || search.boards.length || search.sort !== 'newest')
}

function searchParams(search: Partial<FavoriteSearch>) {
  const params = new URLSearchParams()
  if (search.tags?.length) params.set('tags', search.tags.join(' '))
  if (search.ratings) params.set('rating', search.ratings.join(','))
  if (search.boards?.length) params.set('board', search.boards.join(','))
  if (search.sort && search.sort !== 'newest') params.set('sort', search.sort)
  return params
}

export function searchFavorites(search: FavoriteSearch) {
  return tanakaRequest<FavoriteSearchResult>('/profile/favorites/search?' + searchParams(search))
}

/** An album's posts that match a search, in the album's order; sort does not apply. */
export function searchAlbum(id: number, search: FavoriteSearch) {
  return tanakaRequest<FavoriteSearchResult>(`/albums/${id}/items/search?` + searchParams({ ...search, sort: 'newest' }))
}

/** The search panel's scope for one of the user's albums. */
export const albumScope = (id: number) => `album:${id}`
export const albumOfScope = (scope: string) => /^album:(\d+)$/.exec(scope)?.[1]

/** Tags in an album's posts that the current search finds that contain what was typed. */
export function suggestAlbumTags(id: number, typed: string, search: Partial<FavoriteSearch>) {
  const params = searchParams({ ...search, sort: 'newest' })
  params.set('q', typed)
  return tanakaRequest<FavoriteSuggestion[]>(`/albums/${id}/items/tags?` + params)
}

export interface FavoriteSuggestion { value: string; category: number; count: number }

/** Tags in the favorites the current search finds that contain what was typed. */
export function suggestFavoriteTags(typed: string, search: Partial<FavoriteSearch>) {
  const params = searchParams(search)
  params.set('q', typed)
  return tanakaRequest<FavoriteSuggestion[]>('/profile/favorites/tags?' + params)
}

/**
 * The rating as the board gave it. Moebooru's "s" covers General and
 * Sensitive, and zen-bridge reads it as safe, so it is stored as gs.
 */
function ratingCode(board: string, rating: Post['rating']) {
  if (resolveBoard(board)?.family === 'moebooru') return rating === 'safe' ? 'gs' : rating[0]
  return ({ safe: 'g', sensitive: 's', questionable: 'q', explicit: 'e' } as const)[rating]
}

export function postTags(board: string, post: Post): PostTags {
  const list = (names?: string[]) => (names ?? []).join(' ')
  const posted = post.createdAt ? Date.parse(post.createdAt) : NaN
  return {
    board,
    postId: post.id,
    rating: ratingCode(board, post.rating),
    tags: list(post.tags.all),
    artists: list(post.tags.artist),
    characters: list(post.tags.character),
    copyrights: list(post.tags.copyright),
    metas: list(post.tags.meta),
    posted: Number.isFinite(posted) && posted > 0 ? posted : undefined
  }
}

const shown = new Map<string, PostTags>()

/** Keeps the tags of a post on screen, in case it is favorited or put in an album. */
export function showingPost(board: string, post: Post) {
  const key = favoriteKey(board, post.id)
  shown.delete(key)
  shown.set(key, postTags(board, post))
  if (shown.size > 50) shown.delete(shown.keys().next().value!)
}

/**
 * The tags of a post this device read lately, to send with a favorite or an
 * album item so search finds the post at once.
 */
export async function cachedPostTags(board: string, postId: number): Promise<PostTags | undefined> {
  const tags = shown.get(favoriteKey(board, postId))
  if (tags) return tags
  const post = (await storedPosts([{ board, postId }])).get(`${board}:${postId}`)
  return post ? postTags(board, post) : undefined
}

const chunk = 100
const queue = new Map<string, PostTags>()
let flushing: Promise<void> | undefined
let timer: ReturnType<typeof setTimeout> | undefined

/** Queues post tags for the server; they go in batches shortly after. */
export function rememberPostTags(posts: PostTags[]) {
  const auth = useAuthStore()
  if (!auth.user || !posts.length) return
  for (const post of posts) queue.set(favoriteKey(post.board, post.postId), post)
  clearTimeout(timer)
  timer = setTimeout(() => { void flushPostTags() }, 400)
}

/**
 * Sends every queued post's tags. A batch the server asked to slow down for
 * is sent again a little later; any other failure drops it, and the
 * favorites it held wait for the next background round.
 */
export async function flushPostTags() {
  if (flushing) return flushing
  flushing = (async () => {
    const auth = useAuthStore()
    let pause = 5_000
    while (queue.size && auth.user && offlineStatus.online) {
      const batch = [...queue.values()].slice(0, chunk)
      for (const post of batch) queue.delete(favoriteKey(post.board, post.postId))
      try {
        await tanakaRequest('/profile/post-tags', 'PUT', { posts: batch }, auth.csrfToken)
        pause = 5_000
      } catch (reason) {
        if ((reason as { status?: number }).status !== 429) continue
        for (const post of batch) if (!queue.has(favoriteKey(post.board, post.postId))) queue.set(favoriteKey(post.board, post.postId), post)
        await new Promise((resolve) => setTimeout(resolve, pause))
        pause = Math.min(pause * 2, 60_000)
      }
    }
  })().finally(() => { flushing = undefined })
  return flushing
}

function saved(board: string, postId: number) {
  return mirror.favorites.has(favoriteKey(board, postId)) ||
    Object.values(mirror.items).some((items) => items.some((item) => item.board === board && item.postId === postId))
}

/**
 * Posts just read from a board refresh the copy of anything the user saved,
 * so a tag the board changed reaches search within the post cache's week.
 */
export function startTagIndex() {
  postsRead.add((posts) => {
    rememberPostTags(posts.filter(({ board, postId }) => saved(board, postId)).map(({ board, post }) => postTags(board, post)))
  })
}

export const tagIndex = reactive({
  /** Saved posts (favorites and album posts) still without tags, as last counted. */
  waiting: 0,
  /** The favorites among them. */
  favorites: 0,
  /** How many were waiting when this round started, for its progress. */
  total: 0,
  running: false
})

const indexBatch = 100
let indexing: Promise<void> | undefined

/**
 * Reads the posts of favorites and albums that have no tags on the server yet, through
 * the background lane, and sends their tags. A post its board no longer has
 * is stored without tags, so it stops waiting. One the board could not
 * answer for waits for the next round.
 */
export function indexSavedPosts() {
  if (indexing) return indexing
  indexing = (async () => {
    const auth = useAuthStore()
    tagIndex.running = true
    tagIndex.total = 0
    const failed = new Set<string>()
    try {
      while (auth.user && offlineStatus.online) {
        const unread = await tanakaRequest<{ items: AlbumItem[]; waiting: number; favorites: number }>(
          `/profile/favorites/unindexed?limit=${indexBatch + failed.size}`)
        tagIndex.waiting = unread.waiting
        tagIndex.favorites = unread.favorites
        tagIndex.total = Math.max(tagIndex.total, unread.waiting)
        const next = unread.items.filter((item) => !failed.has(favoriteKey(item.board, item.postId))).slice(0, indexBatch)
        if (!next.length) break
        const { posts, gone } = await fetchPosts(next, 'background')
        const removed = new Set(gone)
        for (const item of next) {
          const key = `${item.board}:${item.postId}`
          const post = posts[key]
          if (post) queue.set(favoriteKey(item.board, item.postId), postTags(item.board, post))
          else if (removed.has(key)) queue.set(favoriteKey(item.board, item.postId), { board: item.board, postId: item.postId, tags: '' })
          else failed.add(favoriteKey(item.board, item.postId))
        }
        await flushPostTags()
      }
    } catch {
      // Offline or the server is away: the next visit picks it up.
    } finally {
      tagIndex.running = false
      indexing = undefined
    }
  })()
  return indexing
}

const ratingCodes: Record<SearchRating, string[]> = { safe: ['g', 'gs'], sensitive: ['s', 'gs'], questionable: ['q'], explicit: ['e'] }

/**
 * Whether a post read earlier matches a favorites search, as the server
 * would decide. Offline, the Favorites page filters the posts this device
 * still has with it.
 */
export function matchesOnDevice(board: string, post: Post, search: FavoriteSearch) {
  if (search.boards.length && !search.boards.includes(board)) return false
  if (search.ratings) {
    const code = ratingCode(board, post.rating)
    if (!search.ratings.some((rating) => ratingCodes[rating].includes(code))) return false
  }
  const tags = post.tags.all.map((tag) => tag.toLowerCase())
  return search.tags.every((term) => {
    const excluded = term.startsWith('-')
    const name = term.replace(/^-/, '').toLowerCase()
    const found = name.endsWith('*') ? tags.some((tag) => tag.startsWith(name.slice(0, -1))) : tags.includes(name)
    return found !== excluded
  })
}
