<route>
name: posts
alias: /posts
meta:
  title: Gallery
  nav:
    icon: page-posts
    order: 1
    authOnly: false
  requiresAuth: false
</route>

<script setup lang="ts">
import { archiveRanges, type ArchiveRange } from '@/components/gallery/archiveRange'
import { scrubber, showBookmarks, useChapterMount } from '@/components/gallery/galleryAppearance'
import { BoardHttpError, BoardNetworkError } from 'zen-bridge'
import { computed, defineAsyncComponent, inject, nextTick, onDeactivated, ref, shallowRef, watch } from 'vue'
import { useEventListener, useLocalStorage, useOnline } from '@vueuse/core'
import { useRoute, useRouter } from 'vue-router'
import { announce, runShortcut, useShortcuts } from '@/modules/shortcuts'
import { accountHint, boardLabel, boardRetryDelays, boards, ensureBoard, everywhereFailures, everywhereId, needsSignInToRead, postBoard, postLink, resolveBoard, validBoardKey } from '@/modules/boards'
import { closeReverseSearch, imageSearchMode, reverseMatchFor, reverseSearchState, visibleBoardMatches, visibleExternalMatches, weakMatchCount, type BoardMatch } from '@/modules/reverseSearch'
import { requestUnlock } from '@/modules/vault'
import type { Post, PostCursor } from '@/modules/safebooru'
import { recordSearch, returningToResults, savedSearch, sealSearch } from '@/modules/activity'
import { galleryResults, rememberPostCategories } from '@/modules/galleryResults'
import { hasTileImage } from '@/modules/postMedia'
import { hidePictureless } from '@/modules/preferences'
import { usePinnedSearch } from '@/modules/pinnedSearch'
import { clearGalleryPosition, readGalleryPosition, useGalleryLayout, writeGalleryPosition, type GalleryEntry, type GalleryPosition, useAppearanceControl } from '@/modules/galleryLayout'
import { boardSearch, rememberRatings, searchOrder } from '@/modules/searchQuery'
import { useAuthStore } from '@/stores/auth'
import { settingsLink } from '@/modules/settingsNavigation'
import { useUiStore } from '@/stores/ui'
import { isMobileKey } from '@/types/symbols'

defineOptions({ name: 'PostsGallery' })

const Chapters = defineAsyncComponent(() => import('@/components/gallery/Chapters.vue'))
const route = useRoute()
const online = useOnline()
const mountChapters = useChapterMount()
const router = useRouter()
const uiState = useUiStore()
const mobile = inject(isMobileKey)
const pageSize = 30
// Bound how many consecutive pages emptied by client filters load() skips at once.
const maxSkippedPages = 5
const entries = shallowRef<GalleryEntry[]>([])
const loading = ref<'initial' | 'more' | 'retrying' | false>(false)
const ended = ref(false)
const canLoadEarlier = ref(false)
const restore = ref<GalleryPosition>()
const error = ref('')
// Set when the load failed on the network: the failed loader replaces the Oops tag.
const errorNetwork = ref(false)
// What the banner offers beside the message: unlocking the vault or connecting an account.
const errorAction = ref<'unlock' | 'connect'>()
const { size: previewSize, square: cropped, gap } = useGalleryLayout()

const board = computed(() => resolveBoard(route.query.board))
const boardName = computed(() => board.value?.label ?? 'Board')
const isImageSearch = computed(() => reverseSearchState.value.active)
const hashOnlyRun = computed(() => {
  const engines = reverseSearchState.value.engines
  if (!engines.length || reverseSearchState.value.error) return false
  return !engines.some((engine) => engine.id !== 'md5' && engine.state === 'done')
})
const displayedEntries = computed<GalleryEntry[]>(() => {
  if (!isImageSearch.value) return entries.value
  return visibleBoardMatches.value
    .filter((match): match is BoardMatch & { post: Post } => Boolean(match.post))
    .map((match) => ({ post: match.post, page: 1 }))
})
function imageMatchSimilarity(post: Post) {
  const source = postBoard(post) ?? board.value?.key ?? ''
  return reverseMatchFor(source, post.id)?.similarity
}
const resolving = ref(false)
// A board outside the user's list (from a shared link) is detected once.
watch(() => route.query.board, async (key) => {
  if (resolveBoard(key) || !validBoardKey(key)) return
  resolving.value = true
  await ensureBoard(key)
  resolving.value = false
}, { immediate: true })
// Sort and size are metatags in the tags; older links still name them apart.
const search = computed(() => boardSearch(route.query))
// With Remember on, the ratings of every board search become the default.
watch(() => route.name === 'posts' && search.value.filters.ratings, (ratings) => { if (ratings !== false) rememberRatings(ratings) }, { immediate: true })
const tags = computed(() => search.value.terms)
const filters = computed(() => search.value.filters)
const activitySearch = computed(() => savedSearch(route.query))
const auth = useAuthStore()
const dismissedIntro = useLocalStorage('tanaka-gallery-intro-dismissed', false)
const showIntro = computed(() => !dismissedIntro.value && !uiState.isOpen && auth.loaded && !auth.user &&
  board.value?.key === 'danbooru.donmai.us' && !Object.keys(route.query).length &&
  filters.value.ratings?.join() === 'safe')
const requestedPage = computed(() => {
  const value = Number(route.query.page)
  return Number.isSafeInteger(value) && value > 0 ? value : 1
})
const everywhere = computed(() => Boolean(board.value?.aggregate))
// All boards reloads when the set of boards changes, such as after profile boards load.
const signature = computed(() => JSON.stringify([
  board.value?.key ?? route.query.board ?? null, tags.value, filters.value,
  everywhere.value ? boards.value.map((item) => item.key) : null
]))
const boardReady = computed(() => Boolean(board.value))

let generation = 0
let loadedSignature = ''
let loadedHidePictureless = hidePictureless.value
let retryVersion = -1
let firstPage = 1
let nextPage = 1
// Cursor boundaries from the unfiltered board responses, so hiding edge posts
// never stalls or repeats a cursor window.
let firstRawId: number | undefined
let lastRawId: number | undefined
let failedDirection: Direction = 'initial'
const rangeFor = archiveRanges()
const archiveRange = shallowRef<ArchiveRange>()
const cursorMode = ref(false)
const seeking = ref(false)
let rankedAscending = false
let saved: GalleryPosition | undefined
let pendingPosition: { key: string; position: GalleryPosition } | undefined
let positionTimer: ReturnType<typeof setTimeout> | undefined
type Direction = 'initial' | 'earlier' | 'more'
let retryTimer: ReturnType<typeof setTimeout> | undefined
let seen = new Set<string>()

// Across boards the same ID names different posts, and the same image can
// appear on several boards. All boards therefore keys posts by md5 when known.
function postKey(post: Post) {
  const source = postBoard(post)
  return source ? post.md5 ?? `${source}:${post.id}` : String(post.id)
}

function begin(page: number) {
  flushPosition()
  generation++
  archiveRange.value = undefined
  seeking.value = false
  clearTimeout(retryTimer)
  saved = page === 1 && !everywhere.value ? readGalleryPosition(signature.value) : undefined
  firstPage = nextPage = navigator.onLine ? saved?.page ?? page : page
  firstRawId = lastRawId = undefined
  // Posts in ID order can page by cursor; order:id runs oldest first.
  const order = searchOrder(tags.value)
  rankedAscending = order === 'id' || order === 'id_asc'
  cursorMode.value = !everywhere.value && board.value?.family === 'danbooru2' && navigator.onLine && page === 1 && (!order || order === 'id_desc' || rankedAscending) &&
    !tags.value.some((tag) => /^(?:date|age|ordfav|ordfavgroup|ordvote|ordpool|random):/i.test(tag))
  entries.value = []
  seen = new Set()
  everywhereFailures.value = []
  restore.value = undefined
  ended.value = false
  canLoadEarlier.value = false
  errorAction.value = undefined
  errorNetwork.value = false
  error.value = board.value || resolving.value || !boards.value.length ? '' : 'Tanaka could not read this board.'
  loading.value = false
  failedDirection = 'initial'
  void load('initial')
}

let scrollSealed = ''
watch([() => route.name, signature, requestedPage, () => uiState.postsRequestVersion, boardReady, hidePictureless], ([name, key, page, retry, available, filterPictureless], previous) => {
  if (name !== 'posts') return
  const fresh = uiState.postsFresh
  uiState.postsFresh = false
  if (isImageSearch.value && (fresh || (previous?.[0] === 'posts' && key !== previous[1]) || (previous?.[0] === 'post' && key !== loadedSignature))) {
    closeReverseSearch()
  }
  if (available && key === loadedSignature && retry === retryVersion && filterPictureless === loadedHidePictureless && entries.value.length && previous?.[0] !== 'posts') {
    if (!returningToResults(route.fullPath) && activitySearch.value) {
      scrollSealed = ''
      recordSearch(activitySearch.value)
    }
    return
  }
  if (available && key === loadedSignature && retry !== retryVersion && filterPictureless === loadedHidePictureless && error.value && !fresh) {
    retryVersion = retry
    error.value = ''
    errorAction.value = undefined
    errorNetwork.value = false
    void load(failedDirection)
    return
  }
  if (fresh) {
    // A pending save would otherwise write the old position back after the clear.
    clearTimeout(positionTimer)
    positionTimer = undefined
    pendingPosition = undefined
    clearGalleryPosition(key)
  }
  loadedSignature = key
  loadedHidePictureless = filterPictureless
  retryVersion = retry
  window.scrollTo(0, 0)
  begin(page)
}, { immediate: true })

// Run only after a window is displayed, never on every appended page.
const chapterGrid = computed(() => route.name === 'posts')
const archiveKey = computed(() => chapterGrid.value && scrubber.value && online.value && cursorMode.value && entries.value.length
  && loadedSignature === signature.value ? JSON.stringify([auth.user?.id, signature.value]) : undefined)
watch(archiveKey, async (key, _, onCleanup) => {
  const source = board.value
  if (!key || !source) return
  let stale = false
  onCleanup(() => { stale = true })
  const results = entries.value
  const first = canLoadEarlier.value ? undefined : Date.parse(results[0].post.createdAt ?? '')
  const last = ended.value ? Date.parse(results[results.length - 1].post.createdAt ?? '') : undefined
  const terms = tags.value.filter(term => !/^order:/i.test(term))
  const options = filters.value
  const known = rankedAscending ? { oldest: first, newest: last } : { oldest: last, newest: first }
  try {
    const bounds = await rangeFor(key, known, async edge => {
      const order = edge === 'oldest' ? 'order:id' : 'order:id_desc'
      const [post] = await source.searchPosts([...terms, order], options, 1, 1)
      if (!post || (options.ratings && !terms.some(t => /^-?rating:/i.test(t)) && !options.ratings.includes(post.rating))) return NaN
      return Date.parse(post.createdAt ?? '')
    })
    if (!stale && bounds) archiveRange.value = bounds
  } catch {
    // A board can reject extra metatags. Keep the full archive usable.
  }
})

function cursor(postId: number, newerInResults: boolean): PostCursor {
  return `${newerInResults === rankedAscending ? 'b' : 'a'}${postId}`
}

// Stage a whole window before replacing the current one. A failed jump
// leaves both the visible posts and pagination intact.
async function seekArchive(target: string | GalleryPosition) {
  if (!online.value) return 'Reconnect to jump to a post outside this grid.'
  const source = board.value
  if (!source || (!cursorMode.value && typeof target === 'string') || loading.value || seeking.value || error.value) return 'Try again when the grid finishes loading.'
  const ticket = generation
  const query = tags.value
  const options = filters.value
  const valid = () => generation === ticket && chapterGrid.value
  seeking.value = true
  try {
    const byDate = typeof target === 'string'
    const omitPictureless = hidePictureless.value
    const ratings = source.family === 'danbooru2' && !source.aggregate &&
      !query.some(term => /^-?rating:/i.test(term)) ? options.ratings : undefined
    const allowed = (post: Post) => (!ratings || ratings.includes(post.rating)) && (!omitPictureless || hasTileImage(post))
    if (!byDate && !cursorMode.value) {
      // Ranked positions can move a page in either direction since saving.
      const pages = [target.page, target.page + 1]
      if (target.page > 1) pages.push(target.page - 1)
      for (const page of pages) {
        const batch = await source.searchPosts(query, options, page, pageSize)
        if (!valid()) return
        const matches = batch.filter(allowed)
        if (!matches.some(post => post.id === target.id && (postBoard(post) ?? source.key) === target.board)) continue
        firstPage = page
        nextPage = page + 1
        firstRawId = lastRawId = undefined
        canLoadEarlier.value = page > 1
        ended.value = batch.length < pageSize
        seen = new Set(matches.map(postKey))
        restore.value = { ...target, page }
        entries.value = matches.map(post => ({ post, page }))
        return
      }
      return 'That post moved or is no longer in these results.'
    }
    const terms = byDate ? [...query, 'date:' + (rankedAscending ? '>=' : '<=') + target] : query
    const posts = await source.searchPosts(terms, options, byDate ? 1 : cursor(target.id + (rankedAscending ? -1 : 1), false), pageSize)
    if (!valid()) return
    const compare = (a: Post, b: Post) => rankedAscending ? a.id - b.id : b.id - a.id
    const orderedPosts = [...posts].sort(compare)
    const batch = orderedPosts.filter(allowed)
    const anchor = byDate ? batch[0] : batch.find(post => post.id === target.id)
    if (!anchor) return 'No matching posts there.'
    const before = await source.searchPosts(query, options, cursor(anchor.id, true), pageSize)
    if (!valid()) return
    const orderedBefore = [...before].sort(compare)
    const windowPosts = [...orderedBefore.filter(allowed), ...batch].sort(compare)
    const unique = new Map(windowPosts.map(post => [postKey(post), post]))
    seen = new Set(unique.keys())
    firstPage = 1
    nextPage = 2
    firstRawId = orderedBefore[0]?.id ?? orderedPosts[0]?.id
    lastRawId = orderedPosts[orderedPosts.length - 1]?.id
    canLoadEarlier.value = before.length >= pageSize
    ended.value = posts.length < pageSize
    restore.value = byDate ? { id: anchor.id, page: 1, offset: mobile?.value ? 0 : 84 } : target
    entries.value = Array.from(unique.values(), post => ({ post, page: 1 }))
  } catch {
    return 'Couldn’t reach that part of the archive.'
  } finally {
    if (ticket === generation) seeking.value = false
  }
}

// `background` loads the next page while a post from this gallery is open,
// for the post view's next post.
async function load(direction: Direction, attempt = 0, background = false) {
  if (seeking.value || (route.name !== 'posts' && !background) || error.value || (loading.value && attempt === 0) ||
      (direction === 'earlier' && !canLoadEarlier.value) || (direction === 'more' && ended.value)) return
  const ticket = generation
  const selected = board.value
  if (!selected) return
  const searchToRecord = activitySearch.value
  const query = tags.value
  const options = filters.value
  const initialPosition = saved
  const page = direction === 'earlier' ? Math.max(1, firstPage - 1) : nextPage
  loading.value = direction === 'initial' ? 'initial' : 'more'

  const fetchPage = async (pagination: number | PostCursor) => {
    const posts = await selected.searchPosts(query, options, pagination, pageSize)
    if (typeof pagination === 'string') posts.sort((a, b) => rankedAscending ? a.id - b.id : b.id - a.id)
    return posts
  }

  try {
    const omitPictureless = hidePictureless.value
    const checkRatings = selected.family === 'danbooru2' && !selected.aggregate &&
      !query.some(term => /^-?rating:/i.test(term)) ? options.ratings : undefined
    const collect = (posts: Post[], at: number) => {
      let sawFresh = false
      const kept = posts.flatMap((post) => {
        const key = postKey(post)
        if (seen.has(key)) return []
        seen.add(key)
        sawFresh = true
        // A board may ignore the rating term. Keep mismatches out of the grid and viewer.
        if (checkRatings && !checkRatings.includes(post.rating)) return []
        if (omitPictureless && !hasTileImage(post)) return []
        return [{ post, page: at }]
      })
      return { kept, sawFresh }
    }

    if (direction === 'earlier') {
      let currentPage = page
      let added: GalleryEntry[] = []
      let hasEarlier = false
      for (let skipped = 0; skipped <= maxSkippedPages; skipped++) {
        const edgeId = firstRawId ?? entries.value[0]?.post.id
        const pagination: number | PostCursor = cursorMode.value && edgeId !== undefined
          ? cursor(edgeId, true) : currentPage
        const results = await fetchPage(pagination)
        if (ticket !== generation) return
        if (results.length) firstRawId = results[0].id
        const { kept, sawFresh } = collect(results, currentPage)
        firstPage = currentPage
        hasEarlier = cursorMode.value ? results.length >= pageSize && sawFresh : currentPage > 1 && sawFresh
        if (kept.length) {
          added = kept
          break
        }
        if (!hasEarlier || skipped === maxSkippedPages) break
        currentPage = Math.max(1, currentPage - 1)
      }
      canLoadEarlier.value = hasEarlier && added.length > 0
      if (added.length) {
        entries.value = [...added, ...entries.value]
        // Reading on through the results seals the search in Recents.
        sealSearch()
      }
    } else if (direction === 'more') {
      let currentPage = page
      let added: GalleryEntry[] = []
      let hasMore = false
      for (let skipped = 0; skipped <= maxSkippedPages; skipped++) {
        const edgeId = lastRawId ?? entries.value[entries.value.length - 1]?.post.id
        const pagination: number | PostCursor = cursorMode.value && edgeId !== undefined
          ? cursor(edgeId, false) : currentPage
        const results = await fetchPage(pagination)
        if (ticket !== generation) return
        if (results.length) lastRawId = results[results.length - 1].id
        const { kept, sawFresh } = collect(results, currentPage)
        currentPage++
        hasMore = results.length >= pageSize && sawFresh
        if (kept.length) {
          added = kept
          break
        }
        if (!hasMore || skipped === maxSkippedPages) break
      }
      nextPage = currentPage
      if (added.length) entries.value = [...entries.value, ...added]
      ended.value = !hasMore || !added.length
    } else {
      let pagination: number | PostCursor = page
      if (cursorMode.value && initialPosition) {
        pagination = cursor(initialPosition.id + (rankedAscending ? -1 : 1), false)
      }
      let results = await fetchPage(pagination)
      if (ticket !== generation) return
      if (typeof pagination === 'string' && !results.length) {
        results = await fetchPage(page)
        if (ticket !== generation) return
      }

      const preceding = results.length > 0 && (page > 1 || typeof pagination === 'string')
      const previousPage = Math.max(1, page - 1)
      const before = preceding
        ? await fetchPage(cursorMode.value && typeof pagination === 'string' ? cursor(results[0].id, true) : previousPage).catch(() => undefined)
        : undefined
      if (ticket !== generation) return

      // In ranked searches the saved post can move into an adjacent page.
      const following = navigator.onLine && !cursorMode.value && initialPosition && results.length >= pageSize &&
        ![...results, ...(before ?? [])].some((post) => post.id === initialPosition.id)
        ? await fetchPage(page + 1).catch(() => undefined) : undefined
      if (ticket !== generation) return

      firstPage = before?.length ? previousPage : page
      nextPage = page + (following ? 2 : 1)
      firstRawId = before?.[0]?.id ?? results[0]?.id
      const tailRaw = following?.length ? following : results
      lastRawId = tailRaw[tailRaw.length - 1]?.id
      canLoadEarlier.value = preceding && (before === undefined || (cursorMode.value ? before.length >= pageSize : previousPage > 1))
      let hasMore = (following ?? results).length >= pageSize
      const leading = collect(before ?? [], previousPage).kept
      const current = collect(results, page).kept
      const trailing = collect(following ?? [], page + 1).kept
      const combined = [...leading, ...current, ...trailing]

      // If the opening page(s) were all pictureless/filtered out, advance until
      // visible tiles appear or the board runs out.
      for (let skipped = 0; !combined.length && hasMore && skipped < maxSkippedPages; skipped++) {
        const nextPagination: number | PostCursor = cursorMode.value && lastRawId !== undefined
          ? cursor(lastRawId, false) : nextPage
        const extra = await fetchPage(nextPagination)
        if (ticket !== generation) return
        if (extra.length) lastRawId = extra[extra.length - 1].id
        const { kept, sawFresh } = collect(extra, nextPage)
        nextPage++
        hasMore = extra.length >= pageSize && sawFresh
        combined.push(...kept)
      }

      ended.value = !hasMore || !combined.length
      const anchor = combined.find((entry) => entry.post.id === initialPosition?.id)
      if (anchor && initialPosition) restore.value = initialPosition
      else if (preceding && current.length) {
        restore.value = { id: current[0].post.id, page, offset: mobile?.value ? 0 : 84 }
      }
      entries.value = combined
      if (searchToRecord && route.name === 'posts') {
        scrollSealed = ''
        recordSearch(searchToRecord)
      }
    }
  } catch (reason) {
    if (ticket !== generation) return
    const delay = boardRetryDelays[attempt]
    if (delay !== undefined && reason instanceof BoardNetworkError && route.name === 'posts') {
      loading.value = 'retrying'
      retryTimer = setTimeout(() => {
        if (route.name === 'posts') void load(direction, attempt + 1)
        else loading.value = false
      }, delay)
      return
    }
    failedDirection = direction
    errorAction.value = accountHint(reason)
    errorNetwork.value = reason instanceof BoardNetworkError
    const response = reason instanceof BoardHttpError ? reason : undefined
    const data = response?.data
    const message = data && typeof data === 'object' && 'message' in data ? data.message : undefined
    const relayStatus = board.value && 'relayStatus' in board.value ? board.value.relayStatus : undefined
    error.value = response && response.status >= 400 && response.status < 500 && typeof message === 'string'
      ? message
      : response?.status === 502 && typeof message === 'string'
        ? message
        : needsSignInToRead(reason)
          ? `${boardName.value} does not allow reading from this site. Sign in to read it through Tanaka.`
          : relayStatus === 'blocked'
            ? `${boardName.value} is blocking requests from Tanaka.`
            : relayStatus === 'challenge'
              ? `${boardName.value} asked Tanaka for a security check. Try again in a bit.`
              : relayStatus === 'unreachable'
                ? `Could not reach ${boardName.value} directly or through Tanaka.`
                : `Could not load ${entries.value.length ? 'more posts' : 'posts'} from ${boardName.value}.`
  }
  loading.value = false
}

async function unlockAndRetry() {
  if (await requestUnlock()) uiState.retryPosts()
}

function savePosition(position: GalleryPosition) {
  if (route.name !== 'posts' || restore.value || !navigator.onLine || everywhere.value) return
  pendingPosition = { key: signature.value, position }
  positionTimer ??= setTimeout(flushPosition, 140)
}

function flushPosition() {
  clearTimeout(positionTimer)
  positionTimer = undefined
  if (pendingPosition) writeGalleryPosition(pendingPosition.key, pendingPosition.position)
  pendingPosition = undefined
}

useEventListener(window, 'pagehide', flushPosition)
useEventListener(document, 'visibilitychange', () => {
  if (document.visibilityState === 'hidden') flushPosition()
})

// The search panel lists the tags of what the grid has loaded.
watch(entries, (list, previous) => {
  const known = new Set(previous?.map((entry) => entry.post))
  rememberPostCategories(list.map((entry) => entry.post).filter((post) => !known.has(post)))
  galleryResults.value = board.value ? { board: board.value.key, key: signature.value, posts: list.map((entry) => entry.post) } : undefined
})

// --- Shortcuts --------------------------------------------------------------

const pins = usePinnedSearch()

// Load more leaves the page while posts load. If it had focus, focus goes on
// to the first new post instead of falling back to the page.
const loadMoreButton = ref<HTMLButtonElement>()
const postList = ref<{ focusIndex: (index: number) => void }>()
let resumeAt: number | undefined
watch(loading, (now, before) => {
  if (now === 'more' && loadMoreButton.value && document.activeElement === loadMoreButton.value) resumeAt = entries.value.length
  if (!now && before === 'more' && resumeAt !== undefined) {
    const index = resumeAt
    resumeAt = undefined
    void nextTick(() => postList.value?.focusIndex(index))
  }
}, { flush: 'pre' })

async function randomPost() {
  const selected = board.value
  if (!selected) return
  const source = selected.aggregate
    ? resolveBoard(boards.value[Math.floor(Math.random() * boards.value.length)]?.key)
    : selected
  if (!source || source.aggregate) return
  announce('Finding a random post…')
  try {
    const query = [...tags.value.filter((tag) => !/^(?:order|random):/i.test(tag)), 'order:random']
    const [post] = await source.searchPosts(query, { ...filters.value, sort: 'newest' }, 1, 1)
    if (!post) announce('No posts match this search.')
    else void router.push(postLink(postBoard(post) ?? source.key, post.id))
  } catch {
    announce(`Could not get a random post from ${source.label}.`)
  }
}

function switchBoard(step: number) {
  const keys = [...boards.value.map((item) => item.key), everywhereId]
  const current = keys.indexOf(board.value?.key ?? '')
  const next = keys[(current + step + keys.length) % keys.length]
  if (!next) return
  announce(next === everywhereId ? 'All boards' : resolveBoard(next)?.label ?? next)
  void router.push({ name: 'posts', query: { ...route.query, board: next, page: undefined } })
}

useShortcuts({
  'grid-random': randomPost,
  'grid-board-previous': () => switchBoard(-1),
  'grid-board-next': () => switchBoard(1),
  'grid-pin-run': (_, digit) => { runShortcut('go-pin', digit) },
  'grid-pin': () => {
    if (activitySearch.value) void pins.toggle(activitySearch.value, document.querySelector<HTMLElement>('.search-pin') ?? undefined)
  }
}, { when: () => route.name === 'posts' })

// The header (or the phone's corner) shows the grid's appearance control.
useAppearanceControl()
// Scrolling past the first screen of results seals the search too, once per
// search. The grid fills a wide screen by itself, so loading a page is no sign.
useEventListener(window, 'scroll', () => {
  const key = activitySearch.value && JSON.stringify(activitySearch.value)
  if (route.name !== 'posts' || !key || key === scrollSealed || window.scrollY < window.innerHeight) return
  scrollSealed = key
  sealSearch()
}, { passive: true })
// Leaving the grid, for a post or another page, seals the search in Recents.
onDeactivated(sealSearch)
</script>

<template>
  <section class="gallery">
    <h1 class="visually-hidden">{{ boardName }} gallery</h1>
    <!-- The search panel runs the grid's height; its layers stick inside. -->
    <aside v-if="!mobile" id="gallery-settings" class="gallery-column" aria-label="Search">
      <SearchPanel column />
    </aside>
    <div class="gallery-results" :class="{ 'chapter-grid': chapterGrid && (scrubber || showBookmarks),
      'chapter-bookmarks': chapterGrid && showBookmarks }">
      <p v-if="everywhere && everywhereFailures.length && entries.length" class="notice everywhere-notice" role="status">
        Not searched: {{ everywhereFailures.join(', ') }}
      </p>
      <button v-if="canLoadEarlier" type="button" class="earlier-button button button-m" :disabled="Boolean(loading)" @click="load('earlier')">Load earlier results</button>
      <PostList
        v-if="displayedEntries.length"
        ref="postList"
        :edge-to-edge="mobile"
        :margin-bookmarks="!isImageSearch && chapterGrid && showBookmarks"
        v-model:size="previewSize"
        v-model:square="cropped"
        :entries="displayedEntries"
        :board="board?.key ?? ''"
        :gap="gap"
        :restore="isImageSearch ? undefined : restore"
        :start="isImageSearch || !canLoadEarlier"
        :complete="isImageSearch || ended"
        :paged="!isImageSearch"
        :match-for="isImageSearch ? imageMatchSimilarity : undefined"
        @position="savePosition"
        @restored="restore = undefined"
        @more="load('more', 0, true)"
        @earlier="load('earlier')"
      >
        <template v-if="mountChapters && !isImageSearch" #markers="grid">
          <Chapters v-bind="grid" :key="signature" :query="signature" :terms="tags" :board="board?.key ?? ''"
            :restore-mark="seekArchive" :order="searchOrder(tags)" :hidden="uiState.isOpen"
            :bounds="archiveRange"
            :seek="cursorMode && online ? seekArchive : undefined" :complete="ended && !canLoadEarlier" :busy="seeking" />
        </template>
      </PostList>
      <LoaderStatus
        v-if="isImageSearch && reverseSearchState.busy"
        class="gallery-feedback"
        :class="{ 'gallery-feedback-initial': !displayedEntries.length }"
        message="Searching by image…"
      />
      <div v-else-if="isImageSearch && !displayedEntries.length" class="gallery-feedback gallery-feedback-initial empty-state" role="status">
        <Icon name="page-posts" />
        <h2>No strong board matches found.</h2>
        <p v-if="visibleExternalMatches.length">Check Other sources in the search panel.</p>
        <p v-else-if="weakMatchCount">Turn on Show weak matches in the search panel to inspect {{ weakMatchCount }} lower-similarity results.</p>
        <template v-else-if="hashOnlyRun">
          <p v-if="!auth.isLoggedIn">
            Only exact file hashes were checked. Sign in and connect a Danbooru account or add a SauceNAO key for visual search.
          </p>
          <p v-else-if="imageSearchMode === 'hash'">
            Image search is set to exact hash only. Enable Danbooru IQDB or SauceNAO for visual search.
          </p>
          <p v-else>
            Only exact file hashes were checked. Connect a Danbooru account for IQDB visual search or add a SauceNAO key in Search &amp; filters.
          </p>
          <div class="empty-actions">
            <RouterLink v-if="!auth.isLoggedIn" class="button button-tonal button-m" :to="{ name: 'signin', query: { redirect: route.fullPath } }">Sign in</RouterLink>
            <template v-else-if="imageSearchMode === 'hash'">
              <RouterLink class="button button-tonal button-m" :to="settingsLink('content')">Search &amp; filters</RouterLink>
            </template>
            <template v-else>
              <RouterLink class="button button-tonal button-m" :to="settingsLink('boards')">Board connections</RouterLink>
              <RouterLink class="button button-quiet button-m" :to="settingsLink('content')">Search &amp; filters</RouterLink>
            </template>
          </div>
        </template>
      </div>
      <!-- A network failure keeps this same loader and toggles its failed state. -->
      <LoaderStatus
        v-else-if="!isImageSearch && (loading || (error && errorNetwork && !entries.length))"
        class="gallery-feedback"
        :class="{ 'gallery-feedback-initial': !entries.length }"
        :failed="!loading"
        :message="loading ? (loading === 'retrying' ? `Reconnecting to ${boardName}…` : loading === 'more' ? 'Loading more posts…' : 'Loading posts…') : error"
      >
        <button v-if="!loading && board" type="button" class="button button-primary" @click="uiState.retryPosts">Try again</button>
      </LoaderStatus>
      <Oops v-else-if="!isImageSearch && error && !entries.length" class="gallery-feedback gallery-feedback-initial" :message="error" role="alert">
        <button v-if="board" type="button" class="button button-primary" @click="uiState.retryPosts">Try again</button>
        <button v-if="errorAction === 'unlock'" type="button" class="button button-primary" @click="unlockAndRetry">Unlock board accounts</button>
        <RouterLink v-else-if="errorAction === 'connect'" class="button button-primary" :to="{ name: 'profile/preference', hash: '#boards' }">Connect an account</RouterLink>
      </Oops>
      <div v-else-if="!isImageSearch && error" class="gallery-feedback" role="alert">
        <p>{{ error }}</p>
        <button v-if="board" type="button" class="button button-primary" @click="uiState.retryPosts">Try again</button>
        <button v-if="errorAction === 'unlock'" type="button" class="button button-primary" @click="unlockAndRetry">Unlock board accounts</button>
        <RouterLink v-else-if="errorAction === 'connect'" class="button button-primary" :to="{ name: 'profile/preference', hash: '#boards' }">Connect an account</RouterLink>
      </div>
      <p v-else-if="!isImageSearch && resolving" class="gallery-feedback gallery-feedback-initial" role="status">
        <Loader /> Connecting to the board…
      </p>
      <div v-else-if="!isImageSearch && !board && !boards.length" class="gallery-feedback gallery-feedback-initial empty-state" role="status">
        <Icon name="page-posts" />
        <h2>Where should Tanaka look?</h2>
        <RouterLink class="button button-primary" :to="{ name: 'profile/preference', hash: '#boards' }">Add a board</RouterLink>
      </div>
      <div v-else-if="!isImageSearch && !entries.length" class="gallery-feedback empty-state" role="status">
        <Icon name="page-posts" />
        <h2>Tanaka couldn’t find anything.</h2>
        <p v-if="tags.length > 1">Maybe one fewer tag?</p>
      </div>
      <div v-else-if="!isImageSearch && !ended" class="gallery-feedback">
        <button ref="loadMoreButton" type="button" class="button" @click="load('more')">Load more</button>
      </div>
      <div v-else-if="!isImageSearch" class="gallery-feedback gallery-end">
        <svg class="continued" viewBox="0 0 482 112" role="img" aria-label="End of results"
          fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round">
          <path d="M3 58 16 44 31 30 55 4 57 4 57 31 Q161 32 236 31.5 L390 31 Q392 60 390 85 L322 86 177 85.5 57 86 57 109 40 95Z" />
          <path stroke-width="2.7" d="M402 31 428 84 401 86Z M412 29 446 30 444 85 441 85Z M452 30 479 30 452 83Z" />
          <!-- Hand lettering shares the outline colour and scales with the arrow. -->
          <g stroke-width="3.8">
            <path d="M89 50 102 48 112 49 M101 49 Q99 59 100 70 M119 56 C109 54 109 69 117 67 S127 65 124 59 Q122 55 118 56" />
            <path d="M142 48 Q140 65 142 72 C154 74 162 62 142 59 C155 60 155 47 142 48
              M158 66 C179 67 168 53 161 61 C154 69 160 76 173 72" />
            <path d="M207 49 C198 48 190 61 197 68 Q201 73 210 68
              M224 59 C218 54 212 69 221 69 C228 69 228 60 222 58
              M232 59 233 68 Q239 54 242 67
              M255 46 Q253 57 256 67 L263 70 M250 55 263 54
              M272 50 272 52 M272 59 270 69
              M282 57 281 69 Q287 58 292 61 L292 68
              M301 58 Q299 72 308 68 Q313 66 313 56
              M321 61 C343 66 327 45 320 60 Q317 74 334 67
              M354 61 C346 53 334 66 343 69 Q351 72 355 60 L360 42 Q352 63 356 72" />
          </g>
        </svg>
      </div>
    </div>
    <aside v-if="showIntro" class="guest-intro popover glass-rim" aria-label="Browsing as a guest">
      <div>
        <strong>General by default</strong>
        <span><RouterLink :to="settingsLink('content')">Change ratings</RouterLink> anytime.</span>
      </div>
      <button type="button" class="button button-m button-quiet" @click="dismissedIntro = true">Got it</button>
    </aside>
  </section>
</template>

<style scoped>
.earlier-button {
  position: absolute;
  z-index: 1;
  inset-block-start: 0.4rem;
  inset-inline-start: 0.4rem;
}
.earlier-button:not(:focus-visible) {
  clip-path: inset(50%);
  width: 1px;
  height: 1px;
  padding: 0;
  overflow: hidden;
  pointer-events: none;
}
.guest-intro {
  position: fixed;
  z-index: var(--z-toast);
  left: 50%;
  transform: translateX(-50%);
  bottom: calc(var(--safe-bottom, 0px) + 1.5rem);
  display: flex;
  align-items: center;
  gap: var(--space-3);
  width: max-content;
  max-width: calc(100vw - 2 * var(--space-2));
  padding: var(--space-2);
  padding-inline-start: calc(var(--space-2) + var(--inset-m));
  border-radius: calc(var(--size-m) / 2 + var(--space-2));
  font-size: var(--type-meta);
}
.guest-intro > div { display: grid; gap: var(--space-1); line-height: 1.3; }
.guest-intro button { flex-shrink: 0; }
.guest-intro a { white-space: nowrap; }
@media (max-width: 1024px) {
  .guest-intro { bottom: calc(var(--safe-bottom, 0px) + 7rem); gap: var(--space-1); }
}
.gallery-feedback {
  display: grid;
  justify-items: center;
  gap: var(--space-1);
  padding: 1.25rem;
  color: hsl(var(--text-muted));
  font-size: var(--type-body);
  text-align: center;
}
.gallery-end { justify-items: start; padding-inline: 0; }
.continued {
  width: min(100%, 16rem);
  color: hsl(var(--line));
}
.gallery-feedback p { margin: 0; max-width: 30rem; }
.empty-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: var(--space-2);
  margin-top: var(--space-2);
}
p.gallery-feedback { display: flex; justify-content: center; align-items: center; gap: var(--space-2); }
.gallery-feedback-initial { min-height: 50svh; align-content: center; }
.gallery-feedback .loader { --loader-size: 1.75rem; color: hsl(var(--primary-light)); }
.gallery-feedback-initial .loader { --loader-size: 3.5rem; }
p.gallery-feedback-initial { flex-direction: column; }
</style>
