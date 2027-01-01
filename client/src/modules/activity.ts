import { privateSession } from '@/modules/browsing'
import { gallerySequence } from '@/modules/galleryNavigation'
import type { Router } from 'vue-router'
import { recordingState } from './recentsRecording'
import { computed, ref, watch } from 'vue'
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

export interface PinnedSearch extends SavedSearch, ActivityDates {
  inFeed?: boolean
  position?: number
}

export interface Activity {
  searches: (SavedSearch & ActivityDates)[]
  posts: (ViewedPost & ActivityDates)[]
  pinned: PinnedSearch[]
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

const allRatingsKey = ratingOptions.map((option) => option.value).join(',')

export function searchKey(search: SavedSearch) {
  const { terms, filters } = boardSearch({ ...search })
  // Stored pins without an explicit rating came from before ratings were written out (all four).
  const rating = search.rating
    ? (filters.ratings ?? ratingOptions.map((option) => option.value)).join(',')
    : allRatingsKey
  return JSON.stringify({ board: search.board, tags: terms.join(' ') || undefined, rating })
}

/** Key for matching the same board and tags regardless of chosen ratings. */
export function searchBaseKey(search: SavedSearch) {
  const { terms } = boardSearch({ ...search })
  return JSON.stringify({ board: search.board, tags: terms.join(' ') || undefined })
}

export async function loadActivity() {
  await Promise.all(pendingActivity)
  return tanakaRequest<Activity>('/activity')
}

export const historySettings = useLocalStorage('tanaka-recents', { post: true, search: true }, { mergeDefaults: true })
export const recording = computed(() => recordingState(historySettings.value, privateSession.value))


export interface Visit {
  sourceId?: number
  title?: string
  shareToken?: string
  visit: string
  source: string
  at: string
  search?: Activity['searches'][number]
  posts: Activity['posts']
}

export async function loadTimeline(offset = 0) {
  await Promise.all(pendingActivity)
  return tanakaRequest<{ visits: Visit[]; more: boolean }>(`/activity/timeline?offset=${offset}`)
}

// The tab owns a visit until it leaves the results. Sealing ends editing,
// but the viewer and subsequent grid clicks still use that same visit.
interface Session {
  sourceId?: number
  poolTitle?: string
  shareToken?: string
  grid?: string
  source: string
  visit?: string
  search?: SavedSearch
  searchId?: number
  tuned?: number
}
let current: Session = { source: 'direct' }
let queue = Promise.resolve()

function begin(source: string) {
  current = { source }
}

function searchFromQuery(query: Record<string, unknown>): SavedSearch | undefined {
  const search = savedSearch(query)
  if (!search) return undefined
  const kind = search.board === everywhereId ? 'all' : resolveBoard(search.board)?.family ?? 'danbooru2'
  const { tags, criteria } = splitTerms(boardSearch({ ...search }).terms, kind)
  return tags.length || criteria.length ? search : undefined
}

const handoffKey = 'tanaka-visit-handoff'
const handoffTTL = 15_000

interface VisitHandoff {
  key: string
  source: string
  sourceId?: number
  poolTitle?: string
  shareToken?: string
  visit?: string
  search?: SavedSearch
  at: number
}

function readRouteContext(router: Router) {
  const cur = router.currentRoute.value
  const name = String(cur.name)
  const source = ['posts', 'favorites', 'album', 'shared-album', 'pool', 'recents'].includes(name) ? name : current.source
  const sourceId = name === 'album' || name === 'pool' ? Number(cur.params.id) || undefined : current.sourceId
  const poolTitle = name === 'pool' ? (current.poolTitle ?? (gallerySequence.value?.returnTo === cur.fullPath ? gallerySequence.value.pool?.title : undefined)) : undefined
  const shareToken = name === 'shared-album' ? String(cur.params.token) : undefined
  const search = name === 'posts' ? searchFromQuery(cur.query) : current.search
  return { source, sourceId, poolTitle, shareToken, visit: current.visit, search }
}

let activeRouter: Router | undefined

/** Records the current page's visit context so a post opened in a new tab inherits it. */
export function rememberNewTabVisit(board: string, postId: number) {
  if (privateSession.value || !activeRouter || !board || !postId) return
  try {
    const payload: VisitHandoff = {
      key: `${board}/${postId}`,
      ...readRouteContext(activeRouter),
      at: Date.now()
    }
    localStorage.setItem(handoffKey, JSON.stringify(payload))
  } catch {
    // Ignore storage quota or private browsing errors.
  }
}

function consumeHandoff(board: unknown, id: unknown): VisitHandoff | undefined {
  if (typeof board !== 'string' || (typeof id !== 'string' && typeof id !== 'number')) return undefined
  try {
    const raw = localStorage.getItem(handoffKey)
    if (!raw) return undefined
    const parsed = JSON.parse(raw) as VisitHandoff
    if (!parsed || parsed.key !== `${board}/${id}` || Date.now() - parsed.at > handoffTTL) return undefined
    return parsed
  } catch {
    return undefined
  }
}

function applyNewTabContext(router: Router, to: { params: Record<string, unknown>; query: Record<string, unknown> }) {
  // 1. Exact handoff from the originating tab (works across middle-click,
  //    Cmd/Ctrl-click, context menu, and strict-origin referrer policy).
  const handoff = consumeHandoff(to.params.board, to.params.id)
  if (handoff) {
    current = {
      source: handoff.source,
      sourceId: handoff.sourceId,
      poolTitle: handoff.poolTitle,
      shareToken: handoff.shareToken,
      visit: handoff.visit,
      search: handoff.search
    }
    return
  }
  // 2. A post link from a search gallery carries the search query in its URL.
  const querySearch = searchFromQuery(to.query)
  if (querySearch) {
    current = { source: 'posts', search: querySearch }
    return
  }
  if (typeof to.query.board === 'string') {
    current = { source: 'posts' }
    return
  }
  // 3. Fallback: same-origin referrer when available.
  if (!document.referrer) return
  try {
    const ref = new URL(document.referrer)
    if (ref.origin !== location.origin) return
    const resolved = router.resolve(ref.pathname + ref.search + ref.hash)
    const name = String(resolved.name)
    if (name === 'album' || name === 'pool') {
      const id = Number(resolved.params.id)
      current = { source: name, sourceId: Number.isFinite(id) ? id : undefined }
    } else if (name === 'shared-album') {
      current = { source: 'shared-album', shareToken: String(resolved.params.token) }
    } else if (name === 'favorites' || name === 'recents' || name === 'posts') {
      current = { source: name, search: name === 'posts' ? searchFromQuery(resolved.query) : undefined }
    }
  } catch {
    // Ignore malformed referrer URLs.
  }
}

export function installVisitTracking(router: Router) {
  activeRouter = router
  const auth = useAuthStore()
  const captureLink = (event: MouseEvent) => {
    const link = (event.target as Element | null)?.closest<HTMLAnchorElement>('a[href]')
    if (!link) return
    try {
      const url = new URL(link.href, location.origin)
      if (url.origin !== location.origin) return
      const dest = router.resolve(url.pathname + url.search)
      if (dest.name !== 'post') return
      const id = Number(dest.params.id)
      if (typeof dest.params.board === 'string' && Number.isFinite(id)) {
        rememberNewTabVisit(dest.params.board, id)
      }
    } catch {
      // Ignore invalid URLs.
    }
  }
  window.addEventListener('pointerdown', (event) => {
    if (event.button === 1 || event.metaKey || event.ctrlKey || event.shiftKey) captureLink(event)
  }, { passive: true, capture: true })
  window.addEventListener('contextmenu', captureLink, { passive: true, capture: true })
  // Results can arrive before the first account response. Keep their queued
  // search attached to this visit, but never carry it across a later login.
  watch([() => auth.user?.id, () => auth.loaded], ([id], [previous, loaded]) => {
    if (id !== previous && (loaded || previous !== undefined)) begin(current.source)
  })
  watch(privateSession, () => begin('direct'), { flush: 'sync' })
  watch(() => historySettings.value.search, () => begin(current.source))
  router.afterEach((to, from, failure) => {
    if (failure) return
    // A real Back reuses the kept grid. A link from the viewer to a
    // different gallery starts its own context.
    if (from.name === 'post' && current.grid === to.fullPath) return
    if (to.name === 'post') {
      if (from.matched.length === 0) {
        applyNewTabContext(router, to)
      } else if (from.name !== 'post') {
        current.grid = from.fullPath
        if (from.name === 'album' || from.name === 'pool') current.sourceId = Number(from.params.id)
        if (from.name === 'pool' && gallerySequence.value?.returnTo === from.fullPath) {
          current.poolTitle = gallerySequence.value.pool?.title
        }
        if (from.name === 'shared-album') current.shareToken = String(from.params.token)
      }
      sealSearch()
      return
    }
    if (to.name === 'posts' && from.name === 'posts') return
    const name = String(to.name)
    begin(['posts', 'favorites', 'album', 'shared-album', 'pool', 'recents'].includes(name) ? name : 'direct')
  })
}

export function returningToResults(path: string) {
  return current.grid === path
}

export function sealSearch() {
  current.tuned = undefined
}

// Order writes within this tab, including a fast first click before the
// server has returned the search ID. Never reuse IDs across accounts.
export function recordActivity(activity: SavedSearch | ViewedPost) {
  if (!recording.value[activity.kind]) return
  const auth = useAuthStore()
  const owner = auth.user?.id
  const session = current
  const pending = queue = queue.then(async () => {
    await auth.ensureSession()
    if (!recording.value[activity.kind] || !auth.user || (owner !== undefined && owner !== auth.user.id)) return
    const context = activity.kind === 'search' ? { replace: session.searchId } :
      {
        visit: session.visit, source: session.source, sourceId: session.sourceId,
        poolTitle: session.poolTitle, shareToken: session.visit ? undefined : session.shareToken,
        search: session.visit ? undefined : session.search
      }
    const saved = await tanakaRequest<{ id: number; visit: string }>('/activity', 'POST', { ...activity, ...context }, auth.csrfToken)
    session.visit = saved.visit
    if (activity.kind === 'search') session.searchId = saved.id
    recentsWrites.value++
  }).catch(() => {
    // A failed edit must not attach subsequent posts to the previous query.
    if (activity.kind === 'search') session.visit = undefined
  }).finally(() => { pendingActivity.delete(pending) })
  pendingActivity.add(pending)
}

export function recordSearch(search: SavedSearch) {
  const kind = search.board === everywhereId ? 'all' : resolveBoard(search.board)?.family ?? 'danbooru2'
  const { tags, criteria } = splitTerms(boardSearch({ ...search }).terms, kind)
  if (!recording.value.search || (!tags.length && !criteria.length)) return begin('posts')
  const now = Date.now()
  if (!current.tuned || now - current.tuned >= 120000) begin('posts')
  current.tuned = now
  recordActivity(search)
}

export function setPinned(search: SavedSearch, pinned: boolean, csrfToken: string, inFeed?: boolean) {
  sealSearch()
  return tanakaRequest<{ pinned: boolean; updated?: boolean }>('/activity/pin', 'PUT', {
    ...search,
    pinned,
    ...(inFeed !== undefined ? { inFeed } : {})
  }, csrfToken)
}

export function setPinInFeed(id: number, inFeed: boolean, csrfToken: string) {
  return tanakaRequest<{ id: number; inFeed: boolean }>('/activity/pins/feed', 'PUT', { id, inFeed }, csrfToken)
}

export function savePinOrder(ids: number[], csrfToken: string) {
  return tanakaRequest<{ ordered: boolean }>('/activity/pins/order', 'PUT', { ids }, csrfToken)
}
