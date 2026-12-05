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
import axios from 'axios'
import { computed, inject, ref, shallowRef, watch } from 'vue'
import { useEventListener, useSessionStorage } from '@vueuse/core'
import { useRoute } from 'vue-router'
import { boardQuery, boards, resolveBoard, type BoardFamily } from '@/modules/boards'
import type { PostCursor } from '@/modules/safebooru'
import { recordActivity, savedSearch } from '@/modules/activity'
import { readGalleryPosition, thumbnailRange, writeGalleryPosition, type GalleryEntry, type GalleryPosition } from '@/modules/galleryLayout'
import { parseTagQuery, searchFilterParams, searchFilters } from '@/modules/searchQuery'
import { useUiStore } from '@/stores/ui'
import { isMobileKey } from '@/types/symbols'
import layoutIcon from '@/assets/gallery/layout.svg'

defineOptions({ name: 'PostsGallery' })

const route = useRoute()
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
const cropped = useSessionStorage('tanaka-gallery-square', false)
const mobileSize = useSessionStorage('tanaka-gallery-mobile-size', 400)
const desktopSize = useSessionStorage('tanaka-gallery-desktop-size', 300)
const previewSize = computed({
  get: () => mobile?.value ? mobileSize.value : desktopSize.value,
  set: (size: number) => { (mobile?.value ? mobileSize : desktopSize).value = size }
})
const settings = ref(false)
const layoutButton = ref<HTMLButtonElement>()

const board = computed(() => resolveBoard(route.query.board))
const boardName = computed(() => board.value?.label ?? 'Board')
const tags = computed(() => parseTagQuery(route.query.tags))
const filters = computed(() => searchFilters(route.query))
const activitySearch = computed(() => savedSearch(route.query))
const requestedPage = computed(() => {
  const value = Number(route.query.page)
  return Number.isSafeInteger(value) && value > 0 ? value : 1
})
const signature = computed(() => JSON.stringify([board.value?.id ?? route.query.board ?? null, tags.value, filters.value]))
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
let seen = new Set<number>()

function boardLink(id: string, family: BoardFamily) {
  return {
    name: 'posts',
    query: {
      board: boardQuery(id),
      tags: tags.value.join(' ') || undefined,
      ...searchFilterParams(family === 'danbooru2' ? filters.value : { sort: 'newest' })
    }
  }
}

function begin(page: number) {
  flushPosition()
  generation++
  clearTimeout(retryTimer)
  saved = page === 1 ? readGalleryPosition(signature.value) : undefined
  firstPage = nextPage = navigator.onLine ? saved?.page ?? page : page
  rankedAscending = filters.value.sort === 'oldest'
  cursorMode = board.value?.family === 'danbooru2' && navigator.onLine && page === 1 && (filters.value.sort === 'newest' || rankedAscending) &&
    !tags.value.some((tag) => /^(?:order|date|age|ordfav|ordfavgroup|ordvote|ordpool|random):/i.test(tag))
  entries.value = []
  seen = new Set()
  restore.value = undefined
  ended.value = false
  canLoadEarlier.value = false
  error.value = board.value ? '' : 'This board is unavailable in this browser.'
  loading.value = false
  failedDirection = 'initial'
  void load('initial')
}

watch([() => route.name, signature, requestedPage, () => uiState.postsRequestVersion, boardReady], ([name, key, page, retry, available], previous) => {
  if (name !== 'posts') return
  if (available && key === loadedSignature && retry === retryVersion && entries.value.length && previous?.[0] !== 'posts') return
  if (available && key === loadedSignature && retry !== retryVersion && error.value) {
    retryVersion = retry
    error.value = ''
    void load(failedDirection)
    return
  }
  loadedSignature = key
  retryVersion = retry
  window.scrollTo(0, 0)
  begin(page)
}, { immediate: true })

function cursor(postId: number, newerInResults: boolean): PostCursor {
  return `${newerInResults === rankedAscending ? 'b' : 'a'}${postId}`
}

async function load(direction: Direction, attempt = 0) {
  if (route.name !== 'posts' || error.value || (loading.value && attempt === 0) ||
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
      if (seen.has(post.id)) return []
      seen.add(post.id)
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
    const boardError = axios.isAxiosError(reason) ? reason : undefined
    const transient = boardError?.code === 'ERR_NETWORK'
    if (delay !== undefined && transient && route.name === 'posts') {
      loading.value = 'retrying'
      retryTimer = setTimeout(() => {
        if (route.name === 'posts') void load(direction, attempt + 1)
        else loading.value = false
      }, delay)
      return
    }
    failedDirection = direction
    const response = boardError?.response
    const data = response?.data
    const message = data && typeof data === 'object' && 'message' in data ? data.message : undefined
    error.value = response && response.status >= 400 && response.status < 500 && typeof message === 'string'
      ? message
      : `Could not load ${entries.value.length ? 'more posts' : 'posts'} from ${boardName.value}.`
  }
  loading.value = false
}

function savePosition(position: GalleryPosition) {
  if (route.name !== 'posts' || restore.value || !navigator.onLine) return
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
</script>

<template>
  <section class="gallery">
    <h1 class="visually-hidden">{{ boardName }} gallery</h1>
    <button
      v-if="mobile"
      ref="layoutButton"
      type="button"
      class="layout-toggle"
      aria-label="Gallery layout"
      aria-controls="gallery-settings"
      :aria-expanded="settings"
      @click="settings = !settings"
      @keydown.esc.stop="closeSettings(true)"
    ><img :src="layoutIcon" alt=""></button>
    <Transition name="gallery-panel">
      <aside
        v-show="!mobile || settings"
        id="gallery-settings"
        class="gallery-settings"
        aria-label="Gallery settings"
        @keydown.esc.stop="closeSettings(true)"
      >
        <nav class="boards" aria-label="Image boards">
          <RouterLink v-for="instance in boards" :key="instance.id" :to="boardLink(instance.id, instance.family)"
            :aria-current="board?.id === instance.id ? 'true' : undefined">{{ instance.label }}</RouterLink>
          <RouterLink :to="{ name: 'profile/preference' }">Manage boards</RouterLink>
        </nav>
        <TagSearch v-if="!mobile" panel />
        <PinSearch v-if="activitySearch" :search="activitySearch" />
        <div class="gallery-controls">
          <label>
            Thumbnail size
            <input v-model.number="previewSize" type="range" :min="thumbnailRange.min" :max="thumbnailRange.max" step="1">
          </label>
          <button type="button" class="shape-toggle" :aria-pressed="cropped" @click="cropped = !cropped">Square previews</button>
        </div>
      </aside>
    </Transition>
    <div v-if="mobile && settings" class="layout-dismiss" aria-hidden="true" @click="closeSettings()" />

    <div class="gallery-results">
      <button v-if="canLoadEarlier" type="button" class="earlier-button" :disabled="Boolean(loading)" @click="load('earlier')">Load earlier results</button>
      <PostList
        v-if="entries.length"
        v-model:size="previewSize"
        v-model:square="cropped"
        :entries="entries"
        :gap="mobile ? 12 : 14"
        :restore="restore"
        @position="savePosition"
        @restored="restore = undefined"
        @more="load('more')"
        @earlier="load('earlier')"
      />
      <p v-if="loading" class="gallery-feedback" role="status">
        {{ loading === 'retrying' ? `Reconnecting to ${boardName}…` : loading === 'more' ? 'Loading more posts…' : 'Loading posts…' }}
      </p>
      <div v-else-if="error" class="gallery-feedback" role="alert">
        <p>{{ error }}</p>
        <button v-if="board" type="button" @click="uiState.retryPosts">Try again</button>
      </div>
      <p v-else-if="!entries.length" class="gallery-feedback" role="status">No matching posts.</p>
      <div v-else-if="!ended" class="gallery-feedback">
        <button type="button" @click="load('more')">Load more</button>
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
  gap: 1rem;
  color: hsl(var(--neutral-light));
}
.boards, .gallery-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.6rem;
}
.boards a, .shape-toggle {
  border-radius: 1rem;
  background: hsl(var(--compl) / 22%);
  color: inherit;
  padding: 0.5rem 0.7rem;
  border: 0;
  text-decoration: none;
  font-size: 0.8rem;
}
.boards [aria-current], .shape-toggle[aria-pressed='true'] {
  background: hsl(var(--accent) / 32%);
}
.gallery-controls { align-items: start; flex-direction: column; }
.gallery-controls label { display: grid; gap: 0.35rem; font-size: 0.8rem; }
.gallery-controls input { accent-color: hsl(var(--accent)); }
.gallery-results { position: relative; overflow-anchor: none; }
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
.gallery-feedback { padding: 0.85rem; text-align: center; }
.gallery-feedback a { color: inherit; }
.layout-toggle {
  position: fixed;
  z-index: 980;
  left: max(1.375rem, env(safe-area-inset-left));
  bottom: calc(var(--safe-bottom) + 2.625rem);
  display: grid;
  place-items: center;
  width: 2.75rem;
  height: 2.75rem;
  border: 0;
  border-radius: 50%;
  background: hsl(var(--compl) / 88%);
  backdrop-filter: blur(6px);
  color: hsl(var(--neutral-light));
}
.layout-dismiss { position: fixed; inset: 0; z-index: 970; }
.gallery-panel-enter-active, .gallery-panel-leave-active {
  transition: opacity 220ms var(--gallery-ease), transform 310ms var(--gallery-ease);
  transform-origin: bottom left;
}
.gallery-panel-enter-from, .gallery-panel-leave-to { opacity: 0; transform: translateY(1.1rem) scale(0.94); }
@media (max-width: 1024px) {
  .gallery-settings {
    position: fixed;
    z-index: 980;
    left: max(1.375rem, env(safe-area-inset-left));
    bottom: calc(var(--safe-bottom) + 6rem);
    padding: 1rem;
    border-radius: 1.25rem;
    max-width: calc(100vw - 2.75rem);
    background: hsl(var(--compl-dark) / 96%);
    box-shadow: 0 0.75rem 2rem #0008;
  }
}
@media (min-width: 1025px) {
  .gallery {
    display: grid;
    grid-template-columns: minmax(205px, 16rem) minmax(0, 1fr);
    gap: 1.05rem;
    padding-inline: 1rem;
    --tile-radius: 0.5rem;
  }
  .gallery-settings {
    position: sticky;
    align-self: start;
    top: calc(var(--header-height) + 0.5rem);
    max-height: calc(100dvh - var(--header-height) - 1rem);
    overflow: auto;
    padding: 0.9rem;
    border-radius: 1.1rem;
    background: hsl(var(--compl-dark));
  }
  .gallery-settings :deep(.search-title) { text-align: start; font-size: 1.55rem; }
  .gallery-settings :deep(.search-sections) {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 0.15rem;
  }
  .gallery-settings :deep(.search-sections button) {
    justify-content: center;
    padding-inline: 0.15rem;
    gap: 0.2rem;
    white-space: nowrap;
  }
}
@media (prefers-reduced-motion: reduce) {
  .gallery-panel-enter-active, .gallery-panel-leave-active { transition: none; }
}
</style>
