<route>
name: posts
alias: /posts
meta:
  title: Posts
  nav:
    icon: page-posts
    order: 1
    authOnly: false
  requiresAuth: false
</route>

<script setup lang="ts">
import { BoardHttpError, BoardNetworkError } from 'zen-bridge'
import { computed, inject, nextTick, ref, shallowRef, watch } from 'vue'
import { useEventListener } from '@vueuse/core'
import { useRoute, useRouter } from 'vue-router'
import { announce, runShortcut, useShortcuts } from '@/modules/shortcuts'
import { accountHint, boards, ensureBoard, everywhereFailures, everywhereId, needsSignInToRead, postBoard, postLink, resolveBoard, validBoardKey } from '@/modules/boards'
import { requestUnlock } from '@/modules/vault'
import type { Post, PostCursor } from '@/modules/safebooru'
import { recordActivity, savedSearch } from '@/modules/activity'
import { clearGalleryPosition, readGalleryPosition, useGalleryLayout, writeGalleryPosition, type GalleryEntry, type GalleryPosition } from '@/modules/galleryLayout'
import { parseTagQuery, searchFilters } from '@/modules/searchQuery'
import { useUiStore } from '@/stores/ui'
import { isMobileKey } from '@/types/symbols'
import layoutIcon from '@/assets/gallery/layout.svg'

defineOptions({ name: 'PostsGallery' })

const route = useRoute()
const router = useRouter()
const uiState = useUiStore()
const mobile = inject(isMobileKey)
const pageSize = 30
const retryDelays = [1000, 3000, 6000]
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
const settings = ref(false)
const layoutButton = ref<HTMLButtonElement>()

const board = computed(() => resolveBoard(route.query.board))
const boardName = computed(() => board.value?.label ?? 'Board')
const resolving = ref(false)
// A board outside the user's list (from a shared link) is detected once.
watch(() => route.query.board, async (key) => {
  if (resolveBoard(key) || !validBoardKey(key)) return
  resolving.value = true
  await ensureBoard(key)
  resolving.value = false
}, { immediate: true })
const tags = computed(() => parseTagQuery(route.query.tags))
const filters = computed(() => searchFilters(route.query))
const activitySearch = computed(() => savedSearch(route.query))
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
let retryVersion = -1
let firstPage = 1
let nextPage = 1
let failedDirection: Direction = 'initial'
let cursorMode = false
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
  clearTimeout(retryTimer)
  saved = page === 1 && !everywhere.value ? readGalleryPosition(signature.value) : undefined
  firstPage = nextPage = navigator.onLine ? saved?.page ?? page : page
  rankedAscending = filters.value.sort === 'oldest'
  cursorMode = !everywhere.value && board.value?.family === 'danbooru2' && navigator.onLine && page === 1 && (filters.value.sort === 'newest' || rankedAscending) &&
    !tags.value.some((tag) => /^(?:order|date|age|ordfav|ordfavgroup|ordvote|ordpool|random):/i.test(tag))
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

watch([() => route.name, signature, requestedPage, () => uiState.postsRequestVersion, boardReady], ([name, key, page, retry, available], previous) => {
  if (name !== 'posts') return
  const fresh = uiState.postsFresh
  uiState.postsFresh = false
  if (available && key === loadedSignature && retry === retryVersion && entries.value.length && previous?.[0] !== 'posts') return
  if (available && key === loadedSignature && retry !== retryVersion && error.value && !fresh) {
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
  retryVersion = retry
  window.scrollTo(0, 0)
  begin(page)
}, { immediate: true })

function cursor(postId: number, newerInResults: boolean): PostCursor {
  return `${newerInResults === rankedAscending ? 'b' : 'a'}${postId}`
}

// `background` loads the next page while a post from this gallery is open,
// for the post view's next post.
async function load(direction: Direction, attempt = 0, background = false) {
  if ((route.name !== 'posts' && !background) || error.value || (loading.value && attempt === 0) ||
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
    let pagination: number | PostCursor = page
    if (cursorMode) {
      if (direction === 'earlier' && entries.value.length) {
        pagination = cursor(entries.value[0].post.id, true)
      } else if (direction === 'more' && entries.value.length) {
        pagination = cursor(entries.value[entries.value.length - 1].post.id, false)
      } else if (initialPosition) {
        pagination = cursor(initialPosition.id + (rankedAscending ? -1 : 1), false)
      }
    }

    let results = await fetchPage(pagination)
    if (ticket !== generation) return
    if (direction === 'initial' && typeof pagination === 'string' && !results.length) {
      results = await fetchPage(page)
      if (ticket !== generation) return
    }

    const collect = (posts: typeof results, at: number) => posts.flatMap((post) => {
      const key = postKey(post)
      if (seen.has(key)) return []
      seen.add(key)
      return [{ post, page: at }]
    })

    if (direction === 'earlier') {
      const added = collect(results, page)
      firstPage = page
      canLoadEarlier.value = cursorMode ? results.length === pageSize && added.length > 0 : page > 1
      entries.value = [...added, ...entries.value]
    } else if (direction === 'more') {
      const added = collect(results, page)
      entries.value = [...entries.value, ...added]
      ended.value = results.length < pageSize || !added.length
      nextPage++
    } else {
      const preceding = results.length > 0 && (page > 1 || typeof pagination === 'string')
      const previousPage = Math.max(1, page - 1)
      const before = preceding
        ? await fetchPage(cursorMode && typeof pagination === 'string' ? cursor(results[0].id, true) : previousPage).catch(() => undefined)
        : undefined
      if (ticket !== generation) return

      // In ranked searches the saved post can move into an adjacent page.
      const following = navigator.onLine && !cursorMode && initialPosition && results.length === pageSize &&
        ![...results, ...(before ?? [])].some((post) => post.id === initialPosition.id)
        ? await fetchPage(page + 1).catch(() => undefined) : undefined
      if (ticket !== generation) return

      firstPage = before?.length ? previousPage : page
      nextPage = page + (following ? 2 : 1)
      canLoadEarlier.value = preceding && (before === undefined || (cursorMode ? before.length === pageSize : previousPage > 1))
      ended.value = (following ?? results).length < pageSize
      const leading = collect(before ?? [], previousPage)
      const current = collect(results, page)
      const trailing = collect(following ?? [], page + 1)
      const combined = [...leading, ...current, ...trailing]
      const anchor = combined.find((entry) => entry.post.id === initialPosition?.id)
      if (anchor && initialPosition) restore.value = initialPosition
      else if (preceding && current.length) {
        restore.value = { id: current[0].post.id, page, offset: mobile?.value ? 0 : 84 }
      }
      entries.value = combined
      if (searchToRecord) void recordActivity(searchToRecord)
    }
  } catch (reason) {
    if (ticket !== generation) return
    const delay = retryDelays[attempt]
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
    error.value = response && response.status >= 400 && response.status < 500 && typeof message === 'string'
      ? message
      : needsSignInToRead(reason)
        ? `${boardName.value} does not allow reading from this site. Sign in to read it through Tanaka.`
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

function closeSettings(restoreFocus = false) {
  settings.value = false
  if (restoreFocus) layoutButton.value?.focus()
}

watch(() => uiState.isOpen, (open) => {
  if (open) closeSettings()
})

// --- Shortcuts --------------------------------------------------------------

const pinSearch = ref<{ toggle: () => Promise<void> }>()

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
    if (pinSearch.value) void pinSearch.value.toggle()
    else announce('Sign in to pin searches.')
  }
}, { when: () => route.name === 'posts' })
</script>

<template>
  <section class="gallery">
    <h1 class="visually-hidden">{{ boardName }} gallery</h1>
    <button
      v-if="mobile"
      ref="layoutButton"
      type="button"
      class="trigger glass button-icon layout-toggle"
      aria-label="Gallery layout"
      aria-controls="gallery-settings"
      :aria-expanded="settings"
      @click="settings = !settings"
      @keydown.esc.stop="closeSettings(true)"
    ><img :src="layoutIcon" alt=""></button>
    <PopTransition origin="0% 100%">
      <aside
        v-show="!mobile || settings"
        id="gallery-settings"
        class="gallery-settings glass-rim"
        aria-label="Gallery settings"
        @keydown.esc.stop="closeSettings(true)"
      >
        <TagSearch v-if="!mobile" panel />
        <!-- The desktop search above already sets blur for each rating. -->
        <GalleryAppearance :ratings="Boolean(mobile)" />
        <PinSearch v-if="activitySearch" ref="pinSearch" :search="activitySearch" />
      </aside>
    </PopTransition>
    <div v-if="mobile && settings" class="layout-dismiss" aria-hidden="true" @click="closeSettings()" />

    <div class="gallery-results">
      <p v-if="everywhere && everywhereFailures.length && entries.length" class="notice everywhere-notice" role="status">
        Not searched: {{ everywhereFailures.join(', ') }}
      </p>
      <button v-if="canLoadEarlier" type="button" class="earlier-button button button-m" :disabled="Boolean(loading)" @click="load('earlier')">Load earlier results</button>
      <PostList
        v-if="entries.length"
        ref="postList"
        v-model:size="previewSize"
        v-model:square="cropped"
        :entries="entries"
        :board="board?.key ?? ''"
        :gap="gap"
        :restore="restore"
        :start="!canLoadEarlier"
        :complete="ended"
        paged
        @position="savePosition"
        @restored="restore = undefined"
        @more="load('more', 0, true)"
        @earlier="load('earlier')"
      />
      <!-- A network failure keeps this same loader and toggles its failed state. -->
      <LoaderStatus
        v-if="loading || (error && errorNetwork && !entries.length)"
        class="gallery-feedback"
        :class="{ 'gallery-feedback-initial': !entries.length }"
        :failed="!loading"
        :message="loading ? (loading === 'retrying' ? `Reconnecting to ${boardName}…` : loading === 'more' ? 'Loading more posts…' : 'Loading posts…') : error"
      >
        <button v-if="!loading && board" type="button" class="button button-primary" @click="uiState.retryPosts">Try again</button>
      </LoaderStatus>
      <Oops v-else-if="error && !entries.length" class="gallery-feedback gallery-feedback-initial" :message="error" role="alert">
        <button v-if="board" type="button" class="button button-primary" @click="uiState.retryPosts">Try again</button>
        <button v-if="errorAction === 'unlock'" type="button" class="button button-primary" @click="unlockAndRetry">Unlock board accounts</button>
        <RouterLink v-else-if="errorAction === 'connect'" class="button button-primary" :to="{ name: 'profile/preference', hash: '#boards' }">Connect an account</RouterLink>
      </Oops>
      <div v-else-if="error" class="gallery-feedback" role="alert">
        <p>{{ error }}</p>
        <button v-if="board" type="button" class="button button-primary" @click="uiState.retryPosts">Try again</button>
        <button v-if="errorAction === 'unlock'" type="button" class="button button-primary" @click="unlockAndRetry">Unlock board accounts</button>
        <RouterLink v-else-if="errorAction === 'connect'" class="button button-primary" :to="{ name: 'profile/preference', hash: '#boards' }">Connect an account</RouterLink>
      </div>
      <p v-else-if="resolving" class="gallery-feedback gallery-feedback-initial" role="status">
        <Loader /> Connecting to the board…
      </p>
      <div v-else-if="!board && !boards.length" class="gallery-feedback gallery-feedback-initial empty-state" role="status">
        <Icon name="page-posts" thickness="1.5" />
        <h2>No boards yet</h2>
        <RouterLink class="button button-primary" :to="{ name: 'profile/preference', hash: '#boards' }">Add a board</RouterLink>
      </div>
      <div v-else-if="!entries.length" class="gallery-feedback empty-state" role="status">
        <Icon name="page-posts" thickness="1.5" />
        <h2>No matching posts</h2>
      </div>
      <div v-else-if="!ended" class="gallery-feedback">
        <button ref="loadMoreButton" type="button" class="button" @click="load('more')">Load more</button>
      </div>
    </div>
  </section>
</template>

<style scoped>
.gallery {
  margin-inline: auto;
  padding-block-end: 7rem;
  --tile-radius: 0px;
}
.gallery-settings {
  display: grid;
  gap: var(--space-4);
  color: hsl(var(--neutral-light));
}
.gallery-results { position: relative; overflow-anchor: none; }
.everywhere-notice { margin: 0.75rem; font-size: var(--type-meta); }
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
.gallery-feedback {
  display: grid;
  justify-items: center;
  gap: var(--space-1);
  padding: 1.25rem;
  color: hsl(var(--text-muted));
  font-size: var(--type-body);
  text-align: center;
}
.gallery-feedback p { margin: 0; }
p.gallery-feedback { display: flex; justify-content: center; align-items: center; gap: var(--space-2); }
.gallery-feedback-initial { min-height: 50svh; align-content: center; }
.gallery-feedback .loader { --loader-size: 1.75rem; color: hsl(var(--primary-light)); }
.gallery-feedback-initial .loader { --loader-size: 3.5rem; }
p.gallery-feedback-initial { flex-direction: column; }
.layout-toggle {
  position: fixed;
  z-index: 980;
  left: max(1.375rem, env(safe-area-inset-left));
  bottom: calc(var(--safe-bottom) + 2.625rem);
  justify-content: center;
  min-height: var(--size-l);
  padding: 0;
}
.layout-dismiss { position: fixed; inset: 0; z-index: 970; }
@media (max-width: 1024px) {
  .gallery-settings {
    position: fixed;
    z-index: 980;
    left: max(1.375rem, env(safe-area-inset-left));
    bottom: calc(var(--safe-bottom) + 6rem);
    box-sizing: border-box;
    width: min(18rem, calc(100vw - 2.75rem));
    padding: 1.1rem;
    border-radius: var(--radius-m);
    background: var(--fill-glass);
    -webkit-backdrop-filter: var(--popout-filter);
    backdrop-filter: var(--popout-filter);
    box-shadow: var(--popout-shadow);
  }
}
@media (min-width: 1025px) {
  .gallery {
    display: grid;
    grid-template-columns: minmax(16.5rem, 19.5rem) minmax(0, 1fr);
    gap: var(--space-4);
    padding-inline: 1rem;
    padding-block-start: var(--header-overhang);
    /* Matches the sticky panel's bottom gap, so an empty gallery fits the window */
    padding-block-end: 0.5rem;
    --tile-radius: var(--radius-s);
    --tile-frame: inset 0 0 0 1px hsl(0deg 0% 100% / 9%);
    --tile-lift: -4px;
    --tile-lift-scale: 1.75;
    --tile-lift-shadow: hsl(226deg 40% 3% / 85%);
  }
  .gallery-settings {
    position: sticky;
    align-self: start;
    top: calc(var(--header-bottom) + var(--header-overhang));
    box-sizing: border-box;
    max-height: calc(100dvh - var(--header-bottom) - var(--header-overhang) - 0.5rem);
    overflow: auto;
    padding: 1.25rem;
    border-radius: var(--radius-m);
    background: hsl(var(--surface));
  }
  /* A surface in the column here, not glass: no glass rim */
  .gallery-settings::after { content: none; }
  .gallery-settings :deep(.search-title) { justify-self: start; font-size: var(--type-title); }
}
</style>
