import { useLocalStorage } from '@vueuse/core'
import { boardLabel as labelFor, defaultBoard, everywhereId, galleryLink, postLink, validBoardKey } from '@/modules/boards'
import { useAuthStore } from '@/stores/auth'
import { boardSearch, displayTag, parseRatings, parseTagQuery, ratingOptions, searchFilterParams, searchFilters, searchSortOptions } from '@/modules/searchQuery'
import { tanakaRequest } from '@/modules/tanakaApi'

// A board key, or "all" for a search across the user's boards.
type Board = string

export interface SavedSearch {
  kind: 'search'
  board: Board
  tags?: string
  sort?: string
  width?: number
  height?: number
  rating?: string
}

export interface ViewedPost {
  kind: 'post'
  board: Board
  postId: number
}

interface ActivityDates {
  id: number
  seenAt?: string
  pinnedAt?: string
}

export interface Activity {
  searches: (SavedSearch & ActivityDates)[]
  posts: (ViewedPost & ActivityDates)[]
  pinned: (SavedSearch & ActivityDates)[]
}

const pendingActivity = new Set<Promise<void>>()

export function savedSearch(query: Record<string, unknown>): SavedSearch | undefined {
  const board = typeof query.board === 'string' ? query.board : defaultBoard.value?.key
  if (!board || (board !== everywhereId && !validBoardKey(board))) return
  const { terms, filters } = boardSearch(query)
  const tags = terms.join(' ')
  return { kind: 'search', board, tags: tags || undefined, rating: filters.ratings?.join(',') }
}

/**
 * Sort, width and height are metatags in the tags now. Older records still
 * name them apart, and their link folds them in, so the same search has one
 * link and one key either way.
 */
export function searchLink(search: SavedSearch) {
  const { terms, filters } = boardSearch({ ...search })
  return galleryLink(search.board, {
    tags: terms.join(' ') || undefined,
    ...searchFilterParams(filters)
  })
}

export function activityPostLink(post: ViewedPost) {
  return postLink(post.board, post.postId)
}

export function boardLabel(board: Board) {
  return board === everywhereId ? 'All boards' : labelFor(board)
}

export function searchLabel(search: SavedSearch) {
  return parseTagQuery(search.tags).map((tag) => (tag.startsWith('-') ? 'not ' : '') + displayTag(tag)).join(', ') || 'All posts'
}

export function searchFiltersLabel(search: SavedSearch) {
  const sort = searchSortOptions.find((option) => option.value === search.sort)?.label
  const ratings = parseRatings(search.rating)?.map((rating) => ratingOptions.find((option) => option.value === rating)?.label).join(' or ')
  return [sort, ratings, search.width && `width ≥ ${search.width}px`, search.height && `height ≥ ${search.height}px`].filter(Boolean).join(', ')
}

export function searchKey(search: SavedSearch) {
  return JSON.stringify(searchLink(search).query)
}

export async function loadActivity() {
  await Promise.all(pendingActivity)
  return tanakaRequest<Activity>('/activity')
}

export const historySettings = useLocalStorage('tanaka-recents', { post: true, search: true }, { mergeDefaults: true })

export function recordActivity(activity: SavedSearch | ViewedPost) {
  if (!historySettings.value[activity.kind]) return
  const auth = useAuthStore()
  const originalUser = auth.user?.id
  const pending = auth.ensureSession().then(async () => {
    if (!historySettings.value[activity.kind] || !auth.user || (originalUser !== undefined && originalUser !== auth.user.id)) return
    await tanakaRequest('/activity', 'POST', activity, auth.csrfToken).catch(() => {})
  }).finally(() => { pendingActivity.delete(pending) })
  pendingActivity.add(pending)
}

export function setPinned(search: SavedSearch, pinned: boolean, csrfToken: string) {
  return tanakaRequest<{ pinned: boolean }>('/activity/pin', 'PUT', { ...search, pinned }, csrfToken)
}
