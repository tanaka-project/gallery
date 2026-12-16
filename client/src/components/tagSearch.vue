<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from 'vue'
import { onClickOutside } from '@vueuse/core'
import { boardLabel, loadActivity, searchFiltersLabel, searchKey, searchLabel, searchLink, type SavedSearch } from '@/modules/activity'
import { useAuthStore } from '@/stores/auth'
import { isNavigationFailure, NavigationFailureType, useRoute, useRouter } from 'vue-router'
import { boards, defaultBoard, everywhereId, resolveBoard } from '@/modules/boards'
import { revealBlurred } from '@/modules/preferences'
import { isTagCategoryKnown, rememberTagCategory, tagCategories, tagCategoryKey } from '@/modules/tagCategories'
import type { TagSuggestion } from '@/modules/safebooru'
import {
  canonicalTag, displayTag, parseTagQuery, ratingOptions, searchFilterParams, searchFilters,
  searchSortOptions, tagName, type SearchRating, type SearchSort
} from '@/modules/searchQuery'
import { useUiStore } from '@/stores/ui'
import moreIcon from '@/assets/search/more.svg'
import removeIcon from '@/assets/search/remove.svg'
import { focusResults } from '@/modules/galleryNavigation'
import {
  favoriteSearchFrom, favoriteSearchQuery, favoritesScope, favoriteSortOptions, suggestFavoriteTags,
  type FavoriteSort, type FavoriteSuggestion
} from '@/modules/favoriteSearch'
import { defaultRatings } from '@/modules/searchQuery'
import { controls } from '@/modules/controls'
import { apple, ariaKeys, keyLabel, shortcut, titled, useShortcuts } from '@/modules/shortcuts'
import clearIcon from '@/assets/search/clear.svg'
import tagIcon from '@/assets/search/tag.svg'
import criteriaIcon from '@/assets/search/criteria.svg'
import sortingIcon from '@/assets/search/sorting.svg'

const props = defineProps<{ panel?: boolean; inputTarget?: string }>()
const emit = defineEmits<{ (event: 'search'): void }>()
const route = useRoute()
const router = useRouter()
const uiState = useUiStore()
const auth = useAuthStore()
const fieldId = useId()
const shineId = `${useId()}-shine`
const formId = fieldId + '-form'
const listId = fieldId + '-suggestions'
const field = ref<HTMLInputElement>()
const input = ref('')
const terms = ref<string[]>([])
// While on, every tag added from the field goes in as excluded (-tag).
const excludeNext = ref(false)
const editing = ref<{ index: number; original: string }>()
const sort = ref<SearchSort | FavoriteSort>('newest')
const width = ref<number | string>('')
const height = ref<number | string>('')
const allRatings = ratingOptions.map((option) => option.value)
const ratings = ref<SearchRating[]>([...allRatings])
const selectedSection = ref<'tags' | 'criteria' | 'sorting'>('tags')
const openMenu = ref<string>()
const suggest = ref(false)
const suggestions = ref<(TagSuggestion | FavoriteSuggestion)[]>([])
const suggestionStatus = ref<'idle' | 'loading' | 'unavailable'>('idle')
const activeIndex = ref(-1)
const error = ref('')
const inputControls = ref<HTMLElement>()
const historyList = ref<HTMLElement>()
const historyOpen = ref(false)
const historyLoading = ref(false)
const historyError = ref(false)
const history = ref<SavedSearch[]>([])
const recalledIndex = ref(-1)
const recalled = computed(() => history.value[recalledIndex.value])
let historyRequest: Promise<void> | undefined
let historyGeneration = 0

function refreshHistory() {
  if (!auth.user) return
  if (historyRequest) return historyRequest
  const generation = historyGeneration
  historyLoading.value = true
  historyError.value = false
  historyRequest = loadActivity().then(({ searches }) => {
    if (generation === historyGeneration) history.value = searches
  }).catch(() => {
    if (generation === historyGeneration) historyError.value = true
  }).finally(() => {
    if (generation !== historyGeneration) return
    historyLoading.value = false
    historyRequest = undefined
  })
  return historyRequest
}

function closeHistory() {
  if (!historyOpen.value) return
  historyOpen.value = false
  activeIndex.value = -1
}

function toggleHistory() {
  field.value?.focus()
  if (historyOpen.value) {
    closeHistory()
    return
  }
  suggest.value = false
  historyOpen.value = true
  activeIndex.value = -1
  void refreshHistory()
}

function recallSearch(index: number) {
  closeHistory()
  recalledIndex.value = index
  input.value = recalled.value?.tags ?? ''
  suggest.value = false
  error.value = ''
}

onClickOutside(inputControls, closeHistory, { ignore: [historyList] })

watch([() => auth.user?.id, () => uiState.historyVersion], () => {
  historyGeneration++
  historyRequest = undefined
  historyLoading.value = false
  historyError.value = false
  if (recalled.value) clearInput()
  closeHistory()
  history.value = []
})

// The board is part of the search: it applies with the tags on submit.
// Favorites is a scope beside the boards: the same tags, searched in the
// user's favorites across every board.
const selectedBoard = ref('')
const inFavorites = computed(() => selectedBoard.value === favoritesScope)
const board = computed(() => inFavorites.value ? undefined : resolveBoard(selectedBoard.value))
// Rating works on every board; size and sort need Danbooru2 metatags.
// Favorites sort by when they were added or by post date.
const hasFilters = computed(() => board.value?.family === 'danbooru2')
const hasSorting = computed(() => hasFilters.value || inFavorites.value)
const sortOptions = computed(() => inFavorites.value ? favoriteSortOptions : searchSortOptions)
// The desktop column has room for every option at once; the mobile sheet uses tabs.
const stacked = computed(() => Boolean(props.panel && !props.inputTarget))
const boardChoices = computed(() => {
  const choices = boards.value.map((item) => ({ key: item.key, label: item.label }))
  // A board opened from a link stays selectable even when it is not listed.
  const current = board.value
  if (current && !current.aggregate && !choices.some((choice) => choice.key === current.key)) {
    choices.push({ key: current.key, label: current.label })
  }
  const listed = choices.length > 1 ? [{ key: everywhereId, label: 'All boards' }, ...choices] : choices
  return auth.user ? [...listed, { key: favoritesScope, label: 'Favorites' }] : listed
})
watch(hasSorting, (available) => { if (!available && selectedSection.value === 'sorting') selectedSection.value = 'tags' })
// Boards and favorites order differently, and a board search shows General
// and Sensitive unless asked, while favorites show every rating. Moving
// between them keeps the tags, a rating choice of the user's own, and the
// order where both have it.
watch(inFavorites, (favorites) => {
  if (!sortOptions.value.some((option) => option.value === sort.value)) sort.value = 'newest'
  const from = favorites ? defaultRatings : allRatings
  const to = favorites ? allRatings : defaultRatings
  if (ratings.value.length === from.length && from.every((rating) => ratings.value.includes(rating))) ratings.value = [...to]
})

const suggestionQuery = computed(() => {
  const query = tagName(canonicalTag(input.value))
  return query.length >= 2 && !/^[a-z][a-z0-9_]*:/i.test(query) ? query : ''
})
const groups = computed(() => tagCategories.map((category) => ({
  ...category,
  suggestions: suggestions.value.filter((suggestion) => suggestion.category === category.id)
})).filter((group) => group.suggestions.length > 0))
const options = computed(() => groups.value.flatMap((group) => group.suggestions))
const historyOptions = computed(() => historyLoading.value ? [] : history.value.filter((item) => item.tags))
const optionCount = computed(() => historyOpen.value ? historyOptions.value.length : suggest.value ? options.value.length : 0)
const expanded = computed(() => optionCount.value > 0)
const activeOption = computed(() => !historyOpen.value && expanded.value ? options.value[activeIndex.value] : undefined)
const combobox = computed(() => Boolean(board.value?.suggestTags || auth.user))
const showHistory = computed(() => Boolean(auth.user) && !inFavorites.value)

// Everything that only applies on submit. While it differs from the search
// the route last applied, the field pulses to ask for another search. Blur
// and on apply at once, so only a rating turned off or back on counts.
const pendingKey = computed(() => JSON.stringify([
  selectedBoard.value, terms.value, sort.value, String(width.value), String(height.value), ratings.value
]))
const appliedKey = ref('')
const stale = computed(() => pendingKey.value !== appliedKey.value)
// Each change restarts the pulse by swapping between two identical animations.
const pulseFlip = ref(false)
watch(pendingKey, () => { pulseFlip.value = !pulseFlip.value })

function populate(query: Record<string, unknown>, favorites = false) {
  editing.value = undefined
  selectedSection.value = 'tags'
  if (favorites) {
    const search = favoriteSearchFrom(query)
    selectedBoard.value = favoritesScope
    terms.value = search.tags
    sort.value = search.sort
    ratings.value = search.ratings ? [...search.ratings] : [...allRatings]
    width.value = ''
    height.value = ''
  } else {
    selectedBoard.value = typeof query.board === 'string' ? query.board : defaultBoard.value?.key ?? ''
    terms.value = parseTagQuery(query.tags)
    const filters = searchFilters(query)
    sort.value = filters.sort
    ratings.value = filters.ratings ? [...filters.ratings] : [...allRatings]
    width.value = filters.width ?? ''
    height.value = filters.height ?? ''
  }
  clearInput()
  excludeNext.value = false
  openMenu.value = undefined
  error.value = ''
  history.value = []
}

watch(
  () => [route.name, route.query.board, route.query.tags, route.query.sort, route.query.width, route.query.height, route.query.rating],
  () => {
    populate(route.query, route.name === 'favorites')
    appliedKey.value = pendingKey.value
  },
  { immediate: true }
)

watch(() => uiState.searchDraft, draft => {
  if (!draft || route.name !== 'recents' || !props.panel) return
  populate({ ...draft })
  uiState.searchDraft = null
  nextTick(() => field.value?.focus())
}, { immediate: true })

watch([board, suggestionQuery, suggest, inFavorites], ([currentBoard, query, enabled, favorites], _, onCleanup) => {
  const controller = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  onCleanup(() => {
    clearTimeout(timer)
    controller.abort()
  })
  suggestions.value = []
  activeIndex.value = -1
  suggestionStatus.value = 'idle'
  // In favorites, suggestions are the tags of the favorites the search
  // already finds, so a suggestion never leads to an empty page.
  const suggestTags = favorites
    ? (typed: string) => suggestFavoriteTags(typed, {
        tags: terms.value, ratings: ratings.value.length < allRatings.length ? ratings.value : undefined,
        boards: route.name === 'favorites' ? favoriteSearchFrom(route.query).boards : []
      })
    : currentBoard?.suggestTags
  if (!query || !enabled || !suggestTags) return

  timer = setTimeout(async () => {
    suggestionStatus.value = 'loading'
    try {
      const results = await suggestTags(query, controller.signal)
      if (!controller.signal.aborted) {
        suggestions.value = results
        suggestionStatus.value = 'idle'
        for (const result of results) rememberTagCategory(result.value, result.category)
      }
    } catch {
      if (!controller.signal.aborted) suggestionStatus.value = 'unavailable'
    }
  }, 220)
})

// Chosen tags are coloured by category like everywhere else. Tags that came
// from the address rather than a suggestion are looked up once through the
// same autocomplete.
watch([board, terms], ([currentBoard, current], _, onCleanup) => {
  const suggestTags = currentBoard?.suggestTags
  if (!suggestTags) return
  const controller = new AbortController()
  onCleanup(() => controller.abort())
  const unknown = current.map(tagName).filter((name) => !name.includes(':') && !isTagCategoryKnown(name))
  void (async () => {
    for (const name of unknown) {
      try {
        const results = await suggestTags(name.replaceAll('_', ' '), controller.signal)
        if (controller.signal.aborted) return
        for (const result of results) rememberTagCategory(result.value, result.category)
        if (!isTagCategoryKnown(name)) rememberTagCategory(name, -1)
      } catch {
        return
      }
    }
  })()
}, { immediate: true })

function updateInput(event: Event) {
  const element = event.target as HTMLInputElement
  if (recalled.value) {
    input.value = element.value
    return
  }
  closeHistory()
  const next = element.value.replaceAll('_', ' ')
  if (next !== element.value) {
    const caret = element.selectionStart
    element.value = next
    if (caret !== null) element.setSelectionRange(caret, caret)
  }
  input.value = next
  suggest.value = true
  openMenu.value = undefined
  error.value = ''
}

function clearInput() {
  closeHistory()
  recalledIndex.value = -1
  input.value = ''
  suggest.value = false
  activeIndex.value = -1
}

function addTag(value = input.value) {
  const term = canonicalTag(value, excludeNext.value || input.value.trim().startsWith('-'))
  if (!term) {
    error.value = 'Enter a tag name.'
    return false
  }
  const position = terms.value.findIndex((previous) => tagName(previous) === tagName(term))
  const next = [...terms.value]
  if (position !== -1) next[position] = term
  else if (editing.value) next.splice(Math.min(editing.value.index, next.length), 0, term)
  else next.push(term)
  editing.value = undefined
  terms.value = next
  clearInput()
  error.value = ''
  return true
}

function addHistoryTags(item: SavedSearch) {
  closeHistory()
  for (const tag of parseTagQuery(item.tags)) addTag(tag)
  field.value?.focus()
}

function chooseSuggestion(suggestion: TagSuggestion) {
  if (addTag(suggestion.value)) field.value?.focus()
}

function changePolarity(term: string) {
  terms.value = terms.value.map((value) => value === term
    ? (term.startsWith('-') ? tagName(term) : '-' + term)
    : value)
  openMenu.value = undefined
}

function clearTags() {
  terms.value = []
  openMenu.value = undefined
}

function removeTag(term: string) {
  terms.value = terms.value.filter((value) => value !== term)
  openMenu.value = undefined
  error.value = ''
}

// The added tags take one Tab stop; arrows move between them. The arrow
// pointing at the list enters it from an empty field: down on desktop, where
// the list sits under the field, up in the phone's dock, where it sits above.
const tagFocus = ref(0)
const termList = ref<HTMLElement>()
const listAbove = computed(() => Boolean(props.inputTarget))

function focusTerm(index: number) {
  if (!terms.value.length) {
    field.value?.focus()
    return
  }
  tagFocus.value = Math.max(0, Math.min(terms.value.length - 1, index))
  void nextTick(() => termList.value?.querySelectorAll<HTMLElement>('.search-term')[tagFocus.value]?.focus())
}

useShortcuts({
  'search-exclude': {
    when: () => document.activeElement?.parentElement === termList.value && document.activeElement?.classList.contains('search-term') === true,
    run: () => {
      const index = tagFocus.value
      changePolarity(terms.value[index])
      focusTerm(index)
    }
  }
})

function termKeydown(event: KeyboardEvent, term: string, index: number) {
  if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.target !== event.currentTarget) return
  const last = terms.value.length - 1
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault()
    const step = event.key === 'ArrowDown' ? 1 : -1
    const next = index + step
    // The arrow back toward the field from the tag next to it returns there.
    if ((!listAbove.value && next < 0) || (listAbove.value && next > last)) field.value?.focus()
    else focusTerm(next)
  } else if (event.key === 'Delete' || event.key === 'Backspace') {
    event.preventDefault()
    removeTag(term)
    focusTerm(Math.min(index, terms.value.length - 1))
  } else if (event.key === 'Enter') {
    event.preventDefault()
    clearInput()
    editing.value = { index, original: term }
    terms.value = terms.value.filter((value) => value !== term)
    input.value = (term.startsWith('-') ? '-' : '') + displayTag(term)
    suggest.value = false
    void nextTick(() => field.value?.focus())
  } else if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    field.value?.focus()
  }
}

async function browseHistory() {
  const request = historyRequest ?? (!history.value.length ? refreshHistory() : undefined)
  if (request) {
    const generation = historyGeneration
    const location = route.fullPath
    await request
    if (generation !== historyGeneration || location !== route.fullPath || document.activeElement !== field.value) return
    if (historyOpen.value || editing.value || (!recalled.value && input.value)) return
  }
  if (history.value.length) recallSearch(Math.min(recalledIndex.value + 1, history.value.length - 1))
}

function keydown(event: KeyboardEvent) {
  if (event.isComposing) return
  if (event.key === 'Enter' && (apple ? event.metaKey : event.ctrlKey)) {
    event.preventDefault()
    focusResults.value = true
    void search()
    return
  }
  if (historyOpen.value && (event.key === 'Escape' || event.key === 'Tab')) {
    closeHistory()
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
    }
    return
  }
  if (!historyOpen.value && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
    if (!listAbove.value && event.key === 'ArrowUp' && showHistory.value && (recalled.value || (!input.value && !editing.value))) {
      event.preventDefault()
      void browseHistory()
      return
    }
    if (recalled.value && (event.key === 'Escape' || (!listAbove.value && event.key === 'ArrowDown'))) {
      event.preventDefault()
      event.stopPropagation()
      recallSearch(event.key === 'Escape' ? -1 : recalledIndex.value - 1)
      return
    }
  }
  const toward = listAbove.value ? 'ArrowUp' : 'ArrowDown'
  if (event.key === toward && !input.value && !historyOpen.value && !expanded.value && terms.value.length) {
    event.preventDefault()
    focusTerm(listAbove.value ? terms.value.length - 1 : 0)
    return
  }
  if (event.key === 'Escape' && editing.value && !expanded.value) {
    // Leaving an edit puts the tag back as it was.
    event.preventDefault()
    event.stopPropagation()
    const { index, original } = editing.value
    editing.value = undefined
    const next = [...terms.value]
    next.splice(Math.min(index, next.length), 0, original)
    terms.value = next
    clearInput()
    focusTerm(index)
    return
  }
  if (event.key === 'Enter') {
    event.preventDefault()
    if (historyOpen.value) {
      const item = historyOptions.value[activeIndex.value]
      if (item) addHistoryTags(item)
    } else if (recalled.value || !input.value.trim()) void search()
    else if (activeOption.value) chooseSuggestion(activeOption.value)
    else addTag()
  } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    if (!expanded.value) return
    event.preventDefault()
    const step = event.key === 'ArrowDown' ? 1 : -1
    const count = optionCount.value
    const start = activeIndex.value < 0 && step < 0 ? 0 : activeIndex.value
    activeIndex.value = (start + step + count) % count
  } else if (event.key === 'Escape' && suggest.value) {
    event.preventDefault()
    suggest.value = false
  }
}

// Arrow keys move through the list; keep the active row in view.
watch(activeIndex, async (index) => {
  await nextTick()
  if (index >= 0) document.getElementById(listId + '-' + index)?.scrollIntoView({ block: 'nearest' })
})

function optionId(suggestion: TagSuggestion) {
  return listId + '-' + options.value.indexOf(suggestion)
}

function isOwnFavorites(term: string) {
  return /^(ord)?fav:me$/i.test(term)
}

async function search() {
  let destination
  if (recalled.value) {
    destination = searchLink({ ...recalled.value, tags: parseTagQuery(input.value).join(' ') })
    clearInput()
  } else {
    if (input.value.trim() && !addTag()) return
    // fav:me (or ordfav:me) in a board search means this account's
    // favorites, which live here across every board.
    const ownFavorites = Boolean(auth.user) && terms.value.some(isOwnFavorites)
    if (inFavorites.value || ownFavorites) {
      terms.value = terms.value.filter((term) => !isOwnFavorites(term))
      // A board filter chosen on the Favorites page stays with a new search there.
      const boards = route.name === 'favorites' ? favoriteSearchFrom(route.query).boards : []
      const favoriteSort = favoriteSortOptions.find((option) => option.value === sort.value)?.value ?? 'newest'
      // From a board, its default ratings give way to the favorites' default: all.
      const boardDefault = !inFavorites.value && ratings.value.length === defaultRatings.length &&
        defaultRatings.every((rating) => ratings.value.includes(rating))
      destination = {
        name: 'favorites',
        query: favoriteSearchQuery({
          tags: terms.value, boards, sort: favoriteSort,
          ratings: boardDefault || ratings.value.length >= allRatings.length ? undefined : ratings.value
        })
      }
    } else {
      const selected = board.value
      if (!selected) return
      const filters = searchFilters({ sort: sort.value, width: width.value, height: height.value, rating: ratings.value })
      destination = {
        name: 'posts',
        query: {
          board: selected.key,
          tags: terms.value.join(' ') || undefined,
          ...searchFilterParams(hasFilters.value ? filters : { sort: 'newest', ratings: filters.ratings })
        }
      }
    }
  }
  error.value = ''
  closeHistory()
  suggest.value = false
  const failure = await router.push(destination)
  const sameSearch = isNavigationFailure(failure, NavigationFailureType.duplicated)
  if (sameSearch) uiState.retryPosts()
  if (!failure || sameSearch) emit('search')
}
</script>

<template>
  <form :id="formId" class="tag-search" :class="{ 'tag-search-panel': stacked, 'tag-search-sheet': props.panel && !stacked }" role="search" @submit.prevent="search">
    <h2 v-if="props.panel" class="search-title grad-type">Search</h2>

    <BoardSelect v-model="selectedBoard" :choices="boardChoices" @manage="emit('search')" />

    <p :id="`${fieldId}-term-keys`" class="visually-hidden">Delete removes the tag. {{ titled('Exclude or include', 'search-exclude') }}. Enter edits it.</p>
    <ul v-if="terms.length" ref="termList" class="search-terms" aria-label="Search tags">
      <li
        v-for="(term, index) in terms"
        :key="term"
        class="search-term"
        :tabindex="index === Math.min(tagFocus, terms.length - 1) ? 0 : -1"
        :aria-label="(term.startsWith('-') ? 'not ' : '') + displayTag(term)"
        :aria-describedby="`${fieldId}-term-keys`"
        :aria-keyshortcuts="`Delete Backspace ${ariaKeys('search-exclude')} Enter`"
        @focus="tagFocus = index"
        @keydown="termKeydown($event, term, index)"
      >
        <span class="term-value" :class="tagCategoryKey(tagName(term)) && `tag-${tagCategoryKey(tagName(term))}`">
          <span v-if="term.startsWith('-')" class="excluded">not </span>{{ displayTag(term) }}
        </span>
        <div class="term-actions">
          <button
            type="button"
            class="button button-quiet button-m button-icon"
            tabindex="-1"
            :aria-label="`Options for ${displayTag(term)}`"
            :aria-expanded="openMenu === term"
            @click="openMenu = openMenu === term ? undefined : term"
          >
            <img :src="moreIcon" alt="">
          </button>
          <button
            type="button"
            class="button button-quiet button-m button-icon"
            tabindex="-1"
            :aria-label="`Remove ${displayTag(term)}`"
            @click="removeTag(term)"
          >
            <img :src="clearIcon" alt="">
          </button>
          <PopTransition origin="100% 0%">
            <div v-if="openMenu === term" class="term-menu glass-rim">
              <button type="button" class="button button-quiet button-m" @click="changePolarity(term)">
                {{ term.startsWith('-') ? 'Include tag' : 'Exclude tag' }}
              </button>
            </div>
          </PopTransition>
        </div>
      </li>
    </ul>
    <button v-if="terms.length > 1" type="button" class="button button-quiet button-m terms-clear" @click="clearTags">
      Clear all
      <img :src="clearIcon" alt="">
    </button>

    <div v-if="!stacked" v-thumb class="segmented search-sections" role="tablist" aria-label="Search options">
      <button type="button" role="tab" :aria-selected="selectedSection === 'tags'" @click="selectedSection = 'tags'">
        <img :src="tagIcon" alt=""> Tags
      </button>
      <button type="button" role="tab" :aria-selected="selectedSection === 'criteria'" @click="selectedSection = 'criteria'">
        <img :src="criteriaIcon" alt=""> Criteria
      </button>
      <button v-if="hasSorting" type="button" role="tab" :aria-selected="selectedSection === 'sorting'" @click="selectedSection = 'sorting'">
        <img :src="sortingIcon" alt=""> Sorting
      </button>
    </div>

    <div v-if="stacked || selectedSection === 'criteria'" class="search-group">
      <div v-if="stacked || revealBlurred" class="group-head">
        <h3 v-if="stacked" :id="`${fieldId}-rating`" class="group-title"><img :src="criteriaIcon" alt=""> Rating</h3>
        <!-- B shows blurred ratings for now; the toggles still save Blur. -->
        <button
          v-if="revealBlurred"
          type="button"
          class="button button-xs blur-paused"
          aria-pressed="true"
          data-tip="Blur again" data-shortcut="reveal"
          @click="revealBlurred = false"
        >Unblurred <kbd v-if="controls.hints && shortcut('reveal').keys.length">{{ keyLabel(shortcut('reveal').keys[0]) }}</kbd></button>
      </div>
      <span v-if="!stacked" :id="`${fieldId}-rating`" class="visually-hidden">Rating</span>
      <RatingPicker v-model="ratings" :labelledby="`${fieldId}-rating`" />
    </div>

    <div v-if="hasSorting && (stacked || selectedSection === 'sorting')" class="search-group">
      <h3 v-if="stacked" :id="`${fieldId}-sort`" class="group-title"><img :src="sortingIcon" alt=""> Sort by</h3>
      <RadioList
        v-model="sort"
        class="sort-options"
        size="s"
        :options="sortOptions"
        :labelledby="stacked ? `${fieldId}-sort` : undefined"
        :label="stacked ? undefined : 'Sort by'"
      />
    </div>

    <div v-if="hasFilters && (stacked || selectedSection === 'criteria')" class="search-group">
      <h3 v-if="stacked" class="group-title">Minimum size</h3>
      <div class="search-filters">
        <label class="field">
          {{ stacked ? 'Width' : 'Minimum width' }}
          <span class="unit-field field-box">
            <input v-model="width" type="number" min="1" step="1" inputmode="numeric" placeholder="Any">
            <span aria-hidden="true">px</span>
          </span>
        </label>
        <label class="field">
          {{ stacked ? 'Height' : 'Minimum height' }}
          <span class="unit-field field-box">
            <input v-model="height" type="number" min="1" step="1" inputmode="numeric" placeholder="Any">
            <span aria-hidden="true">px</span>
          </span>
        </label>
      </div>
    </div>

    <div class="tag-entry">
    <Teleport defer :to="props.inputTarget ?? 'body'" :disabled="!props.inputTarget">
    <div ref="inputControls" class="tag-input on-light" data-near=".search-submit" :class="{ 'tag-input-dock': props.inputTarget, 'is-excluding': excludeNext, 'is-stale': stale, 'pulse-flip': pulseFlip }">
      <button
        class="button button-quiet button-icon exclude-toggle"
        type="button"
        aria-label="Exclude tags"
        data-tip="Add tags as excluded"
        :aria-pressed="excludeNext"
        @click="excludeNext = !excludeNext; field?.focus()"
      >
        <img :src="removeIcon" alt="">
      </button>
      <input
        :id="fieldId"
        class="field-inner"
        ref="field"
        :value="input"
        type="text"
        :form="formId"
        :role="combobox ? 'combobox' : undefined"
        aria-label="Add tag"
        :aria-autocomplete="combobox ? 'list' : undefined"
        :aria-expanded="combobox ? expanded : undefined"
        :aria-controls="expanded ? listId : undefined"
        :aria-activedescendant="expanded && activeIndex >= 0 ? listId + '-' + activeIndex : undefined"
        :aria-invalid="Boolean(error)"
        :enterkeyhint="input.trim() && !recalled ? 'done' : 'search'"
        :placeholder="recalled ? searchLabel(recalled) : excludeNext ? 'Exclude tag...' : 'Add tag...'"
        autocomplete="off"
        autocapitalize="off"
        :spellcheck="false"
        @focus="showHistory && !listAbove && !recalled && refreshHistory()"
        @input="updateInput"
        @keydown="keydown"
      >
      <button
        v-if="showHistory && !input && !recalled"
        type="button"
        class="button button-quiet button-icon search-history"
        aria-label="Recent searches"
        data-tip="Recent searches"
        :aria-expanded="historyOpen"
        :aria-controls="historyOpen ? listId : undefined"
        @mousedown.prevent
        @click="toggleHistory"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M3 4v5h5m-5 0a9 9 0 1 1 .5 7m8.5-9v5l3 2" />
        </svg>
      </button>
      <button type="submit" :form="formId" class="button button-quiet button-icon search-submit" :aria-label="stale ? 'Search' : 'Search again'" :data-tip="stale ? 'Search' : 'Search again'" data-shortcut="submit">
        <!-- The lens of assets/search/submit.svg, one flat colour so it can
             turn white with the glow -->
        <svg width="36.7" height="36.7" viewBox="0 0 36.7077 36.7065" fill="none" aria-hidden="true" :style="{ '--shine': `url(#${shineId})` }">
          <!-- While the search would change, a diagonal glint runs through
               the lens in a loop, with the glow's pulse -->
          <defs>
            <linearGradient :id="shineId" gradientUnits="userSpaceOnUse" x1="4" y1="4" x2="30" y2="30">
              <stop offset="0" stop-color="currentColor" />
              <stop offset="0.38" stop-color="currentColor" />
              <stop offset="0.5" stop-color="#fff" />
              <stop offset="0.62" stop-color="currentColor" />
              <stop offset="1" stop-color="currentColor" />
              <animateTransform attributeName="gradientTransform" type="translate" values="-30 -30; 30 30" dur="2.4s" repeatCount="indefinite" />
            </linearGradient>
          </defs>
          <path d="M28 24L23.514 19.506L28 24ZM26 13.5C26 15.7543 25.1045 17.9163 23.5104 19.5104C21.9163 21.1045 19.7543 22 17.5 22C15.2457 22 13.0837 21.1045 11.4896 19.5104C9.89553 17.9163 9 15.7543 9 13.5C9 11.2457 9.89553 9.08365 11.4896 7.48959C13.0837 5.89553 15.2457 5 17.5 5C19.7543 5 21.9163 5.89553 23.5104 7.48959C25.1045 9.08365 26 11.2457 26 13.5V13.5Z" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
        </svg>
      </button>
    </div>
    </Teleport>

    <!-- The surface sits on a box that does not scroll; the list scrolls
         inside it, clipped to its corners. -->
    <div v-if="historyOpen || expanded" class="suggestion-glass">
    <div v-if="historyOpen" ref="historyList" class="tag-suggestions">
      <ul :id="listId" role="listbox" aria-label="Recent searches">
        <li v-for="(item, index) in historyOptions" :key="searchKey(item)" role="presentation">
          <button
            :id="listId + '-' + index"
            class="list-row"
            type="button"
            role="option"
            tabindex="-1"
            :aria-selected="index === activeIndex"
            @mousedown.prevent
            @click="addHistoryTags(item)"
          >
            {{ searchLabel(item) }}
            <small>{{ [boardLabel(item.board), searchFiltersLabel(item)].filter(Boolean).join(' · ') }}</small>
          </button>
        </li>
      </ul>
      <p v-if="!historyOptions.length" class="search-status" role="status">
        {{ historyLoading ? 'Loading recent searches…' : historyError ? 'Recent searches unavailable.' : 'No recent searches.' }}
      </p>
    </div>
    <ul v-else-if="expanded" :id="listId" class="tag-suggestions" role="listbox" aria-label="Tag suggestions">
      <li v-for="group in groups" :key="group.id" role="group" :aria-label="group.label">
        <span class="suggestion-category tag-category-title" aria-hidden="true">{{ group.label }}</span>
        <button
          v-for="suggestion in group.suggestions"
          :id="optionId(suggestion)"
          :key="suggestion.value"
          type="button"
          role="option"
          tabindex="-1"
          :aria-selected="suggestion === activeOption"
          class="list-row"
          :class="`tag-${group.key}`"
          @mousedown.prevent
          @click="chooseSuggestion(suggestion)"
        >
          {{ displayTag(suggestion.value) }}
          <span v-if="'count' in suggestion" class="suggestion-count" :aria-label="`${suggestion.count} ${suggestion.count === 1 ? 'favorite' : 'favorites'}`">{{ suggestion.count }}</span>
        </button>
      </li>
    </ul>
    </div>
    <p v-else-if="suggestionStatus === 'loading'" class="search-status" role="status">Looking up tags…</p>
    <p v-else-if="suggestionStatus === 'unavailable'" class="search-status" role="status">
      Suggestions unavailable. Press Enter to add this tag.
    </p>
    </div>
    <p v-if="error" class="search-status" role="alert">{{ error }}</p>
  </form>
</template>

<style scoped>
.tag-search {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-3);
  color: hsl(var(--neutral-light));
  width: 100%;
}

.tag-search-panel,
.tag-search-sheet {
  margin-inline: auto;
  max-width: 24rem;
}

.tag-search-panel {
  gap: var(--space-3);
}

.group-head {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

/* Without the heading (the tabbed sheet) the row holds the label alone. */
.group-head:not(:has(.group-title)) {
  min-height: 1.75rem;
}

/* Unblurred is a toggle that is on while blurred ratings show; pressing it
   blurs them again. */
.group-head > .blur-paused {
  gap: var(--space-1);
  margin-block: -0.25rem;
  /* Deviation: the negative block margins keep the heading's row from
     growing when the toggle appears. */
  margin-inline-start: auto;
}


.tag-entry {
  display: grid;
  gap: var(--space-2);
}

/* Desktop column: board, then the field, then the chosen tags and options. */
.tag-search-panel > .board-select { order: 1; justify-content: stretch; }

.tag-search-panel > .tag-entry { order: 2; position: relative; z-index: 3; }
.tag-search-panel > .search-terms,
.tag-search-panel > .terms-clear { order: 3; }
.tag-search-panel > .search-group { order: 4; padding-block-start: 0.85rem; border-block-start: 1px solid hsl(var(--line)); }
.tag-search-panel > .search-status { order: 3; }

.tag-search-panel .tag-entry .suggestion-glass {
  position: absolute;
  inset-inline: 0;
  inset-block-start: calc(100% + 0.4rem);
  max-height: min(20rem, 55vh);
  box-shadow: var(--popout-shadow);
}

.tag-search-panel .tag-entry .search-status {
  position: absolute;
  inset-inline: 0;
  inset-block-start: calc(100% + 0.4rem);
}

.search-terms,
.tag-suggestions {
  margin: 0;
  padding: 0;
  list-style: none;
}

.search-term,
.term-actions,
.search-sections,
.tag-input {
  display: flex;
  align-items: center;
}

/* Under the list, its icon in line with the remove buttons above */
.terms-clear {
  justify-self: end;
  /* the remove icons sit 18px into their button and 16px into the row */
  padding-inline-end: 1.625rem;
}

.terms-clear img {
  width: 1rem;
  height: 1rem;
}

.search-term {
  justify-content: space-between;
  padding-inline: 1rem;
  gap: var(--space-2);
  font-weight: 700;
}

.search-term:focus-visible {
  outline: 2px solid hsl(var(--primary-light));
  outline-offset: -2px;
}

.term-value {
  min-width: 0;
  overflow-wrap: anywhere;
}

.excluded {
  color: hsl(var(--link));
}

.term-actions {
  gap: var(--space-1);
  position: relative;
}

/* Keep each icon's own proportions (the dots are 15 x 3) */
.term-actions .button img {
  width: 1rem;
  height: auto;
}

.term-menu {
  position: absolute;
  z-index: 2;
  inset-inline-end: 0;
  inset-block-start: calc(100% + 0.25rem);
  white-space: nowrap;
  padding: 0.3rem;
  /* A one-item pill menu, concentric with its pill button */
  border-radius: 999px;
  background: var(--fill-glass);
  -webkit-backdrop-filter: var(--popout-filter);
  backdrop-filter: var(--popout-filter);
  box-shadow: var(--popout-shadow);
}

.search-sections img {
  width: 1rem;
  height: 1rem;
}


.search-filters {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-3);
}



.unit-field {
  position: relative;
  display: block;
}

.unit-field input {
  padding-inline-end: 2.5rem;
  -moz-appearance: textfield;
}

.unit-field input::-webkit-inner-spin-button,
.unit-field input::-webkit-outer-spin-button {
  -webkit-appearance: none;
  margin: 0;
}

.unit-field span {
  position: absolute;
  inset-block: 0;
  inset-inline-end: 0.95rem;
  display: grid;
  place-items: center;
  color: hsl(var(--text-muted));
  font-size: var(--type-field);
  pointer-events: none;
}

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
  transition: --aim var(--dur-snap) var(--ease-out-soft), outline-color var(--dur-snap);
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
.tag-input.is-stale .search-submit:not(:hover, :active) path { stroke: var(--shine); }
html.reduce-motion .tag-input.is-stale .search-submit path { stroke: currentColor; }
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
.exclude-toggle {
  margin-inline-end: 0.35rem;
}
.exclude-toggle img {
  width: 16.5px;
  height: 16.5px;
  filter: brightness(0) saturate(100%) invert(27%) sepia(24%) saturate(1800%) hue-rotate(320deg);
  opacity: 0.5;
  transition: opacity var(--dur-snap);
}
/* On: the wine tint of every toggle, and the field reads as excluding */
.exclude-toggle[aria-pressed='true'] img { opacity: 1; }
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

.suggestion-glass {
  /* A column, so the list shrinks to the glass's height and scrolls */
  display: flex;
  flex-direction: column;
  max-height: min(15rem, 40vh);
  overflow: hidden;
  border-radius: var(--radius-m);
  /* Solid, a named exception to "floating is glass": the blur here painted a
     sharp copy of the controls under it in Chromium, and over the search
     panel's own controls glass adds nothing. */
  background: hsl(var(--surface-raised));
}

.tag-suggestions {
  min-height: 0;
  overflow-y: auto;
  padding: var(--space-2);
  text-align: start;
}

.search-history {
  color: hsl(var(--compl-background) / 55%);
}

.search-history svg {
  width: 1.25rem;
  height: 1.25rem;
}

.tag-suggestions ul {
  margin: 0;
  padding: 0;
  list-style: none;
}

/* Rows stand apart, so each lights on its own under the pointer. */
.tag-suggestions > ul,
.tag-suggestions > li {
  display: grid;
  gap: var(--space-1);
}

.tag-suggestions small {
  display: block;
  color: hsl(var(--text-muted));
}

.suggestion-category {
  display: block;
  padding: 0.5rem 0.6rem 0.2rem;
}

/* Core rows, concentric with the list; the active option takes the hover
   layer through aria-selected. */
.tag-suggestions .list-row {
  display: block;
  width: 100%;
  border: 0;
  padding: 0.45rem 0.6rem;
  border-radius: calc(var(--radius-m) - var(--space-2));
  font-weight: 700;
  text-align: start;
  overflow-wrap: anywhere;
}

/* How many favorites carry the tag, at the row's end. */
.tag-suggestions .list-row:has(.suggestion-count) {
  display: flex;
  justify-content: space-between;
  gap: var(--space-2);
}

.suggestion-count {
  color: hsl(var(--text-muted));
  font-weight: 400;
  font-variant-numeric: tabular-nums;
}

.search-status {
  margin: 0;
  color: hsl(var(--text-muted));
  text-align: center;
  font-size: var(--type-meta);
}
</style>
