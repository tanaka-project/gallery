import { ref } from 'vue'
import { useLocalStorage } from '@vueuse/core'
import { boardLabel as labelFor, defaultBoard, everywhereId, galleryLink, postLink, resolveBoard, validBoardKey } from '@/modules/boards'
import { boardSorts, criterionSummary, splitTerms } from '@/modules/searchCriteria'
import { useAuthStore } from '@/stores/auth'
import { boardSearch, displayTag, parseRatings, ratingOptions, searchFilterParams } from '@/modules/searchQuery'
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
/** Counts the records Recents has taken, for the microwave's flash in the navigation. */
export const recentsWrites = ref(0)

export function savedSearch(query: Record<string, unknown>): SavedSearch | undefined {
  const board = typeof query.board === 'string' ? query.board : defaultBoard.value?.key
  if (!board || (board !== everywhereId && !validBoardKey(board))) return
  const { terms, filters } = boardSearch(query)
  const tags = terms.join(' ')
  // Every rating is written out: a record without one means the default.
  const rating = (filters.ratings ?? ratingOptions.map((option) => option.value)).join(',')
  return { kind: 'search', board, tags: tags || undefined, rating }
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

/**
 * A saved search as the search panel shows it: its tags, then its order and
 * criteria in words ("Sorted by score", "Width ≥ 1920 px"), whether the
 * record keeps them in its tags or, from before, apart.
 */
export function searchParts(search: SavedSearch) {
  const kind = search.board === everywhereId ? 'all' : resolveBoard(search.board)?.family ?? 'danbooru2'
  const { tags, criteria, order } = splitTerms(boardSearch({ ...search }).terms, kind)
  const sort = order ? boardSorts(kind).find((option) => option.value === order)?.label ?? order : undefined
  return { tags, details: [...(sort ? [`Sorted by ${sort.toLowerCase()}`] : []), ...criteria.map((criterion) => criterionSummary(criterion))] }
}

export function searchLabel(search: SavedSearch) {
  return searchParts(search).tags.map((tag) => (tag.startsWith('-') ? 'not ' : '') + displayTag(tag)).join(', ') || 'All posts'
}

export function searchFiltersLabel(search: SavedSearch) {
  const ratings = parseRatings(search.rating)?.map((rating) => ratingOptions.find((option) => option.value === rating)?.label).join(' or ')
  return [...searchParts(search).details, ratings].filter(Boolean).join(', ')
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
    await tanakaRequest('/activity', 'POST', activity, auth.csrfToken).then(() => { recentsWrites.value++ }, () => {})
  }).finally(() => { pendingActivity.delete(pending) })
  pendingActivity.add(pending)
}

/**
 * Searches run at once as the panel changes, so tuning one would fill Recents
 * with its steps. The search being tuned is one record, the draft, which each
 * change replaces. Working with the results seals it: scrolling on, leaving
 * the grid (opening a post included) and pinning. After a long pause the next
 * change starts a new record too. Time never writes anything by itself.
 */
const draftPause = 2 * 60_000
let draft: { id: number; user: number; at: number } | undefined
let sealed = 0
let searchQueue = Promise.resolve()

/** Ends the draft: the next search starts its own record. */
export function sealSearch() {
  draft = undefined
  sealed++
}

/**
 * Whether a search says more than its board, ratings and order: All posts
 * sorted or filtered by rating alone is not worth a place in Recents.
 */
function narrowsResults(search: SavedSearch) {
  const kind = search.board === everywhereId ? 'all' : resolveBoard(search.board)?.family ?? 'danbooru2'
  const { tags, criteria } = splitTerms(boardSearch({ ...search }).terms, kind)
  return tags.length > 0 || criteria.length > 0
}

export function recordSearch(search: SavedSearch) {
  if (!historySettings.value.search) return
  // Clearing the search starts over: the draft keeps its last real search.
  if (!narrowsResults(search)) return sealSearch()
  const auth = useAuthStore()
  const originalUser = auth.user?.id
  const turn = sealed
  const pending = searchQueue = searchQueue.then(async () => {
    await auth.ensureSession()
    const user = auth.user?.id
    if (!historySettings.value.search || user === undefined || (originalUser !== undefined && originalUser !== user)) return
    if (turn !== sealed) return void recordActivity(search)
    const live = draft && draft.user === user && Date.now() - draft.at < draftPause ? draft : undefined
    const saved = await tanakaRequest<{ id: number; draft: boolean }>('/activity', 'POST', { ...search, replace: live?.id }, auth.csrfToken).catch(() => undefined)
    if (saved) recentsWrites.value++
    // Sealed while it was on its way: the record stays as it is.
    if (turn !== sealed) return
    draft = saved?.draft ? { id: saved.id, user, at: Date.now() } : undefined
  }).finally(() => { pendingActivity.delete(pending) })
  pendingActivity.add(pending)
}

export function setPinned(search: SavedSearch, pinned: boolean, csrfToken: string) {
  sealSearch()
  return tanakaRequest<{ pinned: boolean }>('/activity/pin', 'PUT', { ...search, pinned }, csrfToken)
}
