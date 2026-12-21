import { BoardHttpError, BoardNotFoundError } from 'zen-bridge'
import { boardLabel, ensureBoard, needsSignInToRead, postLink, type BoardFamily } from '@/modules/boards'
import { thumbnail } from '@/modules/preferences'
import type { Lane } from '@/modules/boardGate'
import { storedPosts, storePosts } from '@/modules/postCache'
import type { Post } from '@/modules/safebooru'
import { ratingOptions, type SearchRating } from '@/modules/searchQuery'

export type RatingRule = 'allow' | 'approve' | 'block'
export type RatingPolicy = Record<SearchRating, RatingRule>

export function defaultRatingPolicy(): RatingPolicy {
  return { safe: 'allow', sensitive: 'allow', questionable: 'allow', explicit: 'allow' }
}

export function normalizeRatingPolicy(policy?: Partial<RatingPolicy> | null): RatingPolicy {
  const out = defaultRatingPolicy()
  if (!policy) return out
  for (const option of ratingOptions) {
    const value = policy[option.value]
    if (value === 'allow' || value === 'approve' || value === 'block') out[option.value] = value
  }
  return out
}

export function isPolicyRestricted(policy?: Partial<RatingPolicy> | null): boolean {
  if (!policy) return false
  return ratingOptions.some((option) => policy[option.value] && policy[option.value] !== 'allow')
}

function stricterRule(a: RatingRule, b: RatingRule): RatingRule {
  const rank = { allow: 0, approve: 1, block: 2 }
  return rank[a] >= rank[b] ? a : b
}

export function ratingCodeFromPost(boardFamilyOrRating: string | undefined): string {
  const raw = (boardFamilyOrRating ?? '').toLowerCase()
  if (raw === 'g' || raw === 's' || raw === 'q' || raw === 'e' || raw === 'gs') return raw
  if (raw === 'general' || raw === 'safe') return 'g'
  if (raw === 'sensitive') return 's'
  if (raw === 'questionable') return 'q'
  if (raw === 'explicit') return 'e'
  return ''
}

export function policyRuleFor(policy: Partial<RatingPolicy> | undefined | null, ratingCode?: string | null): RatingRule {
  const norm = normalizeRatingPolicy(policy)
  if (!isPolicyRestricted(norm)) return 'allow'
  const code = ratingCodeFromPost(ratingCode ?? undefined)
  if (code === 'g') return norm.safe
  if (code === 's') return norm.sensitive
  if (code === 'q') return norm.questionable
  if (code === 'e') return norm.explicit
  if (code === 'gs') return stricterRule(norm.safe, norm.sensitive)
  return 'block'
}

export function ratingCodeLabel(code?: string | null): string {
  switch (code) {
    case 'g': return 'General'
    case 's': return 'Sensitive'
    case 'q': return 'Questionable'
    case 'e': return 'Explicit'
    case 'gs': return 'General / Sensitive'
    default: return 'Unrated'
  }
}

export function policySummary(policy?: Partial<RatingPolicy> | null): string {
  const norm = normalizeRatingPolicy(policy)
  const blocked = ratingOptions.filter((o) => norm[o.value] === 'block').map((o) => o.label)
  const approve = ratingOptions.filter((o) => norm[o.value] === 'approve').map((o) => o.label)
  if (!blocked.length && !approve.length) return 'Every rating allowed'
  const parts: string[] = []
  if (approve.length) parts.push(`Approval for ${approve.join(', ')}`)
  if (blocked.length) parts.push(`Blocking ${blocked.join(', ')}`)
  return parts.join(' · ')
}

export interface AlbumBoardInfo {
  base: string
  family: BoardFamily
}

export interface AlbumItem {
  board: string
  postId: number
  addedBy?: number | null
  addedByName?: string | null
  addedByAvatar?: string | null
  rating?: string | null
  status?: 'visible' | 'pending'
  ratingVerified?: boolean
}

export type AlbumRole = 'owner' | 'member'

export interface Album {
  id: number
  title: string
  shareToken: string | null
  role: AlbumRole
  ownerId: number
  ownerName: string
  ownerAvatar?: string | null
  memberCount: number
  ratings?: RatingPolicy
  pendingCount?: number
  hasWebhooks?: boolean
  covers?: AlbumItem[]
  boards?: Record<string, AlbumBoardInfo>
}

export interface SharedAlbum {
  title: string
  items: AlbumItem[]
  boards?: Record<string, AlbumBoardInfo>
}

export type AlbumDetail = Album & SharedAlbum & {
  hiddenItems?: AlbumItem[]
  pendingItems?: AlbumItem[]
  myPending?: AlbumItem[]
}

export interface AlbumMember {
  userId: number
  name: string
  avatar?: string | null
  joinedAt: string
  itemCount: number
}

export interface AlbumMembersResponse {
  owner: { userId: number; name: string; avatar?: string | null }
  members: AlbumMember[]
}

export interface AlbumInvite {
  id: number
  token: string
  expiresAt: string | null
  maxUses: number | null
  uses: number
  createdAt: string
}

export interface AlbumInvitePreview {
  albumTitle: string
  ownerName: string
  ownerAvatar?: string | null
  itemCount: number
  memberCount: number
  ratings?: RatingPolicy
  isOwner: boolean
  alreadyMember: boolean
  albumId?: number
}

export const albumsApi = '/albums'
export const albumInvitesApi = '/album-invites'

export function albumItemKey(item: AlbumItem) {
  return `${item.board}:${item.postId}`
}

export function albumPostLink(item: AlbumItem) {
  return postLink(item.board, item.postId)
}

export function albumBoardName(board: string) {
  return boardLabel(board)
}

export function publicPreview(post: Post, size: 'small' | 'medium' = 'medium') {
  if (post.active === false) return
  const image = thumbnail(post, size)
  if (!image) return
  try {
    const source = new URL(image)
    if (source.protocol === 'http:' || source.protocol === 'https:') return source.href
  } catch {
    // The upstream may omit or return an invalid URL.
  }
}

/** Called with the posts each fetchPosts read from their boards (not the stored ones). */
export const postsRead = new Set<(posts: { board: string; postId: number; post: Post }[]) => void>()

// Posts being read right now, so two pages asking for the same post share one request.
const inflight = new Map<string, Promise<Post | null>>()

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((done, fail) => { resolve = done; reject = fail })
  promise.catch(() => {}) // a waiter that gave up must not leave an unhandled rejection
  return { promise, resolve, reject }
}

/**
 * Loads posts named by board and ID. Posts seen in the last week come from this
 * device; the rest are requested in batches (Danbooru) or one by one, through the
 * board gate in the given lane. Background callers pass 'background'.
 */
export async function fetchPosts(items: AlbumItem[], lane: Lane = 'foreground', shareToken?: string) {
  const unique = new Map(items.map((item) => [albumItemKey(item), item] as const))
  const posts: Record<string, Post> = {}
  const gone: string[] = []
  let failed = false
  let signInRequired = false
  const failedBoards = new Set<string>()

  const stored = await storedPosts([...unique.values()])
  const waits: Promise<void>[] = []
  const toFetch: AlbumItem[] = []
  for (const [key, item] of unique) {
    const cached = stored.get(key)
    if (cached) {
      posts[key] = cached
    } else if (inflight.has(key)) {
      waits.push(inflight.get(key)!.then((post) => {
        if (post) posts[key] = post
        else gone.push(key)
      }, (reason) => {
        failed = true
        failedBoards.add(item.board)
        if (needsSignInToRead(reason)) signInRequired = true
      }))
    } else {
      toFetch.push(item)
    }
  }

  const byBoard = new Map<string, Set<number>>()
  for (const { board, postId } of toFetch) {
    const ids = byBoard.get(board) ?? new Set<number>()
    ids.add(postId)
    byBoard.set(board, ids)
  }
  const resolved = await Promise.all(Array.from(byBoard.keys(), (key) => ensureBoard(key, shareToken)))
  const fetched: { board: string; postId: number; post: Post }[] = []
  const requests = Array.from(byBoard, ([key, postIds], at) => {
    const board = resolved[at]
    if (!board || board.aggregate) {
      failedBoards.add(key)
      return [Promise.reject(new Error('Unknown board.'))]
    }
    const ids = [...postIds]
    // Danbooru answers an id list of up to 200 (checked live), Moebooru
    // (Konachan, yande.re) one of 100. The 100 here keeps the query well
    // under the 2 KB the server's board proxy accepts.
    const size = 100
    return Array.from({ length: Math.ceil(ids.length / size) }, async (_, index) => {
      const batch = ids.slice(index * size, (index + 1) * size)
      const keyOf = (postId: number) => albumItemKey({ board: key, postId })
      const waiters = new Map(batch.map((postId) => [postId, deferred<Post | null>()] as const))
      for (const [postId, waiter] of waiters) inflight.set(keyOf(postId), waiter.promise)
      const settle = (postId: number, post: Post | null) => {
        const waiter = waiters.get(postId)!
        inflight.delete(keyOf(postId))
        waiter.resolve(post)
      }
      try {
        // Danbooru leaves deleted posts out of a search unless asked.
        const found = board.family === 'danbooru2'
          ? await board.posts([`id:${batch.join(',')}`, 'status:any'], batch.length, lane)
          : batch.length === 1
            ? [await board.post(batch[0], lane)]
            : await board.posts([`id:${batch.join(',')}`], batch.length, lane)
        const matched = found.filter((post) => batch.includes(post.id))
        const seen = new Set(matched.map((post) => post.id))
        for (const post of matched) {
          fetched.push({ board: key, postId: post.id, post })
          settle(post.id, post)
        }
        // A board that answered without a post no longer has it to show.
        for (const postId of batch) if (!seen.has(postId)) settle(postId, null)
        return { found: matched.map((post) => [keyOf(post.id), post] as const), gone: batch.filter((postId) => !seen.has(postId)).map(keyOf) }
      } catch (error) {
        if (error instanceof BoardNotFoundError || (error instanceof BoardHttpError && error.status === 404)) {
          for (const postId of batch) settle(postId, null)
          return { found: [], gone: batch.map(keyOf) }
        }
        failedBoards.add(key)
        if (needsSignInToRead(error)) signInRequired = true
        for (const postId of batch) {
          inflight.delete(keyOf(postId))
          waiters.get(postId)!.reject(error)
        }
        throw error
      }
    })
  }).flat()
  const results = await Promise.allSettled(requests)
  await storePosts(fetched)
  if (fetched.length) for (const listener of postsRead) listener(fetched)
  const settled = results.flatMap((result) => result.status === 'fulfilled' ? [result.value] : [])
  for (const result of settled) {
    for (const [key, post] of result.found) posts[key] = post
    gone.push(...result.gone)
  }
  await Promise.all(waits)
  return {
    posts,
    /** Keys of posts the board answered for but no longer has. */
    gone,
    failed: failed || results.some((result) => result.status === 'rejected'),
    signInRequired,
    failedBoards: [...failedBoards]
  }
}

