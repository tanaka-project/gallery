<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import { useEventListener, useResizeObserver } from '@vueuse/core'
import { isNavigationFailure, NavigationFailureType, useRoute, useRouter, type RouteLocationRaw } from 'vue-router'
import { boardLabel, loadActivity, savedSearch, searchFiltersLabel, searchKey, searchLabel, searchLink, searchParts, type SavedSearch } from '@/modules/activity'
import { boards, defaultBoard, everywhereId, resolveBoard } from '@/modules/boards'
import { albumOfScope, albumScope, favoriteSearchFrom, favoriteSearchQuery, favoritesScope, favoriteSortOptions, suggestAlbumTags, suggestFavoriteTags, type FavoriteSort } from '@/modules/favoriteSearch'
import { clearFeedMutes, feedQueryFor, feedRatingsFromQuery, feedScope, isFeedEligible, isFeedPinMuted, toggleFeedPinMuted } from '@/modules/feed'
import { galleryResults, openAlbum, resultTags, savedResults } from '@/modules/galleryResults'
import { focusResults } from '@/modules/galleryNavigation'
import { reduceMotion } from '@/modules/interfaceSettings'
import { usePinnedSearch } from '@/modules/pinnedSearch'
import {
  boardSorts, criteriaFor, criterionDef, criterionSummary, isSavedKind, isSet, joinTerms, readTerm, splitTerms,
  type Criterion, type CriterionDef, type SavedKind, type ScopeKind
} from '@/modules/searchCriteria'
import { boardSearch, canonicalTag, defaultRatings, displayTag, metatagName, parseRatings, parseTagQuery, ratingOptions, searchFilterParams, tagName, type SearchRating } from '@/modules/searchQuery'
import { apple, ariaKeys, useShortcuts } from '@/modules/shortcuts'
import { isTagCategoryKnown, rememberTagCategory, tagCategories, tagCategoryKey, type TagCategoryKey } from '@/modules/tagCategories'
import { useAuthStore } from '@/stores/auth'
import { useUiStore } from '@/stores/ui'
import { postLink } from '@/modules/boards'
import {
  closeReverseSearch,
  expandVisualSearch,
  openReverseSearchPicker,
  parseImageUrl,
  rerunReverseSearch,
  reverseSearchState,
  runReverseSearchFromUrl,
  showWeakMatches,
  visibleBoardMatches,
  visibleExternalMatches,
  weakMatchCount
} from '@/modules/reverseSearch'
import { settingsLink } from '@/modules/settingsNavigation'
import ImageSearchCanvas from '@/components/imageSearchCanvas.vue'
import TagWiki from '@/components/tagWiki.vue'

// The search panel (docs/technical/navigation.md, Search panel): the scope as
// its title, the field, the chosen tags, then one region that lists the tags
// in the results, suggestions while typing, or recent searches, and the
// rating, sort and criteria at its foot. What is typed into the field waits:
// the search runs on Enter in an empty field, the lens, or Ctrl/⌘+Enter at
// any time. Every other change (a tag from the results, a removed tag, a
// rating, the sort, a criterion) runs it at once while the page shows the
// panel's search; on a post or Recents it waits too.
//
// `column` is the gallery's sticky column, `mobile` the phone's sheet (its
// field moves into the pill at `inputTarget`); otherwise a box of its own,
// as in the header's search popout.

export interface SearchPanelPreview {
  scopeLabel?: string
  scopeKind?: ScopeKind
  input?: string
  terms?: string[]
  criteria?: Criterion[]
  order?: string
  ratings?: SearchRating[]
  /** Hide the middle suggestions/results region for compact previews. */
  hideRegion?: boolean
}

const props = defineProps<{ column?: boolean; mobile?: boolean; inputTarget?: string; preview?: SearchPanelPreview }>()
const emit = defineEmits<{ search: [] }>()

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const uiState = useUiStore()
const pins = usePinnedSearch()
const id = useId()
const allRatings = ratingOptions.map((option) => option.value) as SearchRating[]

// --- Scope ------------------------------------------------------------------

interface Scope { id: string; label: string; kind: ScopeKind; group: 'all' | 'yours' | 'board' }

function kindOf(scopeId: string): ScopeKind {
  if (scopeId === feedScope) return 'feed'
  if (scopeId === favoritesScope) return 'favorites'
  if (albumOfScope(scopeId)) return 'album'
  if (scopeId === everywhereId) return 'all'
  return resolveBoard(scopeId)?.family ?? 'danbooru2'
}

const scopeId = ref(defaultBoard.value?.key ?? '')
const scopes = computed<Scope[]>(() => {
  const list: Scope[] = []
  if (boards.value.length > 1) list.push({ id: everywhereId, label: 'All boards', kind: 'all', group: 'all' })
  if (auth.isLoggedIn) list.push({ id: feedScope, label: 'Feed', kind: 'feed', group: 'yours' })
  if (auth.isLoggedIn) list.push({ id: favoritesScope, label: 'Favorites', kind: 'favorites', group: 'yours' })
  // The album its page shows, while there or still chosen.
  const album = openAlbum.value
  if (auth.isLoggedIn && album && (route.name === 'album' || scopeId.value === albumScope(album.id))) {
    list.push({ id: albumScope(album.id), label: album.title, kind: 'album', group: 'yours' })
  }
  for (const board of boards.value) list.push({ id: board.key, label: board.label, kind: board.family, group: 'board' })
  // A board opened from a link outside the list stays choosable.
  const linked = resolveBoard(scopeId.value)
  if (linked && !linked.aggregate && !list.some((item) => item.id === linked.key)) {
    list.push({ id: linked.key, label: linked.label, kind: linked.family, group: 'board' })
  }
  return list
})
const scope = computed<Scope>(() => {
  if (props.preview) {
    return {
      id: scopeId.value || 'preview',
      label: props.preview.scopeLabel ?? 'Danbooru',
      kind: props.preview.scopeKind ?? 'danbooru2',
      group: 'board'
    }
  }
  return scopes.value.find((item) => item.id === scopeId.value) ?? {
    id: scopeId.value,
    label: scopeId.value === everywhereId ? 'All boards' : scopeId.value === feedScope ? 'Feed' : scopeId.value === favoritesScope ? 'Favorites' : albumOfScope(scopeId.value) ? 'Album' : resolveBoard(scopeId.value)?.label ?? 'Search',
    kind: kindOf(scopeId.value),
    group: 'board'
  }
})
const inFeed = computed(() => scope.value.kind === 'feed')
const inFavorites = computed(() => scope.value.kind === 'favorites')
/** Favorites or an album: posts Tanaka keeps, searched by Tanaka itself. */
const inSaved = computed(() => isSavedKind(scope.value.kind))
const feedPins = computed(() => pins.list.value.filter((pin) => pin.inFeed !== false && isFeedEligible(pin)))
const hasMutedFeedPins = computed(() => feedPins.value.some((pin) => isFeedPinMuted(pin.id)))
const albumId = computed(() => Number(albumOfScope(scopeId.value)) || undefined)
const scopeGroups = computed(() => [
  { label: '', items: scopes.value.filter((item) => item.group === 'all') },
  { label: 'Yours', items: imageSearch.value.active ? [] : scopes.value.filter((item) => item.group === 'yours') },
  { label: 'Boards', items: scopes.value.filter((item) => item.group === 'board') }
].filter((group) => group.items.length))

// --- The search being built -------------------------------------------------

const terms = ref<string[]>([])
const criteria = ref<Criterion[]>([])
/** The board order (order:score), or '' for newest. */
const order = ref('')
const favoriteSort = ref<FavoriteSort>('newest')
const ratings = ref<SearchRating[]>([...defaultRatings.value])

interface Draft { scope: string; terms: string[]; criteria: Criterion[]; order: string; favoriteSort: FavoriteSort; ratings: SearchRating[] }

function boardDraft(query: Record<string, unknown>): Draft {
  const board = typeof query.board === 'string' && query.board ? query.board : defaultBoard.value?.key ?? ''
  const { terms: all, filters } = boardSearch(query)
  const split = splitTerms(all, kindOf(board))
  return { scope: board, terms: split.tags, criteria: split.criteria, order: split.order, favoriteSort: 'newest', ratings: filters.ratings ?? [...allRatings] }
}

function savedDraft(query: Record<string, unknown>, scope = favoritesScope): Draft {
  const search = favoriteSearchFrom(query)
  return {
    scope,
    terms: search.tags,
    criteria: search.boards.length ? [{ id: 'board', value: search.boards }] : [],
    order: '',
    favoriteSort: search.sort,
    ratings: search.ratings ?? [...allRatings]
  }
}

function routeDraft() {
  if (route.name === 'posts') return boardDraft(route.query)
  if (route.name === 'feed') return { scope: feedScope, terms: [], criteria: [], order: '', favoriteSort: 'newest' as FavoriteSort, ratings: feedRatingsFromQuery(route.query) ?? [...allRatings] }
  if (route.name === 'favorites') return savedDraft(route.query)
  if (route.name === 'album') return savedDraft(route.query, albumScope(Number(route.params.id)))
}

function draftKey(draft: Draft) {
  return JSON.stringify([
    draft.scope, draft.terms, draft.criteria.filter(isSet), draft.scope === favoritesScope ? draft.favoriteSort : draft.order,
    allRatings.filter((rating) => draft.ratings.includes(rating))
  ])
}

const current = computed<Draft>(() => ({
  scope: scopeId.value, terms: terms.value, criteria: criteria.value, order: order.value, favoriteSort: favoriteSort.value, ratings: ratings.value
}))
const appliedKey = ref('')
const stale = computed(() => Boolean(appliedKey.value) && draftKey(current.value) !== appliedKey.value)
// Each change restarts the pulse by swapping between two identical animations.
const pulseFlip = ref(false)
watch(() => draftKey(current.value), () => { pulseFlip.value = !pulseFlip.value })

function populate(draft: Draft) {
  scopeId.value = draft.scope
  terms.value = [...draft.terms]
  criteria.value = draft.criteria.map((criterion) => ({ ...criterion, value: [...criterion.value] }))
  order.value = draft.order
  favoriteSort.value = draft.favoriteSort
  ratings.value = [...draft.ratings]
  input.value = ''
  held = false
  historyOpen.value = false
  active.value = -1
}

// --- Scope changes ------------------------------------------------------------

// An album and the Feed keep their own order.
const sortOptions = computed(() => scope.value.kind === 'album' || inFeed.value ? []
  : inFavorites.value ? favoriteSortOptions.map((option) => ({ value: option.value as string, label: option.label }))
  : boardSorts(scope.value.kind as Exclude<ScopeKind, SavedKind | 'feed'>))
const sort = computed({
  get: () => inFavorites.value ? favoriteSort.value : order.value,
  set: (value: string) => {
    if (inFavorites.value) favoriteSort.value = value as FavoriteSort
    else order.value = value
  }
})

const sameRatings = (a: SearchRating[], b: SearchRating[]) => a.length === b.length && a.every((rating) => b.includes(rating))

function chooseScope(item: Scope) {
  if (item.id === scopeId.value) return
  if (reverseSearchState.value.active) {
    scopeId.value = item.id
    void rerunReverseSearch(item.group === 'board' ? item.id : undefined)
    return
  }
  const before = scope.value
  const allByDefault = (kind: ScopeKind) => isSavedKind(kind) || kind === 'feed'
  void morph(() => {
    // Feed and Favorites show every rating by default, boards use the device default;
    // a choice of the user's own stays.
    if (allByDefault(item.kind) && !allByDefault(before.kind) && sameRatings(ratings.value, defaultRatings.value)) ratings.value = [...allRatings]
    if (!allByDefault(item.kind) && allByDefault(before.kind) && sameRatings(ratings.value, allRatings)) ratings.value = [...defaultRatings.value]
    scopeId.value = item.id
    const ids = criteriaFor(item.kind).map((def) => def.id)
    criteria.value = criteria.value.filter((criterion) => ids.includes(criterion.id))
    if (!allByDefault(item.kind) && !boardSorts(item.kind as Exclude<ScopeKind, SavedKind | 'feed'>).some((option) => option.value === order.value)) order.value = ''
  })
}

function manageBoards() {
  void router.push({ name: 'profile/preference', hash: '#boards' })
  emit('search')
}

// --- Field and list -------------------------------------------------------------

const input = ref('')
const typingExclude = computed(() => input.value.trimStart().startsWith('-'))
const imageSearch = computed(() => reverseSearchState.value)
const unhydratedMatches = computed(() => visibleBoardMatches.value.filter((m) => !m.post))
const manualLinks = computed(() => {
  const src = imageSearch.value.sourceUrl
  if (!src) {
    return {
      saucenao: 'https://saucenao.com/',
      iqdb: 'https://iqdb.org/',
      ascii2d: 'https://ascii2d.net/'
    }
  }
  const enc = encodeURIComponent(src)
  return {
    saucenao: `https://saucenao.com/search.php?url=${enc}`,
    iqdb: `https://iqdb.org/?url=${enc}`,
    ascii2d: `https://ascii2d.net/search/url/${enc}`
  }
})
const historyOpen = ref(false)
const active = ref(-1)
const tab = ref<'tags' | 'filters'>('tags')
const ratingHint = ref<{ key: number; label: string; state: string }>()
let ratingHintTimer: ReturnType<typeof setTimeout> | undefined
let ratingHintSeq = 0
function showRatingHint(payload: { label: string; state: string }) {
  clearTimeout(ratingHintTimer)
  ratingHint.value = { key: ++ratingHintSeq, label: payload.label, state: payload.state }
  ratingHintTimer = setTimeout(() => { ratingHint.value = undefined }, 1800)
}
watch(input, (value) => {
  if (props.mobile && value.trim() && tab.value === 'filters') tab.value = 'tags'
})
onBeforeUnmount(() => clearTimeout(ratingHintTimer))
const field = ref<HTMLInputElement>()
const termList = ref<HTMLElement>()
/** The chosen tag that has the focus, for the roving tab stop. */
const termFocus = ref(0)
const list = ref<HTMLElement>()
/** The tag travelling from the list to the chosen terms, for the view transition. */
const flying = ref<string>()

const mode = computed(() => historyOpen.value ? 'history' : input.value.trim() ? 'suggest' : 'results')
/** The list grows away from the field: upward when the field is below it. */
const fieldBelow = computed(() => props.mobile || mode.value === 'history')

interface ListTag { name: string; category: TagCategoryKey; count?: number }

// Suggestions for the typed text, from the scope's board or the favorites.
const typedName = computed(() => tagName(canonicalTag(input.value)))
const suggestions = ref<ListTag[]>([])
const suggestionStatus = ref<'loading' | 'unavailable' | ''>('')
let suggestTimer: ReturnType<typeof setTimeout> | undefined
let suggestAbort: AbortController | undefined

watch([typedName, scopeId], ([name]) => {
  if (props.preview) return
  clearTimeout(suggestTimer)
  suggestAbort?.abort()
  suggestions.value = []
  suggestionStatus.value = ''
  if (name.length < 2 || /^[a-z][a-z0-9_]*:/i.test(name)) return
  suggestionStatus.value = 'loading'
  suggestTimer = setTimeout(() => void lookUp(name), 220)
})

async function lookUp(name: string) {
  const controller = new AbortController()
  suggestAbort = controller
  try {
    let found: ListTag[]
    if (inSaved.value) {
      const boardsChosen = criteria.value.find((criterion) => criterion.id === 'board')?.value
      const search = { tags: terms.value, ratings: sameRatings(ratings.value, allRatings) ? undefined : ratings.value, boards: boardsChosen ?? [] }
      const rows = albumId.value ? await suggestAlbumTags(albumId.value, name, search) : await suggestFavoriteTags(name, search)
      found = rows.map((row) => ({ name: row.value, category: categoryKey(row.category), count: row.count }))
      for (const row of rows) rememberTagCategory(row.value, row.category)
    } else {
      const board = resolveBoard(scopeId.value)
      const rows = board?.suggestTags ? await board.suggestTags(name, controller.signal) : []
      found = rows.map((row) => ({ name: row.value, category: categoryKey(row.category) }))
      for (const row of rows) rememberTagCategory(row.value, row.category)
    }
    if (controller.signal.aborted) return
    // Names that start with the text first, in the board's order.
    suggestions.value = [...found.filter((tag) => tag.name.startsWith(name)), ...found.filter((tag) => !tag.name.startsWith(name))]
    suggestionStatus.value = ''
  } catch {
    if (!controller.signal.aborted) suggestionStatus.value = 'unavailable'
  }
}

function categoryKey(category: number): TagCategoryKey {
  return tagCategories.find((item) => item.id === category)?.key ?? 'general'
}

// The tags in the gallery's results, with board-wide counts on one Danbooru
// board; on Favorites, the most common tags among the favorites found.
const facetsShown = computed(() => inSaved.value && (route.name === 'favorites' || route.name === 'album') && savedResults.value?.scope === scopeId.value
  ? savedResults.value.facets : undefined)
const resultsShown = computed(() => {
  const results = galleryResults.value
  return results && (route.name === 'posts' || route.name === 'post') && !inSaved.value ? results : undefined
})
const listedTags = computed(() => resultsShown.value ? resultTags(resultsShown.value.posts, terms.value) : [])
const boardCounts = ref(new Map<string, number>())
const countBoard = computed(() => {
  const board = resolveBoard(resultsShown.value?.board)
  return board && !board.aggregate && board.tagCounts ? board : undefined
})
const limits: Record<TagCategoryKey, number> = { character: 8, copyright: 6, artist: 6, general: 30, meta: 0 }
const groupLabels: Record<TagCategoryKey, string> = { character: 'Characters', copyright: 'Series', artist: 'Artists', general: 'Tags', meta: 'Meta' }
const resultGroups = computed(() => (['character', 'copyright', 'artist', 'general'] as const)
  .map((key) => ({
    key,
    label: groupLabels[key],
    tags: facetsShown.value
      ? facetsShown.value[key].filter((facet) => !terms.value.some((term) => tagName(term) === facet.tag)).slice(0, limits[key])
        .map((facet): ListTag => ({ name: facet.tag, category: key, count: facet.count }))
      : listedTags.value.filter((tag) => tag.category === key).slice(0, limits[key])
      .map((tag): ListTag => ({ name: tag.name, category: tag.category, count: countBoard.value ? boardCounts.value.get(tag.name) : undefined }))
  }))
  .filter((group) => group.tags.length))

let countsFor = ''
watch(() => [countBoard.value?.key, resultGroups.value.flatMap((group) => group.tags.map((tag) => tag.name))] as const, async ([key, names]) => {
  if (props.preview) return
  const board = countBoard.value
  if (!board?.tagCounts || !key) return
  const missing = names.filter((name) => !boardCounts.value.has(name))
  if (countsFor !== key) {
    countsFor = key
    boardCounts.value = new Map()
  }
  if (!missing.length) return
  try {
    const found = await board.tagCounts(missing)
    if (countsFor !== key) return
    const next = new Map(boardCounts.value)
    found.forEach((info, name) => next.set(name, info.count))
    boardCounts.value = next
  } catch {
    // Counts are extra; the list stays without them.
  }
}, { immediate: true })

const groups = computed(() => mode.value === 'suggest'
  ? [{ key: 'all', label: 'Suggestions', tags: suggestions.value }]
  : mode.value === 'results' ? resultGroups.value : [])

/** A metatag being typed (width:>=1920, order:score), offered as a criterion or the sort. */
const metatag = computed(() => {
  if (mode.value !== 'suggest') return
  const term = input.value.trim().toLowerCase().replace(/\s+/g, '_')
  const read = readTerm(term, scope.value.kind)
  if (!read) return
  if (read.order) {
    const label = sortOptions.value.find((option) => option.value === read.order)?.label ?? read.order
    return { ...read, label: `Sort by ${label.toLowerCase()}` }
  }
  return { ...read, label: `Add criterion: ${criterionSummary(read.criterion!)}` }
})
type MetaOption = NonNullable<typeof metatag.value>

// Recent searches, read when the list opens.
const history = ref<SavedSearch[]>([])
const historyStatus = ref<'loading' | 'unavailable' | ''>('')
const showHistory = computed(() => auth.isLoggedIn)
let historyTicket = 0
async function readHistory() {
  const ticket = ++historyTicket
  historyStatus.value = history.value.length ? '' : 'loading'
  try {
    const activity = await loadActivity()
    if (ticket !== historyTicket) return
    const seen = new Set<string>()
    history.value = activity.searches.filter((search) => {
      const key = searchKey(search)
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    historyStatus.value = ''
  } catch {
    if (ticket === historyTicket) historyStatus.value = history.value.length ? '' : 'unavailable'
  }
}
watch(() => [auth.user?.id, uiState.historyVersion], () => { history.value = [] })

/** A past search as the panel would show it: its tags, then its board, order, criteria and ratings. */
function pastParts(search: SavedSearch) {
  const parts = searchParts(search)
  const ratingsShown = boardSearch({ ...search }).filters.ratings
  const extras = ratingsShown && !sameRatings(ratingsShown, defaultRatings.value)
    ? [ratingsShown.map((rating) => ratingOptions.find((option) => option.value === rating)?.label).join(' or ')] : []
  return { tags: parts.tags, details: [boardLabel(search.board), ...parts.details, ...extras].join(' · ') }
}

/** Recent searches the typed text narrows: every word must be in a search's
    tags or board, so typing in the history finds a past search. */
const shownHistory = computed(() => {
  const words = input.value.toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return history.value
  return history.value.filter((search) => {
    const text = `${pastParts(search).tags.join(' ')} ${boardLabel(search.board)}`.toLowerCase()
    return words.every((word) => text.includes(word))
  })
})

/** A direct image URL typed or pasted into the field. */
const imageUrlOption = computed(() => {
  if (mode.value !== 'suggest') return
  const url = parseImageUrl(input.value)
  if (!url) return
  let host = ''
  try { host = new URL(url).hostname } catch { /* ignore */ }
  return { imageUrl: url, host }
})
type ImageUrlOption = NonNullable<typeof imageUrlOption.value>

function searchByImageUrl(url: string) {
  input.value = ''
  active.value = -1
  emit('search')
  void runReverseSearchFromUrl(url, { scopeBoard: scope.value.group === 'board' ? scope.value.id : undefined })
}

/** The options in their own order, the one next to the field first. */
const options = computed<(ListTag | SavedSearch | MetaOption | ImageUrlOption)[]>(() => mode.value === 'history'
  ? shownHistory.value
  : [
      ...(imageUrlOption.value ? [imageUrlOption.value] : []),
      ...(metatag.value ? [metatag.value] : []),
      ...groups.value.flatMap((group) => group.tags)
    ])

type Entry =
  | { kind: 'label'; key: string; text: string }
  | { kind: 'tag'; key: string; tag: ListTag; index: number }
  | { kind: 'past'; key: string; item: SavedSearch; index: number }
  | { kind: 'meta'; key: string; option: MetaOption; index: number }
  | { kind: 'image-url'; key: string; option: ImageUrlOption; index: number }

/** What the region draws, top to bottom. Where the field is below, the
    groups and their rows run upward, each group's label above its rows. */
const entries = computed<Entry[]>(() => {
  if (mode.value === 'history') {
    const past = shownHistory.value.map((item, index) => ({ kind: 'past' as const, key: `past-${searchKey(item)}`, item, index }))
    return fieldBelow.value ? past.reverse() : past
  }
  const rows: Entry[] = []
  let index = 0
  if (imageUrlOption.value) rows.push({ kind: 'image-url', key: 'image-url', option: imageUrlOption.value, index: index++ })
  if (metatag.value) rows.push({ kind: 'meta', key: 'meta', option: metatag.value, index: index++ })
  const blocks = groups.value.map((group) => {
    const block: Entry[] = group.tags.map((tag) => ({ kind: 'tag' as const, key: `${group.key}-${tag.name}`, tag, index: index++ }))
    if (fieldBelow.value) block.reverse()
    return mode.value === 'results' ? [{ kind: 'label' as const, key: `label-${group.key}`, text: group.label }, ...block] : block
  })
  if (fieldBelow.value) blocks.reverse()
  const tags = blocks.flat()
  return fieldBelow.value ? [...tags, ...rows] : [...rows, ...tags]
})

const heading = computed(() => {
  if (mode.value === 'history') return 'Recent searches'
  if (mode.value === 'suggest') return inFavorites.value ? 'In your favorites' : albumId.value ? 'In this album' : scope.value.kind === 'all' ? 'On your boards' : `On ${scope.value.label}`
  return 'In these results'
})

const emptyText = computed(() => {
  if (mode.value === 'history') {
    if (history.value.length && input.value.trim()) return 'No recent search like that. Enter adds it as a tag.'
    return historyStatus.value === 'loading' ? 'Loading recent searches…' : historyStatus.value === 'unavailable' ? 'Recent searches unavailable.' : 'No recent searches yet.'
  }
  if (mode.value === 'suggest') {
    if (imageUrlOption.value) return ''
    if (suggestionStatus.value === 'loading') return 'Looking up tags…'
    if (suggestionStatus.value === 'unavailable') return 'Suggestions unavailable. Enter adds the tag anyway.'
    return typedName.value.length < 2 || metatag.value ? '' : 'Nothing like that here. Enter adds it anyway.'
  }
  if (!resultsShown.value) return ''
  return resultsShown.value.posts.length ? 'Every result shares these tags.' : ''
})

function shortCount(count: number) {
  if (count >= 1_000_000) return (count / 1_000_000).toFixed(count >= 10_000_000 ? 0 : 1).replace(/\.0$/, '') + 'M'
  if (count >= 1000) return (count / 1000).toFixed(count >= 10_000 ? 0 : 1).replace(/\.0$/, '') + 'k'
  return String(count)
}
const countLabel = (tag: ListTag) => tag.count === undefined ? '' : inSaved.value ? String(tag.count) : shortCount(tag.count)
const countTitle = (tag: ListTag) => tag.count === undefined ? undefined : inSaved.value
  ? `${tag.count} ${albumId.value ? (tag.count === 1 ? 'post' : 'posts') + ' in this album' : 'of your favorites'}`
  : `${tag.count.toLocaleString()} posts on ${countBoard.value?.label ?? scope.value.label}`

// The chosen tags keep their category's colour; unknown ones are looked up once.
watch(terms, (list) => {
  const board = resolveBoard(inSaved.value ? undefined : scopeId.value)
  const unknown = list.map((term) => tagName(term)).filter((name) => !metatagName(name) && !isTagCategoryKnown(name))
  if (!unknown.length || !board?.tagCategories) return
  for (const name of unknown) rememberTagCategory(name, -1)
  void board.tagCategories(unknown).then((found) => found.forEach((category, name) => rememberTagCategory(name, category))).catch(() => {})
}, { immediate: true })
const termCategory = (term: string) => tagCategoryKey(tagName(term)) ?? 'general'

/** Applies a change with a view transition: the field glides, a chosen tag flies into the terms. */
async function morph(update: () => void) {
  if (!document.startViewTransition || reduceMotion() || document.visibilityState !== 'visible') {
    update()
    return
  }
  document.documentElement.classList.add('sp-vt')
  const transition = document.startViewTransition(async () => {
    update()
    await nextTick()
  })
  void transition.ready.catch(() => {})
  try { await transition.finished } catch { /* skipped */ }
  document.documentElement.classList.remove('sp-vt')
  flying.value = undefined
}

/** Adds a tag; the same name replaces its other polarity in place. */
function addTag(text: string, exclude = typingExclude.value) {
  if (reverseSearchState.value.active) closeReverseSearch()
  const term = canonicalTag(text, exclude || text.trim().startsWith('-'))
  if (!term) return
  const name = tagName(term)
  const read = readTerm(term, scope.value.kind)
  if (read) return applyMetatag(read)
  const typed = Boolean(input.value.trim())
  flying.value = name
  void morph(() => {
    if (typed) holdChange()
    const at = terms.value.findIndex((item) => tagName(item) === name)
    if (at >= 0) terms.value = terms.value.map((item, index) => index === at ? term : item)
    else terms.value = [...terms.value, term]
    input.value = ''
    active.value = -1
  })
}

function toggleTerm(term: string) {
  terms.value = terms.value.map((item) => item === term ? (term.startsWith('-') ? term.slice(1) : '-' + term) : item)
}

function removeTerm(term: string) {
  void morph(() => { terms.value = terms.value.filter((item) => item !== term) })
}

function editTerm(term: string) {
  terms.value = terms.value.filter((item) => item !== term)
  input.value = (term.startsWith('-') ? '-' : '') + displayTag(term)
  void nextTick(() => {
    field.value?.focus()
    const end = input.value.length
    field.value?.setSelectionRange(end, end)
  })
}

function clearTerms() {
  void morph(() => { terms.value = [] })
}

function openHistory(open: boolean) {
  if (historyOpen.value === open || (open && !showHistory.value)) return
  if (open) void readHistory()
  void morph(() => {
    historyOpen.value = open
    active.value = open ? 0 : -1
  })
}

/** ↓ from the newest search on the desktop: back to the field in the tag
    mode, where typing still works (chosen tags take focus and block it). Typed
    text has its first suggestion ready; the next ↓ goes on from there. */
function leaveHistory() {
  const typed = Boolean(input.value.trim())
  void morph(() => {
    historyOpen.value = false
    active.value = typed ? 0 : -1
  })
}

/** A past search replaces the whole search and runs. */
function useHistory(item: SavedSearch) {
  historyOpen.value = false
  void go(searchLink(item))
}

function applyMetatag(option: { criterion?: Criterion; order?: string }) {
  if (input.value.trim()) holdChange()
  input.value = ''
  active.value = -1
  if (option.order) {
    order.value = option.order
    return
  }
  const criterion = option.criterion
  if (!criterion) return
  criteria.value = [...criteria.value.filter((item) => item.id !== criterion.id), criterion]
  if (props.mobile) tab.value = 'filters'
  void nextTick(() => reveal(criteriaList.value, criteriaList.value?.querySelector(`[data-criterion="${criterion.id}"]`)))
}

// --- A tag's wiki ---------------------------------------------------------------

// Read from the scope's board; for All boards or saved posts, from the one
// board chosen, else the default board.
const wiki = ref<InstanceType<typeof TagWiki>>()
const wikiBoard = computed(() => {
  if (!inSaved.value && scopeId.value !== everywhereId) return resolveBoard(scopeId.value)
  const chosen = criteria.value.find((criterion) => criterion.id === 'board')?.value
  return resolveBoard(chosen?.length === 1 ? chosen[0] : defaultBoard.value?.key)
})
const rowOf = (tag: ListTag) => list.value?.querySelector<HTMLElement>(`[data-index="${options.value.indexOf(tag)}"]`)
function openWiki(tag: ListTag, from?: HTMLElement | null) {
  const anchor = from ?? rowOf(tag)
  if (anchor && wikiBoard.value) void wiki.value?.show(tag.name, tag.category, anchor)
}

// On a touch screen a long press on a row offers what a pointer finds on
// hover: add, exclude, and the wiki, in a sheet over a scrim. The sheet
// opens while the finger still holds the row; its release lands on the
// scrim and leaves it open.
const pressed = ref<ListTag>()
const holdTrigger = ref<HTMLButtonElement>()
let holdTimer = 0
let holdStart: [number, number] | undefined
let holdFired = false
function holdDown(event: PointerEvent, tag: ListTag) {
  // The menu is the phone's sheet; elsewhere a pointer finds the tools on hover.
  if (event.pointerType === 'mouse' || !props.mobile) return
  holdFired = false
  holdStart = [event.clientX, event.clientY]
  clearTimeout(holdTimer)
  holdTimer = window.setTimeout(() => {
    holdFired = true
    getSelection()?.removeAllRanges()
    pressed.value = tag
    navigator.vibrate?.(10)
    void nextTick(() => holdTrigger.value?.click())
  }, 500)
}
function holdMove(event: PointerEvent) {
  if (holdStart && Math.hypot(event.clientX - holdStart[0], event.clientY - holdStart[1]) > 8) holdCancel()
}
function holdCancel() {
  clearTimeout(holdTimer)
  holdStart = undefined
}
/** A row's tap, unless it ended a long press. */
function rowClick(tag: ListTag) {
  if (holdFired) {
    holdFired = false
    return
  }
  addTag(tag.name)
}

// --- Running the search -----------------------------------------------------

const isOwnFavorites = (term: string) => /^(ord)?fav:me$/i.test(term)

function destination(): RouteLocationRaw | undefined {
  const own = auth.isLoggedIn && terms.value.some(isOwnFavorites)
  const tags = terms.value.filter((term) => !own || !isOwnFavorites(term))
  // fav:me (or ordfav:me) in a board search means this account's favorites.
  if (albumId.value && !own) {
    return {
      name: 'album',
      params: { id: albumId.value },
      query: favoriteSearchQuery({
        tags,
        boards: criteria.value.find((criterion) => criterion.id === 'board')?.value ?? [],
        sort: 'newest',
        ratings: sameRatings(ratings.value, allRatings) ? undefined : ratings.value
      })
    }
  }
  if (inFeed.value) {
    return {
      name: 'feed',
      query: feedQueryFor(sameRatings(ratings.value, allRatings) ? undefined : ratings.value)
    }
  }
  if (inFavorites.value || own) {
    const boardDefault = !inFavorites.value && sameRatings(ratings.value, defaultRatings.value)
    return {
      name: 'favorites',
      query: favoriteSearchQuery({
        tags,
        boards: inFavorites.value ? criteria.value.find((criterion) => criterion.id === 'board')?.value ?? [] : [],
        sort: inFavorites.value ? favoriteSort.value : 'newest',
        ratings: boardDefault || sameRatings(ratings.value, allRatings) ? undefined : ratings.value
      })
    }
  }
  if (!scopeId.value) return
  const all = joinTerms(tags, criteria.value, order.value)
  return {
    name: 'posts',
    query: {
      board: scopeId.value,
      tags: all.join(' ') || undefined,
      ...searchFilterParams({ sort: 'newest', ratings: sameRatings(ratings.value, allRatings) ? undefined : ratings.value })
    }
  }
}

/** Where the search last sent the page, until the page gets there. */
let pending = ''

async function go(location: RouteLocationRaw, toResults = false, quiet = false) {
  historyOpen.value = false
  active.value = -1
  const path = router.resolve(location).fullPath
  // A change made at once leaves a page that already shows it (or is about
  // to) alone; the lens and Enter load it again.
  if (quiet && (path === route.fullPath || path === pending)) return
  pending = path
  const failure = await router.push(location)
  if (pending === path) pending = ''
  const same = isNavigationFailure(failure, NavigationFailureType.duplicated)
  if (same && !quiet) uiState.retryPosts()
  if ((failure && !same) || quiet) return
  emit('search')
  // Only once the grid has let go of the old results (after its watchers
  // and render), or it would focus their first tile just before they leave.
  if (toResults) setTimeout(() => { focusResults.value = true })
}

/** Runs the search, with any typed text added first. Run `quiet`, it keeps the sheet or popout open. */
function run(toResults = false, quiet = false) {
  const pastedUrl = parseImageUrl(input.value)
  if (pastedUrl) {
    searchByImageUrl(pastedUrl)
    return
  }
  if (reverseSearchState.value.active) closeReverseSearch()
  if (input.value.trim()) {
    const typed = input.value
    input.value = ''
    const term = canonicalTag(typed, typed.trim().startsWith('-'))
    const read = term && readTerm(term, scope.value.kind)
    if (read) applyMetatag(read)
    else if (term) terms.value = [...terms.value.filter((item) => tagName(item) !== tagName(term)), term]
  }
  const location = destination()
  if (!location) return
  void go(location, toResults, quiet)
}

// While the page shows the panel's search, a change runs it at once, except
// what the field and a typed number add: they wait for Enter or the lens.
const live = computed(() => route.name === 'posts' || route.name === 'feed' || route.name === 'favorites' || route.name === 'album')
let held = false
function holdChange() { held = true }
function runLive() {
  if (props.preview || reverseSearchState.value.active) return
  if (live.value && stale.value) run(false, true)
}

function submit(exclude?: boolean | Event) {
  const excluded = exclude === true
  if (props.preview) return
  const chosen = options.value[active.value]
  if (mode.value === 'history' && chosen) return useHistory(chosen as SavedSearch)
  if (mode.value === 'history' && input.value.trim()) historyOpen.value = false
  if (chosen && 'imageUrl' in chosen) return searchByImageUrl(chosen.imageUrl)
  if (chosen && 'label' in chosen) return applyMetatag(chosen)
  if (chosen) return addTag((chosen as ListTag).name, excluded || typingExclude.value)
  const pastedUrl = parseImageUrl(input.value)
  if (pastedUrl) return searchByImageUrl(pastedUrl)
  if (input.value.trim()) return addTag(input.value, excluded || typingExclude.value)
  run()
}

// The pin takes the history button's place while the field shows the search
// the page shows: pinning means this search; history is a Clear all away.
const shownSearch = computed(() => route.name === 'posts' && !stale.value ? savedSearch(route.query) : undefined)
const pinButton = ref<HTMLButtonElement>()
const showPin = computed(() => auth.isLoggedIn && !imageSearch.value.active && Boolean(shownSearch.value) && !input.value && !historyOpen.value && (terms.value.length > 0 || criteria.value.some(isSet) || Boolean(order.value)))
const pinned = computed(() => pins.isPinned(shownSearch.value))
const pinUpdating = computed(() => pins.hasSameTagsPin(shownSearch.value))
function togglePin() {
  if (shownSearch.value) void pins.toggle(shownSearch.value, pinButton.value)
}

// --- Keyboard ---------------------------------------------------------------

// The arrows walk away from the field and back: through the chosen tags
// (when nothing is typed), then the list's options. Away is down on the
// desktop column and up where the field is below the list.
const away = computed(() => fieldBelow.value ? 'ArrowUp' : 'ArrowDown')
const back = computed(() => fieldBelow.value ? 'ArrowDown' : 'ArrowUp')
/** The chosen tags in walking order, the one next to the field first. */
const walkTerms = computed(() => mode.value === 'results' ? (props.mobile ? [...terms.value].reverse() : terms.value) : [])

function focusTerm(term: string | undefined) {
  if (term === undefined) return field.value?.focus()
  termFocus.value = terms.value.indexOf(term)
  active.value = -1
  void nextTick(() => termList.value?.querySelectorAll<HTMLElement>('.sp-term')[termFocus.value]?.focus())
}

function keydown(event: KeyboardEvent) {
  if (event.isComposing) return
  const items = options.value.length
  if (event.key === 'Enter' && (apple ? event.metaKey : event.ctrlKey)) {
    event.preventDefault()
    run(true)
  } else if (event.key === 'Enter') {
    // Here rather than by the form: in the phone's pill the field is outside it.
    event.preventDefault()
    submit(event.shiftKey)
  } else if (event.key === 'ArrowUp' && !props.mobile && mode.value === 'results' && !input.value && active.value < 0 && showHistory.value) {
    event.preventDefault()
    openHistory(true)
  } else if (event.key === away.value) {
    event.preventDefault()
    if (active.value < 0 && walkTerms.value.length) focusTerm(walkTerms.value[0])
    else if (items) active.value = Math.min(items - 1, active.value + 1)
  } else if (event.key === 'ArrowDown' && !props.mobile && mode.value === 'history' && active.value <= 0) {
    event.preventDefault()
    leaveHistory()
  } else if (event.key === back.value && active.value >= 0) {
    event.preventDefault()
    if (active.value === 0 && walkTerms.value.length) focusTerm(walkTerms.value[walkTerms.value.length - 1])
    else active.value -= 1
  } else if (event.key === back.value && mode.value === 'history') {
    event.preventDefault()
    openHistory(false)
  } else if (event.key === 'ArrowRight' && active.value >= 0 && field.value?.selectionStart === input.value.length && options.value[active.value] && 'category' in options.value[active.value]) {
    event.preventDefault()
    openWiki(options.value[active.value] as ListTag)
  } else if ((event.key === 'Escape' || event.key === 'Tab') && historyOpen.value) {
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
    }
    openHistory(false)
  } else if (event.key === 'Escape' && (mode.value !== 'results' || active.value >= 0)) {
    event.preventDefault()
    event.stopPropagation()
    if (input.value) input.value = ''
    else active.value = -1
  }
}

// On a chosen tag: the arrows walk on, Delete removes it, the exclude key
// excludes or includes it, Enter takes it back into the field, Escape returns.
function termKeydown(event: KeyboardEvent, term: string) {
  if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.target !== event.currentTarget) return
  const walk = walkTerms.value
  const at = walk.indexOf(term)
  if (event.key === away.value) {
    event.preventDefault()
    if (at < walk.length - 1) focusTerm(walk[at + 1])
    else if (options.value.length) {
      field.value?.focus()
      active.value = 0
    }
  } else if (event.key === back.value) {
    event.preventDefault()
    focusTerm(at > 0 ? walk[at - 1] : undefined)
  } else if (event.key === 'Delete' || event.key === 'Backspace') {
    event.preventDefault()
    const next = walk[at + 1] ?? walk[at - 1]
    removeTerm(term)
    focusTerm(next)
  } else if (event.key === 'Enter') {
    event.preventDefault()
    editTerm(term)
  } else if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    field.value?.focus()
  }
}

useShortcuts({
  'search-exclude': {
    when: () => !props.preview && document.activeElement?.parentElement === termList.value && document.activeElement?.classList.contains('sp-term') === true,
    run: () => {
      const term = terms.value[termFocus.value]
      if (!term) return
      const flipped = term.startsWith('-') ? term.slice(1) : '-' + term
      toggleTerm(term)
      focusTerm(flipped)
    }
  }
})

watch(input, () => { active.value = input.value.trim() || historyOpen.value ? 0 : -1 })

/** Scrolls the list to its first item, next to the field: the top, or the bottom where the field is below. */
function settle() {
  void nextTick(() => {
    const element = list.value
    if (element) {
      element.scrollTop = fieldBelow.value ? element.scrollHeight : 0
      syncScrollFade(element)
    }
  })
}
watch([terms, scopeId, () => mode.value, () => galleryResults.value, tab], settle)
// The first open shows the list before the searches arrive, and typing narrows it.
watch(() => shownHistory.value.length, () => { if (mode.value === 'history') settle() })

// Drive edge fades from scrollTop rather than CSS scroll-driven animations:
// iOS WebKit mis-evaluates scroll(self block) with length animation-range at
// scrollTop 0, leaving the top fade covering the first heading.
function syncScrollFade(el: HTMLElement | undefined) {
  if (!el) return
  const rootSize = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
  const size = parseFloat(getComputedStyle(el).getPropertyValue('--fade-size')) * rootSize || 0
  const max = el.scrollHeight - el.clientHeight
  if (max <= 1 || size <= 0) {
    el.style.setProperty('--fade-start', '0px')
    el.style.setProperty('--fade-end', '0px')
    return
  }
  const top = Math.max(0, Math.min(max, el.scrollTop))
  const start = top <= 1 ? 0 : Math.min(size, top)
  const remaining = max - top
  const end = remaining <= 1 ? 0 : Math.min(size, remaining)
  el.style.setProperty('--fade-start', `${start}px`)
  el.style.setProperty('--fade-end', `${end}px`)
}

function bindScrollFade(target: typeof list) {
  let frame = 0
  const schedule = () => {
    if (frame) return
    frame = requestAnimationFrame(() => {
      frame = 0
      syncScrollFade(target.value)
    })
  }
  useEventListener(target, 'scroll', schedule, { passive: true })
  useResizeObserver(target, schedule)
  watch(target, () => void nextTick(() => syncScrollFade(target.value)), { immediate: true })
  onBeforeUnmount(() => { if (frame) cancelAnimationFrame(frame) })
}

bindScrollFade(list)

/**
 * Scrolls a list just enough to show an item clear of its fades. Only that
 * list moves: scrollIntoView would scroll the page and the column too.
 */
function reveal(container: HTMLElement | undefined, item: Element | null | undefined) {
  if (!container || !item) return
  const fade = parseFloat(getComputedStyle(container).getPropertyValue('--fade-size')) * 16 || 0
  const box = container.getBoundingClientRect()
  const rect = item.getBoundingClientRect()
  if (rect.top < box.top + fade) container.scrollTop -= box.top + fade - rect.top
  else if (rect.bottom > box.bottom - fade) container.scrollTop += rect.bottom - (box.bottom - fade)
}

watch(active, async (index) => {
  await nextTick()
  reveal(list.value, list.value?.querySelector(`[data-index="${index}"]`))
})

// --- Criteria -----------------------------------------------------------------

// Rows the user added, each a small form for one metatag. Only the ones in
// use show; the rest wait in the Add criterion menu.
const criteriaList = ref<HTMLElement>()
bindScrollFade(criteriaList)
watch([entries, () => tab.value], () => void nextTick(() => syncScrollFade(list.value)), { flush: 'post' })
watch([criteria, () => tab.value], () => void nextTick(() => syncScrollFade(criteriaList.value)), { deep: true, flush: 'post' })
const available = computed(() => criteriaFor(scope.value.kind))
// Favorites and albums offer the boards their posts come from, with how
// many each has; before the first answer, and on a board's own search,
// every board without a count.
const boardChoices = computed((): { value: string; label: string; count?: number }[] => {
  const counted = facetsShown.value && savedResults.value?.boards
  if (!counted) return boards.value.map((board) => ({ value: board.key, label: board.label }))
  const chosen = criteria.value.find((criterion) => criterion.id === 'board')?.value ?? []
  const listed = counted.filter((entry) => entry.count > 0 || chosen.includes(entry.board))
  for (const board of chosen) if (!listed.some((entry) => entry.board === board)) listed.push({ board, count: 0 })
  return listed.map((entry) => ({ value: entry.board, label: resolveBoard(entry.board)?.label ?? entry.board, count: entry.count }))
})
function choicesOf(def: CriterionDef) {
  return def.id === 'board' ? boardChoices.value : def.choices ?? []
}
const addGroups = computed(() => {
  const found = new Map<string, CriterionDef[]>()
  for (const def of available.value) {
    if (criteria.value.some((criterion) => criterion.id === def.id)) continue
    found.set(def.group, [...(found.get(def.group) ?? []), def])
  }
  return [...found].map(([label, items]) => ({ label, items }))
})
const scopeRatings = computed(() => inSaved.value || inFeed.value ? allRatings : defaultRatings.value)
/** Filters beyond ratings (sort and criteria), for the phone's filter button badge. */
const extraFilterCount = computed(() => criteria.value.filter(isSet).length + (order.value && !inSaved.value ? 1 : 0) +
  (inFavorites.value && favoriteSort.value !== 'newest' ? 1 : 0))
const hasActiveFilters = computed(() => criteria.value.length > 0 || (Boolean(order.value) && !inSaved.value) ||
  (inFavorites.value && favoriteSort.value !== 'newest') || !sameRatings(ratings.value, scopeRatings.value))

function resetFilters() {
  criteria.value = []
  order.value = ''
  favoriteSort.value = 'newest'
  ratings.value = [...scopeRatings.value]
}

function focusCriterion(criterionId: string) {
  void nextTick(() => {
    const row = criteriaList.value?.querySelector<HTMLElement>(`[data-criterion="${criterionId}"]`)
    reveal(criteriaList.value, row)
    row?.querySelector<HTMLElement>('input, [role="radio"]')?.focus({ preventScroll: true })
  })
}

function addCriterion(def: CriterionDef) {
  criteria.value = [...criteria.value, { id: def.id, value: def.editor === 'min' ? [''] : [] }]
  focusCriterion(def.id)
}

function removeCriterion(criterionId: string) {
  criteria.value = criteria.value.filter((criterion) => criterion.id !== criterionId)
}

function setMin(criterionId: string, value: string) {
  holdChange()
  criteria.value = criteria.value.map((criterion) => criterion.id === criterionId ? { ...criterion, value: [value] } : criterion)
}

function toggleChoice(criterion: Criterion, value: string) {
  const multiple = criterionDef(criterion.id).multiple
  const on = criterion.value.includes(value)
  const next = multiple ? (on ? criterion.value.filter((item) => item !== value) : [...criterion.value, value]) : [value]
  criteria.value = criteria.value.map((item) => item.id === criterion.id ? { ...item, value: next } : item)
}

function segmentKeydown(event: KeyboardEvent) {
  const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 0
  if (!step) return
  event.preventDefault()
  const buttons = [...(event.currentTarget as HTMLElement).querySelectorAll<HTMLButtonElement>('[role="radio"]')]
  const next = buttons[(buttons.indexOf(document.activeElement as HTMLButtonElement) + step + buttons.length) % buttons.length]
  next?.focus()
  next?.click()
}

// --- Layout -------------------------------------------------------------------

onMounted(settle)

// The filters, which the phone shows on their own tab.
const foot = ref<HTMLElement>()

// --- Following the page ------------------------------------------------------

// The panel follows the search the page shows. Elsewhere (a post, Recents)
// it keeps what it had.
watch(() => [route.name, route.query.board, route.query.tags, route.query.rating, route.query.sort, props.preview] as const, () => {
  if (props.preview) {
    const draft: Draft = {
      scope: 'preview',
      terms: props.preview.terms ?? [],
      criteria: props.preview.criteria ?? [],
      order: props.preview.order ?? '',
      favoriteSort: 'newest',
      ratings: props.preview.ratings ?? [...allRatings]
    }
    populate(draft)
    input.value = props.preview.input ?? ''
    appliedKey.value = draftKey(draft)
    return
  }
  const draft = routeDraft()
  // Elsewhere what the panel holds when it opens counts as sent, so a
  // change pulses until the search runs.
  if (!draft) {
    if (!appliedKey.value) appliedKey.value = draftKey(current.value)
    return
  }
  populate(draft)
  appliedKey.value = draftKey(draft)
}, { immediate: true })

watch(() => draftKey(current.value), () => {
  if (held) held = false
  else runLive()
})

// Recents' "Edit search" fills the panel the header or the sheet shows.
watch(() => uiState.searchDraft, (draft) => {
  if (props.preview || !draft || props.column) return
  uiState.searchDraft = null
  populate(boardDraft({ ...draft }))
  void nextTick(() => field.value?.focus())
}, { immediate: true })

defineExpose({ focus: () => { field.value?.focus(); settle() } })
</script>

<template>
  <form
    class="sp tag-search"
    :class="{ 'sp-column': column, 'sp-mobile': mobile, 'sp-box': !column && !mobile && !preview, 'sp-preview': Boolean(preview), 'sp-history': mode === 'history', [`sp-tab-${tab}`]: mobile }"
    role="search"
    @submit.prevent="submit"
  >
      <h2 class="sp-title">
        <PopMenu label="Search in" :sheet="mobile" hang>
          <template #trigger="{ id: menuId, open }">
            <button
              type="button"
              class="button button-quiet sp-scope grad-type"
              aria-haspopup="menu"
              :aria-expanded="open"
              :popovertarget="menuId"
            >
              {{ scope.label }}
              <Icon name="ui-chevron-down" class="chevron" />
            </button>
          </template>
          <template v-for="group in scopeGroups" :key="group.label">
            <p v-if="group.label" class="tag-category-title pop-menu-label" aria-hidden="true">{{ group.label }}</p>
            <button
              v-for="item in group.items"
              :key="item.id"
              type="button"
              class="list-row pop-menu-item"
              role="menuitemradio"
              :aria-checked="item.id === scopeId"
              tabindex="-1"
              @click="chooseScope(item)"
            >
              <Icon v-if="item.kind === 'feed'" name="ui-layout" />
              <Icon v-else-if="item.kind === 'favorites'" name="page-favorites" />
              <Icon v-else-if="item.kind === 'album'" name="page-albums" />
              <Icon v-else-if="item.kind === 'all'" name="page-posts" />
              <Icon v-else name="gallery-board" />
              <span>{{ item.label }}</span>
            </button>
          </template>
          <button type="button" class="list-row pop-menu-item sp-manage" role="menuitem" tabindex="-1" @click="manageBoards">Manage boards…</button>
        </PopMenu>
      </h2>

      <div v-if="!inFeed" class="sp-entry">
        <Teleport defer :to="inputTarget" :disabled="!inputTarget">
          <div
            class="tag-input on-light"
            :class="{ 'is-excluding': typingExclude, 'is-stale': stale, 'pulse-flip': pulseFlip, 'tag-input-dock': inputTarget }"
            data-near=".search-submit"
            :style="preview ? undefined : 'view-transition-name: sp-field'"
          >
            <button
              v-if="mode !== 'history'"
              class="button button-quiet button-icon image-search-toggle"
              type="button"
              aria-label="Search by image"
              :data-tip="imageSearch.active ? 'Choose another image' : 'Search by image (file, paste, or URL)'"
              :aria-pressed="imageSearch.active"
              @click="openReverseSearchPicker(scope.group === 'board' ? scope.id : undefined)"
            ><Icon name="mode-image-search" /></button>
            <input
              ref="field"
              v-model="input"
              class="field-inner"
              type="text"
              role="combobox"
              aria-label="Add tag"
              aria-autocomplete="list"
              aria-expanded="true"
              :aria-controls="`${id}-list`"
              :aria-activedescendant="active >= 0 ? `${id}-option-${active}` : undefined"
              :placeholder="mode === 'history' ? 'Search history...' : imageSearch.active ? 'Search by tags...' : 'Add tag...'"
              autocomplete="off"
              autocapitalize="off"
              :spellcheck="false"
              :enterkeyhint="input.trim() ? 'done' : 'search'"
              @keydown="keydown"
            >
            <button
              v-if="showPin"
              ref="pinButton"
              type="button"
              class="button button-quiet button-icon search-pin"
              :aria-label="pinned ? 'Unpin this search' : pinUpdating ? 'Update pinned search' : 'Pin this search to Home'"
              :data-tip="pinned ? 'Unpin this search' : pinUpdating ? 'Update pinned search' : 'Pin to Home'"
              data-shortcut="grid-pin"
              :aria-keyshortcuts="ariaKeys('grid-pin')"
              :aria-pressed="pinned"
              :disabled="pins.busy.value"
              @mousedown.prevent
              @click="togglePin"
            ><Icon name="mode-pin" /></button>
            <button
              v-else-if="!input && showHistory"
              type="button"
              class="button button-quiet button-icon search-history"
              aria-label="Recent searches"
              data-tip="Recent searches"
              :aria-expanded="historyOpen"
              @mousedown.prevent
              @click="openHistory(!historyOpen)"
            >
              <Icon name="ui-history" />
            </button>
            <button
              type="button"
              class="button button-quiet button-icon search-submit"
              :aria-label="imageSearch.active && !input.trim() ? 'Search image again' : stale || !live ? 'Search' : 'Search again'"
              :data-tip="imageSearch.active && !input.trim() ? 'Search image again' : stale || !live ? 'Search' : 'Search again'"
              data-shortcut="submit"
              @click="imageSearch.active && !input.trim() ? rerunReverseSearch(scope.group === 'board' ? scope.id : undefined) : run()"
            >
              <svg v-for="layer in (stale ? ['lens', 'glint'] : ['lens'])" :key="layer === 'glint' ? `glint-${pulseFlip}` : layer" :class="`search-${layer}`" width="36.7" height="36.7" viewBox="0 0 36.7077 36.7065" fill="none" aria-hidden="true">
                <path d="M28 24L23.514 19.506L28 24ZM26 13.5C26 15.7543 25.1045 17.9163 23.5104 19.5104C21.9163 21.1045 19.7543 22 17.5 22C15.2457 22 13.0837 21.1045 11.4896 19.5104C9.89553 17.9163 9 15.7543 9 13.5C9 11.2457 9.89553 9.08365 11.4896 7.48959C13.0837 5.89553 15.2457 5 17.5 5C19.7543 5 21.9163 5.89553 23.5104 7.48959C25.1045 9.08365 26 11.2457 26 13.5V13.5Z" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
              </svg>
            </button>
          </div>
        </Teleport>
      </div>

      <div v-if="imageSearch.active && mode !== 'history'" class="sp-image-card">
        <div v-if="imageSearch.image" class="sp-image-tile"
          :style="{ '--image-ratio': imageSearch.image.width / imageSearch.image.height }"
        >
          <ImageSearchCanvas
            :src="imageSearch.image.previewUrl"
            :active="imageSearch.busy"
            mode="combo"
          />
          <span class="sp-image-dims">{{ imageSearch.image.width }} × {{ imageSearch.image.height }}</span>
          <button
            type="button"
            class="button button-icon button-s glass sp-image-clear"
            aria-label="Clear image search"
            data-tip="Clear image search"
            @click="closeReverseSearch"
          >
            <Icon name="ui-close" />
          </button>
        </div>
        <div v-if="!imageSearch.image || (imageSearch.canExpandVisual && !imageSearch.busy)" class="sp-image-meta">
          <button
            v-if="!imageSearch.image"
            type="button"
            class="button button-quiet button-xs"
            @click="closeReverseSearch"
          >Clear image search</button>
          <button
            v-if="imageSearch.canExpandVisual && !imageSearch.busy"
            type="button"
            class="button button-tonal button-xs"
            @click="expandVisualSearch"
          >Search visually</button>
        </div>
      </div>

      <Teleport v-if="inFeed && inputTarget" defer :to="inputTarget">
        <div class="tag-input on-light tag-input-dock sp-feed-dock">
          <span class="sp-feed-dock-label">
            Feed · {{ feedPins.filter((pin) => !isFeedPinMuted(pin.id)).length }}/{{ feedPins.length }}
          </span>
          <button
            type="button"
            class="button button-quiet button-s"
            @click="emit('search')"
          >Done</button>
        </div>
      </Teleport>

      <p :id="`${id}-term-keys`" class="visually-hidden">Delete removes the tag. Enter edits it.</p>
      <ul v-if="!inFeed && terms.length && mode !== 'history' && !imageSearch.active" ref="termList" class="sp-terms" aria-label="Search tags">
        <li
          v-for="(term, index) in terms"
          :key="tagName(term)"
          class="sp-term"
          :class="{ 'is-excluded': term.startsWith('-') }"
          :tabindex="index === Math.min(termFocus, terms.length - 1) ? 0 : -1"
          :aria-label="(term.startsWith('-') ? 'not ' : '') + displayTag(term)"
          :aria-describedby="`${id}-term-keys`"
          :aria-keyshortcuts="`Delete Backspace Enter ${ariaKeys('search-exclude')}`"
          :style="flying === tagName(term) ? { viewTransitionName: 'sp-fly' } : undefined"
          @focus="termFocus = index"
          @keydown="termKeydown($event, term)"
        >
          <button
            type="button"
            tabindex="-1"
            class="sp-term-name sp-term-edit"
            :class="`tag-${termCategory(term)}`"
            :aria-label="`Edit ${displayTag(term)}`"
            @click="editTerm(term)"
          >
            <span class="visually-hidden">{{ term.startsWith('-') ? 'not ' : '' }}</span>{{ displayTag(term) }}
          </button>
          <span class="sp-term-tools">
            <button
              type="button"
              tabindex="-1"
              class="button button-quiet button-icon"
              :class="mobile ? 'button-m' : 'button-s'"
              :aria-label="`${term.startsWith('-') ? 'Include' : 'Exclude'} ${displayTag(term)}`"
              :data-tip="term.startsWith('-') ? 'Include' : 'Exclude'"
              data-shortcut="search-exclude"
              @click="toggleTerm(term)"
            ><Icon :name="term.startsWith('-') ? 'ui-plus' : 'ui-minus'" /></button>
            <button
              type="button"
              tabindex="-1"
              class="button button-quiet button-icon"
              :class="mobile ? 'button-m' : 'button-s'"
              :aria-label="`Remove ${displayTag(term)}`"
              data-tip="Remove"
              @click="removeTerm(term)"
            ><Icon name="ui-close" /></button>
          </span>
        </li>
      </ul>

      <div v-if="!inFeed && terms.length && mode !== 'history' && !imageSearch.active" class="sp-divider">
        <button v-if="terms.length > 1" type="button" class="button button-quiet button-xs" @click="clearTerms">Clear all</button>
      </div>

      <div v-if="mobile && !imageSearch.active" class="sp-mobile-bar">
        <Transition name="sp-hint">
          <p v-if="ratingHint" :key="ratingHint.key" class="sp-rating-hint glass-rim" aria-live="polite">
            <b>{{ ratingHint.label }}</b>
            <span>{{ ratingHint.state }}</span>
          </p>
        </Transition>
        <div class="sp-mobile-controls">
          <span :id="`${id}-rating`" class="visually-hidden">Rating</span>
          <RatingStrip
            v-model="ratings"
            kind="include"
            hide-caption
            :labelledby="`${id}-rating`"
            class="sp-mobile-rating"
            @toggled="showRatingHint"
          />
          <span v-if="!inFeed" class="sp-filter-wrap">
            <button
              type="button"
              class="button button-icon sp-filter-toggle"
              :aria-pressed="tab === 'filters'"
              :aria-label="extraFilterCount ? `Filters, ${extraFilterCount} active` : 'Filters'"
              @click="tab = tab === 'filters' ? 'tags' : 'filters'"
            ><Icon name="ui-filter" /></button>
            <span v-if="extraFilterCount" class="sp-filter-badge" aria-hidden="true">{{ extraFilterCount }}</span>
          </span>
        </div>
      </div>

      <section v-if="!preview?.hideRegion" v-show="!mobile || tab === 'tags'" class="sp-region" :aria-label="inFeed ? 'Feed queries' : imageSearch.active && mode === 'results' ? 'Image search engines' : heading" :style="preview ? undefined : 'view-transition-name: sp-list'">
        <div v-if="inFeed" ref="list" class="sp-scroll sp-feed-scroll">
          <ul v-if="feedPins.length" class="sp-terms sp-feed-pins" aria-label="Feed queries">
            <li
              v-for="pin in feedPins"
              :key="pin.id"
              class="sp-term sp-feed-pin"
              :class="{ 'is-excluded': isFeedPinMuted(pin.id) }"
            >
              <button
                type="button"
                class="sp-term-name sp-feed-pin-btn"
                :aria-pressed="!isFeedPinMuted(pin.id)"
                :aria-label="`${isFeedPinMuted(pin.id) ? 'Enable' : 'Temporarily hide'} ${searchLabel(pin)}`"
                :data-tip="searchFiltersLabel(pin) || undefined"
                @click="toggleFeedPinMuted(pin.id)"
              >
                <span class="sp-feed-pin-label">{{ searchLabel(pin) }}</span>
                <span class="sp-feed-pin-meta">
                  <span v-if="parseRatings(pin.rating)" class="sp-feed-pin-ratings" aria-hidden="true">
                    <Icon v-for="r in parseRatings(pin.rating)" :key="r" :name="`rating-${r}`" class="sp-feed-pin-rating" />
                  </span>
                  <span class="sp-feed-pin-board">{{ boardLabel(pin.board) }}</span>
                </span>
              </button>
            </li>
          </ul>
          <div v-if="hasMutedFeedPins" class="sp-divider">
            <button type="button" class="button button-quiet button-xs" @click="clearFeedMutes">Enable all</button>
          </div>
          <p v-if="!feedPins.length" class="sp-empty" role="status">No pinned searches in your Feed yet.</p>
        </div>
        <div v-else-if="imageSearch.active && mode === 'results'" ref="list" class="sp-scroll sp-image-region">
          <p v-if="imageSearch.error" class="sp-image-error">{{ imageSearch.error }}</p>
          <template v-if="imageSearch.engines.length">
            <p class="sp-heading tag-category-title">Engines</p>
            <ul class="sp-image-engines">
              <li v-for="engine in imageSearch.engines" :key="engine.id" class="sp-image-engine" :class="`is-${engine.state}`">
                <span class="sp-image-engine-name">{{ engine.label }}</span>
                <span class="sp-image-engine-note">{{ engine.state === 'pending' ? 'Searching…' : (engine.note || 'Done') }}</span>
              </li>
            </ul>
          </template>
          <template v-if="!imageSearch.busy && unhydratedMatches.length">
            <p class="sp-heading tag-category-title">Board links</p>
            <ul class="sp-rows">
              <li v-for="match in unhydratedMatches" :key="`${match.board}:${match.postId}`">
                <RouterLink class="list-row sp-row" :to="postLink(match.board, match.postId)" @click="emit('search')">
                  <span class="sp-name">{{ boardLabel(match.board) }} #{{ match.postId }}</span>
                  <span class="sp-count">{{ match.similarity }}%</span>
                </RouterLink>
              </li>
            </ul>
          </template>
          <template v-if="visibleExternalMatches.length">
            <p class="sp-heading tag-category-title">Other sources</p>
            <ul class="sp-rows">
              <li v-for="(item, idx) in visibleExternalMatches" :key="`${item.url}-${idx}`">
                <a class="list-row sp-row" :href="item.url" target="_blank" rel="noopener noreferrer">
                  <span class="sp-name">{{ item.sourceName }}<template v-if="item.author"> · {{ item.author }}</template></span>
                  <span class="sp-count">{{ item.similarity }}%</span>
                </a>
              </li>
            </ul>
          </template>
          <p v-if="!imageSearch.busy" class="sp-image-manual">
            Try manually:
            <a :href="manualLinks.saucenao" target="_blank" rel="noopener noreferrer">SauceNAO</a> ·
            <a :href="manualLinks.iqdb" target="_blank" rel="noopener noreferrer">IQDB</a> ·
            <a :href="manualLinks.ascii2d" target="_blank" rel="noopener noreferrer">Ascii2D</a>
          </p>
        </div>
        <div v-else ref="list" class="sp-scroll" :class="{ 'sp-scroll-below': fieldBelow }">
          <p v-if="entries.length" class="sp-heading tag-category-title" aria-hidden="true">{{ heading }}</p>
          <ul :id="`${id}-list`" class="sp-rows" role="listbox" :aria-label="heading">
            <template v-for="entry in entries" :key="entry.key">
              <li v-if="entry.kind === 'label'" class="sp-group tag-category-title" role="presentation" aria-hidden="true">{{ entry.text }}</li>
              <li v-else-if="entry.kind === 'image-url'" role="presentation">
                <button
                  :id="`${id}-option-${entry.index}`"
                  :data-index="entry.index"
                  type="button"
                  class="list-row sp-row sp-meta"
                  role="option"
                  tabindex="-1"
                  :aria-selected="entry.index === active"
                  @mousedown.prevent
                  @click="searchByImageUrl(entry.option.imageUrl)"
                >
                  <span class="sp-name">Search by image URL</span>
                  <span v-if="entry.option.host" class="sp-count">{{ entry.option.host }}</span>
                </button>
              </li>
              <li v-else-if="entry.kind === 'meta'" role="presentation">
                <button
                  :id="`${id}-option-${entry.index}`"
                  :data-index="entry.index"
                  type="button"
                  class="list-row sp-row sp-meta"
                  role="option"
                  tabindex="-1"
                  :aria-selected="entry.index === active"
                  @mousedown.prevent
                  @click="applyMetatag(entry.option)"
                >
                  <span class="sp-name"><Icon name="ui-plus" class="sp-inline-icon" /> {{ entry.option.label }}</span>
                </button>
              </li>
              <li v-else-if="entry.kind === 'past'" role="presentation">
                <button
                  :id="`${id}-option-${entry.index}`"
                  :data-index="entry.index"
                  type="button"
                  class="list-row sp-row sp-past"
                  role="option"
                  tabindex="-1"
                  :aria-selected="entry.index === active"
                  @mousedown.prevent
                  @click="useHistory(entry.item)"
                >
                  <span class="sp-past-terms">
                    <span v-for="term in pastParts(entry.item).tags" :key="term" :class="{ 'is-excluded': term.startsWith('-') }">{{ displayTag(term) }}</span>
                    <span v-if="!pastParts(entry.item).tags.length">All posts</span>
                  </span>
                  <small>{{ pastParts(entry.item).details }}</small>
                </button>
              </li>
              <li v-else class="sp-row-wrap" role="presentation">
                <button
                  :id="`${id}-option-${entry.index}`"
                  :data-index="entry.index"
                  type="button"
                  class="list-row sp-row"
                  :class="`tag-${entry.tag.category}`"
                  role="option"
                  tabindex="-1"
                  :aria-selected="entry.index === active"
                  :style="flying === entry.tag.name ? { viewTransitionName: 'sp-fly' } : undefined"
                  @mousedown.prevent
                  @click="rowClick(entry.tag)"
                  @pointerdown="holdDown($event, entry.tag)"
                  @pointermove="holdMove"
                  @pointerup="holdCancel"
                  @pointercancel="holdCancel"
                  @contextmenu="$event.pointerType !== 'mouse' && $event.preventDefault()"
                >
                  <span class="sp-name">{{ displayTag(entry.tag.name) }}</span>
                  <span v-if="entry.tag.count !== undefined" class="sp-count" :title="countTitle(entry.tag)">{{ countLabel(entry.tag) }}</span>
                </button>
                <span class="button-group sp-tools" aria-hidden="true">
                  <button
                    v-if="wikiBoard"
                    type="button"
                    class="button button-quiet button-icon button-xs"
                    tabindex="-1"
                    :data-tip="entry.tag.category === 'artist' ? 'Artist' : 'Wiki'"
                    @mousedown.prevent
                    @click="openWiki(entry.tag, ($event.currentTarget as HTMLElement).closest<HTMLElement>('.sp-row-wrap'))"
                  ><Icon :name="entry.tag.category === 'artist' ? 'ui-circle-info' : 'ui-circle-help'" /></button>
                  <button type="button" class="button button-quiet button-icon button-xs" tabindex="-1" data-tip="Add" @mousedown.prevent @click="addTag(entry.tag.name, false)"><Icon name="ui-plus" /></button>
                  <button type="button" class="button button-quiet button-icon button-xs" tabindex="-1" data-tip="Exclude" @mousedown.prevent @click="addTag(entry.tag.name, true)"><Icon name="ui-minus" /></button>
                </span>
              </li>
            </template>
          </ul>
          <p v-if="!entries.length && emptyText" class="sp-empty" role="status">{{ emptyText }}</p>
        </div>
      </section>

    <div v-if="imageSearch.active" class="sp-image-footer">
      <div class="sp-line">
        <span :id="`${id}-weak`" class="sp-line-label">
          Weak matches<template v-if="weakMatchCount"> ({{ weakMatchCount }})</template>
        </span>
        <StateSwitch
          v-model="showWeakMatches"
          :options="[{ value: false, label: 'Off' }, { value: true, label: 'On' }]"
          :labelledby="`${id}-weak`"
          size="s"
        />
      </div>
      <RouterLink class="button button-quiet button-s sp-image-settings" :to="settingsLink('content')" @click="emit('search')">
        <Icon name="page-preferences" /> Image search settings
      </RouterLink>
    </div>

    <div v-else v-show="!mobile || tab === 'filters'" ref="foot" class="sp-filters">
      <div v-if="!mobile" class="sp-rating">
        <span :id="`${id}-rating`" class="tag-category-title">Rating</span>
        <RatingStrip v-model="ratings" kind="include" :labelledby="`${id}-rating`" />
      </div>

      <!-- A plain choice of words: the platform's own picker. -->
      <label v-if="sortOptions.length" class="sp-line">
        <span class="sp-line-label">Sort by</span>
        <span class="trigger select select-s sp-sort">
          <select v-model="sort">
            <option v-for="option in sortOptions" :key="option.value" :value="option.value">{{ option.label }}</option>
          </select>
          <Icon name="ui-chevron-down" class="chevron" />
        </span>
      </label>

      <ul v-if="criteria.length" ref="criteriaList" class="sp-criteria" aria-label="Criteria">
        <li
          v-for="criterion in criteria"
          :key="criterion.id"
          class="sp-criterion"
          :class="{ 'is-unset': !isSet(criterion), 'is-min': criterionDef(criterion.id).editor === 'min' }"
          :data-criterion="criterion.id"
        >
          <span class="sp-criterion-label">{{ criterionDef(criterion.id).label }}</span>
          <label v-if="criterionDef(criterion.id).editor === 'min'" class="sp-min">
            <span class="sp-min-op" aria-hidden="true">≥</span>
            <input
              type="number"
              inputmode="numeric"
              min="0"
              placeholder="Any"
              :value="criterion.value[0]"
              :aria-label="`Minimum ${criterionDef(criterion.id).label.toLowerCase()}`"
              @input="setMin(criterion.id, ($event.target as HTMLInputElement).value)"
              @change="runLive"
              @keydown.enter.prevent="run()"
            >
            <span v-if="criterionDef(criterion.id).unit" class="sp-min-unit" aria-hidden="true">{{ criterionDef(criterion.id).unit }}</span>
          </label>
          <!-- Any of several: chips that check on and off. -->
          <span v-else-if="criterionDef(criterion.id).multiple" class="sp-choices" role="group" :aria-label="criterionDef(criterion.id).label">
            <label v-for="choice in choicesOf(criterionDef(criterion.id))" :key="choice.value" class="chip chip-check">
              <input type="checkbox" :checked="criterion.value.includes(choice.value)" @change="toggleChoice(criterion, choice.value)">
              {{ choice.label }}<span v-if="'count' in choice && choice.count !== undefined" class="sp-choice-count">{{ choice.count }}</span>
            </label>
          </span>
          <!-- One of several: the segmented selector with its sliding thumb. -->
          <div
            v-else
            v-thumb
            class="segmented segmented-s sp-segments"
            role="radiogroup"
            :aria-label="criterionDef(criterion.id).label"
            @keydown="segmentKeydown"
          >
            <button
              v-for="choice in choicesOf(criterionDef(criterion.id))"
              :key="choice.value"
              type="button"
              role="radio"
              :aria-checked="criterion.value.includes(choice.value)"
              :tabindex="criterion.value.includes(choice.value) || (!isSet(criterion) && choice === choicesOf(criterionDef(criterion.id))[0]) ? 0 : -1"
              @click="toggleChoice(criterion, choice.value)"
            >{{ choice.label }}</button>
          </div>
          <button
            type="button"
            class="button button-quiet button-icon button-s sp-criterion-remove"
            :aria-label="`Remove ${criterionDef(criterion.id).label.toLowerCase()}`"
            data-tip="Remove"
            @click="removeCriterion(criterion.id)"
          ><Icon name="ui-close" /></button>
        </li>
      </ul>

      <div v-if="addGroups.length || hasActiveFilters" class="sp-add">
        <PopMenu v-if="addGroups.length" label="Add criterion" :sheet="mobile" hang>
          <template #trigger="{ id: menuId, open }">
            <button
              type="button"
              class="button button-quiet button-s button-hang sp-add-button"
              aria-haspopup="menu"
              :aria-expanded="open"
              :popovertarget="menuId"
            ><Icon name="ui-plus" /> Add criterion</button>
          </template>
          <template v-for="group in addGroups" :key="group.label">
            <p class="tag-category-title pop-menu-label" aria-hidden="true">{{ group.label }}</p>
            <button
              v-for="def in group.items"
              :key="def.id"
              type="button"
              class="list-row pop-menu-item"
              role="menuitem"
              tabindex="-1"
              @click="addCriterion(def)"
            >{{ def.label }}</button>
          </template>
        </PopMenu>
        <button
          v-if="hasActiveFilters"
          type="button"
          class="button button-quiet button-s sp-reset-filters"
          @click="resetFilters"
        >Reset filters</button>
      </div>
    </div>

    <!-- A long press on a row: its actions, as a sheet. -->
    <PopMenu v-if="mobile" :label="pressed ? displayTag(pressed.name) : 'Tag'" sheet>
      <template #trigger="{ id: menuId }">
        <button ref="holdTrigger" type="button" class="visually-hidden" tabindex="-1" aria-hidden="true" :popovertarget="menuId" />
      </template>
      <template v-if="pressed">
        <p class="tag-category-title pop-menu-label" :class="`tag-${pressed.category}`" aria-hidden="true">{{ displayTag(pressed.name) }}</p>
        <button type="button" class="list-row pop-menu-item" role="menuitem" tabindex="-1" @click="addTag(pressed.name, false)"><Icon name="ui-plus" /> Add</button>
        <button type="button" class="list-row pop-menu-item" role="menuitem" tabindex="-1" @click="addTag(pressed.name, true)"><Icon name="ui-minus" /> Exclude</button>
        <button v-if="wikiBoard" type="button" class="list-row pop-menu-item" role="menuitem" tabindex="-1" @click="openWiki(pressed, holdTrigger)">
          <Icon :name="pressed.category === 'artist' ? 'ui-circle-info' : 'ui-circle-help'" /> {{ pressed.category === 'artist' ? 'Artist' : 'Wiki' }}
        </button>
      </template>
    </PopMenu>
    <TagWiki ref="wiki" :board="wikiBoard" :board-key="wikiBoard?.key ?? ''" />
  </form>
</template>

<style scoped>
/* The column: the title, the field, the chosen tags, then one region that
   takes the rest of the height, and the criteria at the foot. */
.sp {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  height: 100%;
  min-height: 0;
  color: hsl(var(--neutral-light));
}
.sp > * { flex: none; }

/* The desktop: one sticky box the window's height, in a page column that
   runs the grid's height. The page sets --panel-top (where it sticks),
   --panel-gap (its bottom margin) and --panel-full (its height). It sticks
   only within the column, so the column must end --panel-gap above the
   page's end (the gallery's bottom padding is that gap); a page with more
   padding under it pushes the panel up at the very end. Nothing may sit
   above it in the column: a header there would need the panel to grow as
   it scrolls away, which a single sticky box cannot do without jumping
   (docs/technical/navigation.md, Search panel). */
.sp-column {
  position: sticky;
  top: var(--panel-top, 0px);
  box-sizing: border-box;
  height: var(--panel-full, 100dvh);
  padding: 1.25rem;
  border-radius: var(--radius-m);
  background: hsl(var(--surface));
}
.sp-title { order: 0; }
.sp-entry { order: 1; }
.sp-terms,
.sp-image-card { order: 2; }
.sp-divider { order: 3; }
.sp-region { order: 4; flex: 1 1 0; }
.sp-filters,
.sp-image-footer { order: 6; }

/* Browsing history: the field glides down above the criteria and the past
   searches open above it, newest nearest. */
.sp-history .sp-entry { order: 5; }

/* The header's popout: a box of a fixed height, so the list has room to scroll. */
.sp-box {
  box-sizing: border-box;
  /* The popout's own padding surrounds it. */
  height: min(42rem, calc(100dvh - var(--header-bottom) - 4.5rem));
  text-align: start;
}

.sp-preview {
  box-sizing: border-box;
  height: auto;
  text-align: start;
}

/* The sheet reserves space for the dock outside the form. */
.sp-mobile {
  height: 100%;
  text-align: start;
}

/* The phone sheet, bottom up: the region, the chosen tags, the tabs, the field. */
/* Move the title into the gap above the list, preserving the scope button hit area. */
.sp-mobile .sp-title { order: 0; margin-block-end: calc(-1 * var(--space-3)); }
.sp-mobile .sp-region,
.sp-mobile .sp-filters { order: 1; flex: 1 1 0; }
/* Filters sit at the bottom, next to the tabs; the criteria scroll when they outgrow it. */
.sp-mobile .sp-filters { display: flex; flex-direction: column; justify-content: flex-end; min-height: 0; padding: 0; border: 0; }
.sp-mobile .sp-filters { max-height: none; }
.sp-mobile .sp-divider { order: 2; }
.sp-mobile .sp-terms,
.sp-mobile .sp-image-card { order: 3; }
.sp-mobile .sp-terms {
  max-height: 30%;
  overflow-y: auto;
  overscroll-behavior: contain;
}
.sp-mobile .sp-region,
.sp-mobile .sp-scroll { min-height: 0; }
.sp-mobile .sp-scroll { --top-fade-limit: var(--space-5); }
.sp-mobile .sp-mobile-bar,
.sp-mobile .sp-image-footer { order: 4; }
.sp-mobile .sp-entry { order: 5; }

/* Title: the scope trigger, the panel's salmon heading. */
.sp-title {
  margin: 0;
  font-size: var(--type-title);
  font-weight: 800;
}
.sp-scope {
  gap: var(--space-2);
  min-height: var(--size-m);
  /* the text lines up with the panel's edge, the shape hangs into the margin */
  margin-inline-start: calc(var(--inset-m) * -1);
  padding-inline: var(--inset-m);
  font: inherit;
}
.sp-scope .chevron {
  width: 0.75em;
  height: 0.75em;
  color: hsl(var(--link));
  stroke: hsl(var(--link));
  fill: none;
  stroke-width: 2.6;
}
.sp-scope[aria-expanded='true'] .chevron { rotate: 180deg; }

.sp-manage { margin-block-start: var(--space-2); color: hsl(var(--link)); }

/* The field, as TagSearch drew it: the glow under the lens, the pulse
   while the search would change, and its shape in the phone's pill. */
.tag-input { display: flex; align-items: center; }
.tag-input {
  box-sizing: border-box;
  min-height: 3rem;
  /* 2px at each end: the 44px buttons then share their centres with the
     48px pill's rounded ends */
  padding-inline: 2px;
  border-radius: calc(var(--size-l) / 2 + 2px);
  background: hsl(var(--neutral-light));
  color: hsl(var(--accent));
  box-shadow: 0 0.5rem 1rem rgb(0 0 0 / 40%);
}

.tag-input input {
  flex: 1;
  width: 0;
}
.tag-input > input:first-child {
  padding-inline-start: var(--inset-m);
}

.tag-input:has(> input:focus) {
  outline: 2px solid hsl(var(--primary-light));
  outline-offset: 2px;
}

/* In the mobile pill the field is the pill's inside; the open sheet already
   shows where typing goes. */
.tag-input-dock:has(> input:focus) {
  outline: none;
}

.tag-input input::placeholder {
  color: inherit;
}

/* The search would change: a soft glow swells from under the search icon
   and fades, inside the field. It is a background layer, so it stays under
   the icon and text and inside the pill's shape. */
@property --stale-radius {
  syntax: '<length>';
  inherits: false;
  initial-value: 0px;
}
@property --stale-alpha {
  syntax: '<number>';
  inherits: false;
  initial-value: 0;
}
@property --aim {
  syntax: '<number>';
  inherits: false;
  initial-value: 0;
}
.tag-input {
  /* the centre of the 44px search button */
  --stale-x: calc(100% - 24px);
  /* Search is the app's cornerstone: the button takes no hover fill, which
     would fight the lens's handle; the glow under it swells instead. */
  --aim-glow: radial-gradient(
    circle at var(--stale-x) 50%,
    hsl(var(--primary-light) / var(--aim)) 0,
    hsl(var(--primary-light) / calc(var(--aim) * 0.85)) 1.1rem,
    hsl(var(--primary-light) / calc(var(--aim) * 0.3)) 2.2rem,
    transparent 3.75rem
  );
  background: var(--aim-glow), hsl(var(--neutral-light));
  /* The glow grows with the pointer's approach (--near, set by the
     spotlight) up to most of its hover strength. */
  --aim: var(--near, 0);
  transition: --aim var(--dur-glide) ease-out, outline-color var(--dur-snap);
}
@media (hover: hover) {
  .tag-input:has(> .search-submit:hover) { --aim: 1; }
}
.tag-input:has(> .search-submit:active) { --aim: 1; }
.tag-input .search-submit {
  --light-r: 0px;
}
.tag-input .search-submit:is(:hover, :active) {
  --_layer: transparent;
  --_halo: transparent;
}
/* At full glow the lens turns white on the orange. */
.search-submit {
  color: hsl(var(--primary-dark));
  transition: color var(--dur-snap) var(--ease-out-soft);
}
@media (hover: hover) {
  .tag-input .search-submit:hover { color: #fff; }
}
.tag-input .search-submit:active { color: #fff; }
/* While the search would change, a white glint runs diagonally through the
   lens with the glow's pulse: a white copy of the lens under a moving mask
   (SVG's own gradient animation stands still in WebKit). */
.search-submit { position: relative; }
.search-submit .search-glint {
  position: absolute;
  inset: 0;
  margin: auto;
  color: #fff;
  mask-image: linear-gradient(135deg, transparent 38%, #000 50%, transparent 62%);
  mask-size: 300% 300%;
  mask-repeat: no-repeat;
  animation: sp-glint 2.4s linear infinite;
  pointer-events: none;
}
@keyframes sp-glint {
  from { mask-position: 100% 100%; }
  to { mask-position: 0 0; }
}
.search-submit:is(:hover, :active) .search-glint,
html.reduce-motion .search-glint { display: none; }
.tag-input.is-stale {
  background:
    var(--aim-glow),
    radial-gradient(
      circle at var(--stale-x) 50%,
      hsl(var(--primary-light) / calc(var(--stale-alpha) * 0.6)) 0,
      hsl(var(--primary-light) / calc(var(--stale-alpha) * 0.25)) calc(var(--stale-radius) * 0.55),
      transparent var(--stale-radius)
    ),
    hsl(var(--neutral-light));
  animation: stale-pulse-a 2.4s ease-out infinite;
}
.tag-input.is-stale.pulse-flip {
  animation-name: stale-pulse-b;
}
@keyframes stale-pulse-a {
  0% { --stale-radius: 0.5rem; --stale-alpha: 0; }
  35% { --stale-alpha: 1; }
  100% { --stale-radius: 9rem; --stale-alpha: 0; }
}
@keyframes stale-pulse-b {
  0% { --stale-radius: 0.5rem; --stale-alpha: 0; }
  35% { --stale-alpha: 1; }
  100% { --stale-radius: 9rem; --stale-alpha: 0; }
}
html.reduce-motion .tag-input.is-stale {
  animation: none;
  --stale-radius: 5rem;
  --stale-alpha: 0.6;
}

/* In the mobile pill the visible shape is the 60px pill around this 48px
   field, so the 44px buttons sit 8px from its ends, as from its top and
   bottom. */
.tag-input-dock {
  box-shadow: none;
  min-height: 3rem;
  width: 100%;
  padding-inline: 8px;
  --stale-x: calc(100% - 30px);
}
.image-search-toggle {
  margin-inline-end: 0.25rem;
  color: hsl(var(--compl-background));
}
.image-search-toggle .icon {
  opacity: 0.6;
}
.image-search-toggle:hover,
.image-search-toggle[aria-pressed='true'] {
  color: hsl(var(--primary-dark));
}
.image-search-toggle:hover .icon,
.image-search-toggle[aria-pressed='true'] .icon {
  opacity: 1;
}
.image-search-toggle svg {
  width: 1.2rem;
  height: 1.2rem;
}
.is-excluding input { color: hsl(var(--primary-dark)); }
.tag-input .button:focus-visible { outline-offset: -2px; }

/* Mirrored so the handle points into the field. The lens circle is then
   0.85 units right of and 4.85 units above the 36.7-unit icon's centre (the
   icon keeps room below for its drop shadow), so shift it by 2.3% and 13.2%
   of its size to put the circle on the centre of the pill's rounded end. */
.search-submit svg {
  /* The drawn icon keeps its own size, room for its old shadow included */
  width: 36.7px;
  height: 36.7px;
  scale: -1 1;
  translate: -2.3% 13.2%;
}


.search-pin { color: hsl(var(--compl-background)); }
.search-pin .icon { width: 1.25rem; height: 1.25rem; opacity: 0.55; }
.search-pin[aria-pressed='true'] { color: hsl(var(--primary-dark)); }
.search-pin[aria-pressed='true'] .icon { opacity: 1; }

/* The chosen tags: filled tokens, so they never read as the list's rows.
   An excluded one is hollow, dashed and struck through. */
.sp-terms {
  display: grid;
  gap: var(--space-1);
  margin: 0;
  padding: 0;
  list-style: none;
}
.sp-term {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  --sp-term-gap: calc((var(--size-m) - var(--size-s)) / 2);
  min-height: var(--size-m);
  box-sizing: border-box;
  padding-inline: var(--inset-m) var(--sp-term-gap);
  border-radius: 999px;
  background: var(--fill-tonal);
  font-size: var(--type-control-m);
  font-weight: 700;
}
.sp-term-name { min-width: 0; overflow-wrap: anywhere; }
.sp-term-edit {
  flex: 1 1 auto;
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.sp-term-edit:hover { text-decoration: underline; text-underline-offset: 2px; }
.sp-term:focus-visible { outline: 2px solid hsl(var(--primary-light)); outline-offset: 2px; }
/* Excluded: the wine tint of a toggle that is on, the name struck and faded. */
.sp-term.is-excluded { background: var(--fill-tint); }
/* Include or exclude, and remove: the same size, apart, each its own target. */
.sp-term-tools { display: flex; gap: var(--space-2); }
.sp-inline-icon { width: 1.15em; height: 1.15em; flex: none; }
.sp-mobile .sp-term { --sp-term-gap: calc((var(--size-l) - var(--size-m)) / 2); min-height: var(--size-l); }
.sp-term.is-excluded .sp-term-name {
  color: hsl(var(--text-muted));
  text-decoration: line-through 1.5px hsl(var(--link));
}
.sp-feed-scroll {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}
.sp-feed-pin {
  padding-inline: var(--inset-m);
}
.sp-feed-pin-btn {
  flex: 1 1 auto;
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--space-2);
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.sp-feed-pin-label {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.sp-feed-pin-meta {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
}
.sp-feed-pin-ratings {
  display: inline-flex;
  align-items: center;
  gap: 0.1rem;
  color: hsl(var(--text-muted));
}
.sp-feed-pin-rating {
  width: 0.85em;
  height: 0.85em;
}
.sp-feed-pin-board {
  flex: none;
  color: hsl(var(--text-muted));
  font-size: var(--type-label);
  font-weight: 600;
}
.sp-feed-dock {
  justify-content: space-between;
  padding-inline: var(--inset-m) var(--space-1);
}
.sp-feed-dock-label {
  font-size: var(--type-control-m);
  font-weight: 700;
  color: hsl(var(--neutral-light));
}

.sp-image-card {
  display: grid;
  gap: var(--space-1);
}
.sp-image-tile {
  position: relative;
  width: 100%;
  max-height: 18rem;
  overflow: hidden;
  border-radius: var(--radius-s);
}
.sp-mobile .sp-image-tile {
  --preview-height: 11rem;
  justify-self: center;
  max-width: clamp(9rem, calc(var(--preview-height) * var(--image-ratio)), 24rem);
  max-height: var(--preview-height);
}
.sp-mobile .sp-image-tile > .scan-stage {
  max-width: calc(var(--preview-height) * var(--image-ratio));
  margin-inline: auto;
}
.sp-mobile .sp-image-dims {
  font-size: var(--type-meta);
}
.sp-image-clear {
  position: absolute;
  inset-block-start: 0.4rem;
  inset-inline-end: 0.4rem;
}
.sp-image-clear svg {
  width: 0.95rem;
  height: 0.95rem;
}
.sp-image-dims {
  position: absolute;
  inset-block-end: 0.4rem;
  inset-inline-start: 0.4rem;
  padding: 0.12rem 0.5rem;
  border-radius: 999px;
  background: hsl(var(--compl-background) / 76%);
  backdrop-filter: blur(8px);
  box-shadow: var(--glass-edge);
  color: hsl(var(--neutral-light));
  font-size: var(--type-control-s);
  font-weight: 700;
  line-height: 1.4;
  font-variant-numeric: tabular-nums;
  pointer-events: none;
}
.sp-image-meta {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
}
.sp-image-footer {
  display: grid;
  gap: var(--space-2);
  padding-top: var(--space-2);
  border-top: 1px solid hsl(var(--neutral-light) / 10%);
}
.sp-image-settings {
  justify-content: flex-start;
}
.sp-image-region {
  display: grid;
  align-content: start;
  gap: var(--space-2);
}
.sp-image-error {
  margin: 0;
  padding: var(--space-2);
  border-radius: var(--radius-s);
  background: var(--fill-tint);
  color: hsl(var(--link));
  font-size: var(--type-control-s);
}
.sp-image-engines {
  display: grid;
  gap: var(--space-1);
  margin: 0;
  padding: 0;
  list-style: none;
}
.sp-image-engine {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--space-2);
  padding: 0.25rem var(--space-2);
  border-radius: var(--radius-s);
  background: var(--fill-tonal);
  font-size: var(--type-control-s);
}
.sp-image-engine.is-error {
  background: var(--fill-tint);
  color: hsl(var(--link));
}
.sp-image-engine-note {
  font-size: var(--type-control-xs, 0.78rem);
  color: hsl(var(--text-muted));
  text-align: right;
}
.sp-image-engine.is-error .sp-image-engine-note { color: inherit; }
.sp-image-manual {
  margin: var(--space-1) 0 0;
  font-size: var(--type-control-xs, 0.78rem);
  color: hsl(var(--text-muted));
}

/* A thin line between what is chosen and what can be added, Clear all in it. */
.sp-divider {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-height: var(--size-xs);
  margin-block: var(--space-1);
}
.sp-divider::before,
.sp-divider::after {
  content: '';
  flex: 1;
  height: 1px;
  background: hsl(var(--line));
}
.sp-divider .button { color: hsl(var(--text-muted)); }
/* Without Clear all (one tag) the line runs whole. */
.sp-divider:not(:has(.button)) { gap: 0; }

/* The region: it scrolls by itself, and its ends fade where there is more. */
.sp-region {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}
.sp-scroll {
  --fade-size: 3rem;
  /* No height of its own beyond room for a few rows, so the region never
     grows with the list and the card under it never pushes it shut. */
  flex: 1 1 auto;
  height: 0;
  min-height: 5rem;
  padding-block: var(--space-1);
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  scroll-padding-block: var(--fade-size);
  /* the rows' hover shapes keep their room inside the mask */
  margin-inline: calc(var(--space-2) * -1);
  padding-inline: var(--space-2);
  mask:
    linear-gradient(black, black) no-clip subtract,
    linear-gradient(to bottom, black, transparent) 0 0 / 100% min(var(--fade-start), var(--top-fade-limit, 100%)) no-repeat no-clip,
    linear-gradient(to bottom, transparent, black) 0 100% / 100% var(--fade-end) no-repeat no-clip;
}

/* Only hand a pull to the sheet when it starts at the top of the list. */
.sp-mobile :is(.sp-scroll, .sp-criteria, .sp-terms).at-start {
  overscroll-behavior-y: auto;
}

/* Where the field is below, a short list sits against it, not at the top.
   The auto margin keeps the top of an overflowing list reachable. */
.sp-scroll-below { display: flex; flex-direction: column; }
.sp-scroll-below > :first-child { margin-block-start: auto; }
.sp-heading { margin: 0 0 var(--space-2); padding-inline: var(--inset-m); }
.sp-rows {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  margin: 0;
  padding: 0;
  list-style: none;
}
.sp-group { padding: var(--space-3) var(--inset-m) 0; font-size: 0.65rem; opacity: 0.8; }
.sp-group:first-child { padding-block-start: 0; }
.sp-row-wrap { position: relative; }
.sp-row {
  box-sizing: border-box;
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--space-2);
  width: 100%;
  min-height: var(--size-s);
  padding: 0.35rem var(--inset-m);
  border: 0;
  border-radius: calc(var(--radius-m) - var(--space-2));
  font-size: var(--type-control-m);
  font-weight: 700;
  text-align: start;
}
.sp-name { min-width: 0; overflow-wrap: anywhere; }
.sp-count {
  flex: none;
  color: hsl(var(--text-muted));
  font-size: var(--type-meta);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

/* Add and exclude on hover, where a pointer can aim; a tap adds, and the
   field's exclude toggle turns a tap into excluding. */
/* Inset alike on every side, with the row's corner less the inset. */
.sp-tools {
  --tools-inset: var(--space-1);
  position: absolute;
  inset-block: var(--tools-inset);
  inset-inline-end: var(--tools-inset);
  display: flex;
  align-items: stretch;
  border-radius: calc(var(--radius-m) - var(--space-2) - var(--tools-inset));
  opacity: 0;
  pointer-events: none;
  transition: opacity var(--dur-snap) var(--ease-out-soft);
}
@media (hover: hover) and (pointer: fine) {
  .sp-row-wrap:hover .sp-tools { opacity: 1; pointer-events: auto; }
  .sp-row-wrap:hover .sp-count { opacity: 0; }
}
.sp-tools .button {
  min-height: 0;
  height: auto;
  aspect-ratio: 1;
  padding: 0;
  border-radius: inherit;
  color: hsl(var(--neutral-light));
}
.sp-tools .button::before { border-radius: inherit; }
/* A long press offers the row's actions: no text selection or callout,
   which would take the touch and close the menu. */
.sp-row { -webkit-touch-callout: none; -webkit-user-select: none; user-select: none; }

.sp-past { flex-direction: column; align-items: stretch; gap: 0; color: inherit; }
.sp-past-terms { display: flex; flex-wrap: wrap; gap: 0 var(--space-2); }
.sp-past-terms .is-excluded { text-decoration: line-through 1.5px hsl(var(--link)); color: hsl(var(--text-muted)); }
.sp-past small { color: hsl(var(--text-muted)); font-size: var(--type-meta); font-weight: 600; }
.sp-empty { margin: 0; padding-inline: var(--inset-m); color: hsl(var(--text-muted)); font-size: var(--type-meta); }

/* Under the fade: how far the tag reading got. */
.sp-reading {
  display: grid;
  gap: var(--space-2);
  padding: var(--space-3);
  border-radius: calc(var(--radius-m) - var(--space-2));
  background: var(--fill-track);
  font-size: var(--type-meta);
  color: hsl(var(--text-muted));
}
.sp-reading p { display: flex; align-items: center; gap: var(--space-2); margin: 0; }
.sp-reading .loader { --loader-size: 1.5rem; flex: none; color: hsl(var(--primary-light)); }
.sp-reading progress {
  width: 100%;
  height: 0.35rem;
  border: 0;
  border-radius: 999px;
  background: var(--fill-track);
  box-shadow: var(--sunk);
  overflow: hidden;
  appearance: none;
}
.sp-reading progress::-webkit-progress-bar { background: transparent; }
.sp-reading progress::-webkit-progress-value { background: linear-gradient(to bottom, var(--g-top), var(--g-bot)); border-radius: 999px; }
.sp-reading progress::-moz-progress-bar { background: linear-gradient(to bottom, var(--g-top), var(--g-bot)); border-radius: 999px; }

.sp-filters {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  /* At most half the panel, so the tags keep the other half; inside it
     only the criteria shrink, and scroll. */
  box-sizing: border-box;
  max-height: 50%;
  min-height: 0;
  padding-block-start: var(--space-3);
  border-block-start: 1px solid hsl(var(--line));
}
.sp-rating { display: grid; gap: var(--space-2); }

/* Sort by: one line, its menu from the trigger. */
.sp-line { display: flex; align-items: center; justify-content: space-between; gap: var(--space-2); }
.sp-line-label { color: hsl(var(--text-muted)); font-size: var(--type-meta); font-weight: 600; }
.sp-sort { min-width: 0; }

/* The criteria in use: a list capped in height that scrolls, fading at its
   ends like the tag list, so many criteria never push the tags shut. */
.sp-criteria {
  --fade-size: 2rem;
  display: grid;
  gap: var(--space-2);
  flex: 0 1 auto;
  min-height: 0;
  margin: 0 calc(var(--space-2) * -1);
  padding: var(--space-1) var(--space-2);
  list-style: none;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  mask:
    linear-gradient(black, black) no-clip subtract,
    linear-gradient(to bottom, black, transparent) 0 0 / 100% var(--fade-start) no-repeat no-clip,
    linear-gradient(to bottom, transparent, black) 0 100% / 100% var(--fade-end) no-repeat no-clip;
}
.sp-criterion {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto auto;
  align-items: center;
  column-gap: var(--space-2);
  row-gap: var(--space-2);
  padding: var(--space-2) var(--space-2) var(--space-2) var(--space-3);
  border-radius: var(--radius-s);
  background: var(--fill-track);
  font-size: var(--type-control-m);
  font-weight: 700;
}
.sp-criterion-label {
  grid-column: 1;
  grid-row: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.sp-criterion-remove { grid-column: 3; grid-row: 1; }
.sp-criterion-remove img { width: 1.1em; height: 1.1em; }
.sp-criterion.is-unset .sp-criterion-label { color: hsl(var(--text-muted)); }
.sp-min {
  grid-column: 2;
  grid-row: 1;
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  width: 7.5rem;
  min-height: var(--size-s);
  box-sizing: border-box;
  padding-inline: 0.65rem;
  border-radius: 999px;
  background: hsl(var(--surface));
  color: hsl(var(--text-muted));
  font-weight: 600;
  cursor: text;
}
.sp-min:focus-within {
  outline: 2px solid hsl(var(--primary-light));
  outline-offset: 2px;
}
.sp-min-op,
.sp-min-unit {
  flex: none;
  font-size: var(--type-meta);
}
.sp-min input {
  flex: 1;
  min-width: 0;
  width: 100%;
  min-height: var(--size-s);
  box-sizing: border-box;
  padding: 0;
  border: 0;
  background: transparent;
  color: hsl(var(--neutral-light));
  font: inherit;
  font-size: var(--type-field);
  font-variant-numeric: tabular-nums;
  text-align: end;
  -moz-appearance: textfield;
}
.sp-min input::-webkit-inner-spin-button,
.sp-min input::-webkit-outer-spin-button { -webkit-appearance: none; margin: 0; }
.sp-min input:focus { outline: none; }
.sp-choices { grid-column: 1 / -1; grid-row: 2; display: flex; flex-wrap: wrap; gap: var(--space-2); }
/* As the list's counts: muted, after the board's name. */
.sp-choice-count { margin-inline-start: var(--space-1); color: hsl(var(--text-muted)); font-variant-numeric: tabular-nums; }
.sp-segments { grid-column: 1 / -1; grid-row: 2; }
.sp-filters > :not(.sp-criteria) { flex: none; }

.sp-segments > :not(.seg-thumb) { flex: 1; }

.sp-add {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}
.sp-add-button { gap: var(--space-2); color: hsl(var(--link)); }
.sp-reset-filters { margin-inline-start: auto; color: hsl(var(--text-muted)); }
.sp-reset-filters:is(:hover, :focus-visible) { color: hsl(var(--neutral-light)); }
.sp-meta .sp-name { display: flex; align-items: center; gap: var(--space-2); color: hsl(var(--link)); }

.sp-mobile-bar {
  position: relative;
}

.sp-mobile-controls {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.sp-mobile-rating {
  flex: 1 1 0;
  min-width: 0;
}

.sp-filter-wrap {
  position: relative;
  flex: none;
  display: inline-flex;
}

.sp-filter-toggle img {
  width: 1.25em;
  height: 1.25em;
}

.sp-filter-badge {
  position: absolute;
  top: -0.2rem;
  right: -0.2rem;
  min-width: 1.2rem;
  height: 1.2rem;
  padding: 0 0.3rem;
  border-radius: 999px;
  background: hsl(var(--primary-light));
  color: hsl(var(--accent));
  font-size: var(--type-label);
  font-weight: 700;
  line-height: 1.2rem;
  text-align: center;
  font-variant-numeric: tabular-nums;
  pointer-events: none;
}

.sp-rating-hint {
  position: absolute;
  z-index: 4;
  bottom: calc(100% + var(--space-2));
  left: 0;
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  max-width: 100%;
  margin: 0;
  padding: 0.3rem 0.75rem;
  border-radius: 999px;
  background: var(--fill-glass);
  -webkit-backdrop-filter: var(--popout-filter);
  backdrop-filter: var(--popout-filter);
  box-shadow: var(--popout-shadow);
  color: hsl(var(--neutral-light) / 78%);
  font-size: var(--type-meta);
  white-space: nowrap;
  pointer-events: none;
  -webkit-user-select: none;
  user-select: none;
}

.sp-rating-hint b {
  color: hsl(var(--neutral-light));
}

.sp-hint-enter-active,
.sp-hint-leave-active {
  transition: opacity var(--dur-snap) var(--ease-out-soft), translate var(--dur-snap) var(--ease-out-soft);
}

.sp-hint-enter-from,
.sp-hint-leave-to {
  opacity: 0;
  translate: 0 0.35rem;
}

html.reduce-motion .sp-hint-enter-from,
html.reduce-motion .sp-hint-leave-to { translate: none; }
</style>

<style>
@property --fade-start { syntax: '<length>'; inherits: false; initial-value: 0px; }
@property --fade-end { syntax: '<length>'; inherits: false; initial-value: 0px; }

/* The panel's view transitions: the field glides and a chosen tag flies
   into the terms, on the glide token. Scoped to the panel's runs. */
html.sp-vt::view-transition-group(*) {
  animation-duration: var(--dur-glide);
  animation-timing-function: var(--ease-out-soft);
}
html.sp-vt::view-transition-old(root),
html.sp-vt::view-transition-new(root) { animation: none; }
</style>
