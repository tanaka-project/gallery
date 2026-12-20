<script setup lang="ts">
import { mediaReferrer } from '@/modules/preferences'
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { Mode, useUiStore } from '@/stores/ui'
import { loadActivity, searchKey, searchLabel, searchLink, setPinned, type SavedSearch } from '@/modules/activity'
import { announce, ariaKeys, useShortcuts } from '@/modules/shortcuts'
import { boardLabel, postBoard, postLink, resolveBoard } from '@/modules/boards'
import { blurred, thumbnail, thumbnailFallback } from '@/modules/preferences'
import type { Post } from '@/modules/safebooru'
import { vPostPeek } from '@/modules/postPeekLink'
import { parseTagQuery, searchFilters } from '@/modules/searchQuery'
import ContextMenu from '@/components/contextMenu.vue'

interface Pin {
  search: SavedSearch
  posts: Post[]
  state: 'loading' | 'ready' | 'failed'
}

const previewCount = 12
const router = useRouter()
const auth = useAuthStore()
const uiState = useUiStore()
const pins = ref<Pin[]>([])
const status = ref<'loading' | 'ready' | 'failed'>('loading')

const pinMenu = ref<InstanceType<typeof ContextMenu>>()
const menuPin = ref<Pin>()
const menuPinHref = computed(() => (menuPin.value ? router.resolve(searchLink(menuPin.value.search)).href : ''))

function openPinMenu(event: MouseEvent, pin: Pin) {
  if (!pinMenu.value?.open(event)) return
  menuPin.value = pin
}

function editPinnedSearch(pin: Pin) {
  uiState.searchDraft = pin.search
  uiState.mode = Mode.Search
}

async function copyPinLink() {
  if (!menuPinHref.value) return
  try {
    await navigator.clipboard.writeText(new URL(menuPinHref.value, location.origin).href)
    announce('Link copied')
  } catch {
    announce('Could not copy to clipboard.')
  }
}

async function loadPreviews(pin: Pin) {
  const board = resolveBoard(pin.search.board)
  if (!board) {
    pin.state = 'failed'
    return
  }
  try {
    const posts = await board.searchPosts(parseTagQuery(pin.search.tags), searchFilters({ ...pin.search }), 1, previewCount)
    pin.posts = posts.filter((post) => post.files.preview || post.files.sample)
    pin.state = 'ready'
  } catch {
    pin.state = 'failed'
  }
}

// Reload when the panel opens so a search pinned from the gallery shows up right away.
watch([() => auth.user?.id, () => uiState.isOpen], async ([id, open], previous, onCleanup) => {
  if (id === undefined) return
  if (previous && previous[0] === id && !open) return
  let current = true
  onCleanup(() => { current = false })
  if (!pins.value.length) status.value = 'loading'
  try {
    const activity = await loadActivity()
    if (!current) return
    const known = new Map(pins.value.map((pin) => [searchKey(pin.search), pin]))
    pins.value = activity.pinned.map((search) => known.get(searchKey(search)) ?? { search, posts: [], state: 'loading' })
    status.value = 'ready'
    for (const pin of pins.value) if (pin.state !== 'ready') void loadPreviews(pin)
  } catch {
    if (current && !pins.value.length) status.value = 'failed'
  }
}, { immediate: true })

const pinList = ref<HTMLElement>()
useShortcuts({
  'pins-unpin': {
    when: () => Boolean(pinList.value?.contains(document.activeElement) && document.activeElement?.matches('.pin-header')),
    run: () => {
      const links = pinList.value?.querySelectorAll('.pin-header')
      const index = Array.from(links ?? []).findIndex(link => link === document.activeElement)
      if (pins.value[index]) return unpin(pins.value[index], index)
    }
  }
})

async function unpin(pin: Pin, position: number) {
  try {
    await setPinned(pin.search, false, auth.csrfToken)
    pins.value = pins.value.filter((item) => item !== pin)
    announce(`Unpinned ${searchLabel(pin.search)}`)
    setTimeout(() => {
      const rest = pinList.value?.querySelectorAll<HTMLElement>('.pin-header')
      if (!rest) return
      rest[Math.min(position, rest.length - 1)]?.focus()
    }, 30)
  } catch (reason) {
    announce(reason instanceof Error ? reason.message : 'Could not unpin the search.')
  }
}
</script>

<template>
  <p v-if="status === 'loading'" class="loading-state" role="status"><Loader /> Loading pins…</p>
  <p v-else-if="status === 'failed'" class="pins-note" role="alert">Pins could not be loaded.</p>
  <p v-else-if="!pins.length" class="pins-note">Pin a search and Tanaka will keep it here!</p>
  <ul v-else ref="pinList" class="pin-list">
    <li v-for="pin in pins" :key="searchKey(pin.search)" class="pin-card">
      <RouterLink class="nav-link pin-header" :to="searchLink(pin.search)" :aria-keyshortcuts="ariaKeys('pins-unpin')" @click="uiState.close" @contextmenu="openPinMenu($event, pin)">
        <span class="pin-title">{{ searchLabel(pin.search) }}</span>
        <span class="pin-board">{{ pin.search.board === 'all' ? 'All boards' : boardLabel(pin.search.board) }}</span>
      </RouterLink>
      <ul v-if="pin.posts.length" class="pin-strip" :aria-label="`Newest posts for ${searchLabel(pin.search)}`">
        <li v-for="post in pin.posts" :key="`${postBoard(post) ?? pin.search.board}:${post.id}`">
          <RouterLink v-post-peek="{ board: postBoard(post) ?? pin.search.board, id: post.id, post, labelBoard: pin.search.board === 'all' }" :to="postLink(postBoard(post) ?? pin.search.board, post.id)" :aria-label="`Post #${post.id}`" @click="uiState.close">
            <img
              :src="thumbnail(post)"
              :class="{ blurred: blurred(post) }"
              alt=""
              loading="lazy"
              :referrerpolicy="mediaReferrer(thumbnail(post))"
              @error="thumbnailFallback(post)($event)"
            >
          </RouterLink>
        </li>
      </ul>
      <p v-else-if="pin.state === 'ready'" class="pin-empty">No posts match this search right now.</p>
      <p v-else-if="pin.state === 'failed'" class="pin-empty">Previews are unavailable.</p>
      <span v-else class="pin-loading" role="status" aria-label="Loading previews"><Loader /></span>
    </li>
  </ul>

  <ContextMenu ref="pinMenu" :label="menuPin ? searchLabel(menuPin.search) : 'Pinned search actions'">
    <template v-if="menuPin">
      <p class="pop-menu-label list-meta" aria-hidden="true">{{ searchLabel(menuPin.search) }}</p>
      <a
        :href="menuPinHref"
        target="_blank"
        rel="noopener noreferrer"
        class="list-row pop-menu-item"
        role="menuitem"
      >
        <svg class="ctx-glyph" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M14 4h6v6M10 14 20 4M18 13v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h5" />
        </svg>
        Open in new tab
      </a>
      <button type="button" class="list-row pop-menu-item" role="menuitem" @click="editPinnedSearch(menuPin)">
        <svg class="ctx-glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="m4 16 12-12a2.8 2.8 0 0 1 4 4L8 20l-5 1Z M14 6l4 4" /></svg>
        Edit search
      </button>
      <button type="button" class="list-row pop-menu-item" role="menuitem" @click="copyPinLink">
        <svg class="ctx-glyph" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M10 14a4 4 0 0 0 5.7 0l2.8-2.8a4 4 0 0 0-5.7-5.7L11 7.2M14 10a4 4 0 0 0-5.7 0l-2.8 2.8a4 4 0 0 0 5.7 5.7l1.7-1.7" />
        </svg>
        Copy link
      </button>
      <button type="button" class="list-row pop-menu-item danger" role="menuitem" @click="unpin(menuPin, pins.indexOf(menuPin))">
        <svg class="ctx-glyph" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 17v5M9 3h6l-1 6 4 4v2H6v-2l4-4-1-6Z" />
        </svg>
        Unpin from Home
      </button>
    </template>
  </ContextMenu>
</template>

<style scoped>
.pins-note {
  margin: 0 auto;
  max-width: 20rem;
  color: hsl(var(--text-muted));
  font-size: var(--type-body);
}

.pin-list {
  display: grid;
  gap: var(--space-4);
  margin: 0;
  padding: 0;
  list-style: none;
  text-align: start;
}

.pin-list > li {
  min-width: 0;
}

.pin-card {
  display: grid;
  min-width: 0;
  gap: var(--space-2);
  padding-block: 0.35rem 0.9rem;
  border-radius: var(--radius-m);
  background: hsl(var(--surface));
  color: hsl(var(--neutral-light));
}

.pin-header {
  display: grid;
  /* Lines of one item: the leading spaces them, not a gap */
  margin-inline: 0.4rem;
  padding: 0.55rem 0.85rem;
  border-radius: var(--radius-s);
}

.pin-title {
  overflow: hidden;
  font-size: var(--type-heading);
  font-weight: 700;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.pin-board {
  color: hsl(var(--text-muted));
  font-size: var(--type-meta);
}

.pin-strip {
  display: flex;
  gap: var(--space-2);
  margin: 0;
  padding: 0 1.25rem;
  list-style: none;
  overflow-x: auto;
  overscroll-behavior-x: contain;
  scroll-snap-type: x proximity;
  scroll-padding-inline: 1.25rem;
  scrollbar-width: none;
}

.pin-strip::-webkit-scrollbar {
  display: none;
}

.pin-strip li {
  flex: none;
  scroll-snap-align: start;
}

.pin-strip a {
  display: block;
  overflow: hidden;
  border-radius: var(--radius-s);
}

.pin-strip img {
  display: block;
  flex: none;
  width: 6.25rem;
  height: 6.25rem;
  object-fit: cover;
  background: hsl(var(--surface));
  transition: transform var(--dur-snap), filter var(--dur-snap);
}

.pin-strip a:hover img {
  transform: scale(1.04);
}

.pin-loading {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 6.25rem;
  color: hsl(var(--primary-light));
}

/* Drawn larger so the blur's transparent edge falls outside the rounded crop. */
.pin-strip .blurred {
  filter: blur(10px);
  transform: scale(1.2);
  /* Blurring again starts at once and settles slowly. */
  transition-duration: 720ms, 420ms;
  transition-timing-function: cubic-bezier(0.16, 1, 0.3, 1), var(--ease-out-soft);
}

.pin-strip a:hover .blurred,
.pin-strip a:focus-visible .blurred {
  filter: none;
  transform: scale(1.04);
  transition-duration: var(--dur-snap);
  transition-timing-function: ease;
  transition-delay: 520ms;
}

.pin-empty {
  margin: 0;
  padding-inline: 1.25rem;
  color: hsl(var(--text-muted));
  font-size: var(--type-meta);
}

</style>
