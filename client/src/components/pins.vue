<script setup lang="ts">
import { mediaReferrer } from '@/modules/preferences'
import { computed, inject, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { Mode, useUiStore } from '@/stores/ui'
import { boardLabel, searchLabel, searchLink, searchParts, type PinnedSearch } from '@/modules/activity'
import { isFeedEligible } from '@/modules/feedEligibility'
import { usePinnedSearch } from '@/modules/pinnedSearch'
import { useReorder } from '@/modules/reorder'
import { announce, ariaKeys, useShortcuts } from '@/modules/shortcuts'
import { boards, postBoard, postLink, resolveBoard } from '@/modules/boards'
import { blurred, thumbnail, thumbnailFallback } from '@/modules/preferences'
import type { Post } from '@/modules/safebooru'
import { vPostPeek } from '@/modules/postPeekLink'
import { parseRatings, parseTagQuery, searchFilters } from '@/modules/searchQuery'
import { isMobileKey } from '@/types/symbols'
import ContextMenu from '@/components/contextMenu.vue'

interface PreviewSlot {
  posts: Post[]
  state: 'loading' | 'ready' | 'failed'
}

const props = withDefaults(defineProps<{ active?: boolean; showAll?: boolean }>(), { active: true, showAll: false })

const previewPinLimit = 4
const previewCount = 12
const router = useRouter()
const auth = useAuthStore()
const uiState = useUiStore()
const mobile = inject(isMobileKey)
const pinsStore = usePinnedSearch()
const previews = reactive<Record<number, PreviewSlot>>({})
const status = ref<'loading' | 'ready' | 'failed'>('loading')
const moreOpen = ref(false)

const allPins = computed(() => pinsStore.list.value)
const featuredPins = computed(() => allPins.value.slice(0, previewPinLimit))
const overflowCount = computed(() => Math.max(0, allPins.value.length - previewPinLimit))
const visiblePins = computed(() => (props.showAll || moreOpen.value) ? allPins.value : featuredPins.value)

function pinMeta(pin: PinnedSearch) {
  return [boardLabel(pin.board), ...searchParts(pin).details].filter(Boolean).join(' · ')
}

const pinMenu = ref<InstanceType<typeof ContextMenu>>()
const menuPin = ref<PinnedSearch>()
const menuPinIndex = computed(() => (menuPin.value ? allPins.value.findIndex((item) => item.id === menuPin.value?.id) : -1))
const menuPinHref = computed(() => (menuPin.value ? router.resolve(searchLink(menuPin.value)).href : ''))

function openPinMenu(event: MouseEvent, pin: PinnedSearch) {
  if (!pinMenu.value?.open(event)) return
  menuPin.value = pin
}

function editPinnedSearch(pin: PinnedSearch) {
  uiState.searchDraft = pin
  uiState.mode = Mode.Search
}

function pinHref(pin: PinnedSearch) {
  return router.resolve(searchLink(pin)).href
}

async function copyPinLink(pin = menuPin.value) {
  if (!pin) return
  try {
    await navigator.clipboard.writeText(new URL(pinHref(pin), location.origin).href)
    announce('Link copied')
  } catch {
    announce('Could not copy to clipboard.')
  }
}

async function loadPreviews(pin: PinnedSearch) {
  if (!previews[pin.id]) previews[pin.id] = { posts: [], state: 'loading' }
  const slot = previews[pin.id]
  if (slot.state === 'ready') return
  slot.state = 'loading'
  const board = resolveBoard(pin.board)
  if (!board) {
    slot.state = 'failed'
    return
  }
  try {
    const posts = await board.searchPosts(parseTagQuery(pin.tags), searchFilters({ ...pin }), 1, previewCount)
    slot.posts = posts.filter((post) => post.files.preview || post.files.sample)
    slot.state = 'ready'
  } catch {
    slot.state = 'failed'
  }
}

function ensureFeaturedPreviews() {
  for (const pin of featuredPins.value) {
    if (!previews[pin.id] || previews[pin.id].state === 'failed') {
      void loadPreviews(pin)
    }
  }
}

// Reload whenever the pins view becomes active so newly pinned searches show up right away.
watch([() => auth.user?.id, () => props.active], async ([id, active], _, onCleanup) => {
  if (id === undefined || !active) return
  let current = true
  onCleanup(() => { current = false })
  if (allPins.value.length || pinsStore.loaded.value) {
    status.value = 'ready'
    ensureFeaturedPreviews()
  } else {
    status.value = 'loading'
  }
  try {
    await pinsStore.refresh(true)
    if (!current) return
    status.value = 'ready'
    ensureFeaturedPreviews()
  } catch {
    if (current && !allPins.value.length) status.value = 'failed'
  }
}, { immediate: true })

watch([featuredPins, () => boards.value.length], () => {
  if (props.active && status.value === 'ready') ensureFeaturedPreviews()
})

const pinReorder = useReorder((from, to) => {
  void movePin(from, to)
})

async function movePin(from: number, to: number) {
  if (from === to || to < 0 || to >= allPins.value.length) return
  const moved = allPins.value[from]
  await pinsStore.reorder(from, to)
  if (moved) announce(`${searchLabel(moved)}, ${to + 1} of ${allPins.value.length}`)
}

const pinRoot = ref<HTMLElement>()
useShortcuts({
  'pins-unpin': {
    when: () => Boolean(pinRoot.value?.contains(document.activeElement) && document.activeElement?.matches('.pin-header')),
    run: () => {
      const links = pinRoot.value?.querySelectorAll('.pin-header')
      const index = Array.from(links ?? []).findIndex((link) => link === document.activeElement)
      if (allPins.value[index]) return unpin(allPins.value[index], index)
    }
  }
})

async function unpin(pin: PinnedSearch, position: number) {
  const removed = await pinsStore.remove(pin)
  if (!removed) return
  delete previews[pin.id]
  setTimeout(() => {
    const rest = pinRoot.value?.querySelectorAll<HTMLElement>('.pin-header')
    if (!rest?.length) return
    rest[Math.min(position, rest.length - 1)]?.focus()
  }, 30)
}
</script>

<template>
  <p v-if="status === 'loading'" class="loading-state" role="status"><Loader /> Loading pins…</p>
  <p v-else-if="status === 'failed'" class="pins-note" role="alert">Pins could not be loaded.</p>
  <p v-else-if="!allPins.length" class="pins-note">Pin a search and Tanaka will keep it here!</p>
  <div v-else ref="pinRoot" class="pins-body" :class="{ 'pins-all': showAll }">
    <ul :ref="pinReorder.list" class="pin-list" :class="{ dragging: pinReorder.drag.value }">
      <li
        v-for="(pin, index) in visiblePins"
        :key="pin.id"
        class="pin-card"
        :class="{
          'pin-card-compact': index >= previewPinLimit,
          'is-first-compact': index === previewPinLimit,
          lifted: pinReorder.drag.value?.from === index
        }"
        :style="{ translate: '0 ' + (pinReorder.shift(index) || 0) + 'px' }"
        v-bind="visiblePins.length > 1 ? pinReorder.item(index) : {}"
      >
        <div class="pin-head">
          <div class="pin-toprow">
            <RouterLink
              class="nav-link pin-header"
              :to="searchLink(pin)"
              :aria-keyshortcuts="ariaKeys('pins-unpin')"
              @contextmenu="openPinMenu($event, pin)"
            >
              <span class="pin-title">{{ searchLabel(pin) }}</span>
            </RouterLink>
            <PopMenu :label="`${searchLabel(pin)} actions`" :sheet="mobile" align="end">
              <template #trigger="{ id: menuId, open }">
                <button
                  type="button"
                  class="button button-quiet button-s button-icon pin-more"
                  :aria-label="`${searchLabel(pin)} actions`"
                  data-tip="Pin actions"
                  aria-haspopup="menu"
                  :aria-expanded="open"
                  :popovertarget="menuId"
                >
                  <Icon name="ui-ellipsis" />
                </button>
              </template>
              <p v-if="mobile" class="pop-menu-label list-meta" aria-hidden="true">{{ searchLabel(pin) }}</p>
              <a
                :href="pinHref(pin)"
                target="_blank"
                rel="noopener noreferrer"
                class="list-row pop-menu-item"
                role="menuitem"
              >
                <Icon name="ui-external-link" class="ctx-glyph" />
                Open in new tab
              </a>
              <button type="button" class="list-row pop-menu-item" role="menuitem" tabindex="-1" @click="editPinnedSearch(pin)">
                <Icon name="ui-pencil" class="ctx-glyph" />
                Edit search
              </button>
              <button
                v-if="index > 0"
                type="button"
                class="list-row pop-menu-item"
                role="menuitem"
                tabindex="-1"
                @click="movePin(index, 0)"
              >
                <Icon name="ui-arrow-up-down" class="ctx-glyph" />
                Move to top
              </button>
              <button type="button" class="list-row pop-menu-item" role="menuitem" tabindex="-1" @click="copyPinLink(pin)">
                <Icon name="ui-link" class="ctx-glyph" />
                Copy link
              </button>
              <button type="button" class="list-row pop-menu-item danger" role="menuitem" tabindex="-1" @click="unpin(pin, index)">
                <Icon name="ui-pin" class="ctx-glyph" />
                Unpin
              </button>
            </PopMenu>
          </div>
          <div class="pin-subrow">
            <span class="pin-board">
              <span class="pin-board-text">{{ pinMeta(pin) }}</span>
              <span v-if="parseRatings(pin.rating)" class="pin-ratings" aria-hidden="true">
                <Icon v-for="r in parseRatings(pin.rating)" :key="r" :name="`rating-${r}`" class="pin-rating" />
              </span>
            </span>
            <div class="button-group pin-actions">
              <button
                v-if="isFeedEligible(pin)"
                type="button"
                class="button button-quiet button-s button-icon pin-feed-toggle"
                :class="{ 'is-active': pin.inFeed !== false }"
                :aria-pressed="pin.inFeed !== false"
                :aria-label="pin.inFeed !== false ? `Remove ${searchLabel(pin)} from Feed` : `Include ${searchLabel(pin)} in Feed`"
                :data-tip="pin.inFeed !== false ? 'In feed' : 'Not in feed'"
                @click="pinsStore.toggleInFeed(pin)"
              >
                <Icon name="ui-layout" />
              </button>
              <ReorderHandle
                v-if="allPins.length > 1"
                v-bind="visiblePins.length > 1 ? pinReorder.handle(index) : {}"
                size="s"
                :label="searchLabel(pin)"
                @step="movePin(index, index + $event)"
              />
            </div>
          </div>
        </div>
        <template v-if="index < previewPinLimit">
          <ul v-if="previews[pin.id]?.posts.length" class="pin-strip" :aria-label="`Newest posts for ${searchLabel(pin)}`">
            <li v-for="post in previews[pin.id].posts" :key="`${postBoard(post) ?? pin.board}:${post.id}`">
              <RouterLink
                v-post-peek="{ board: postBoard(post) ?? pin.board, id: post.id, post, labelBoard: pin.board === 'all' }"
                :to="postLink(postBoard(post) ?? pin.board, post.id)"
                :aria-label="`Post #${post.id}`"
                @click="uiState.close"
              >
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
          <p v-else-if="previews[pin.id]?.state === 'ready'" class="pin-empty">No posts match this search right now.</p>
          <p v-else-if="previews[pin.id]?.state === 'failed'" class="pin-empty">Previews are unavailable.</p>
          <span v-else class="pin-loading" role="status" aria-label="Loading previews"><Loader /></span>
        </template>
      </li>
    </ul>

    <button
      v-if="!showAll && overflowCount > 0"
      type="button"
      class="pins-more-summary"
      :class="{ 'is-open': moreOpen }"
      :aria-expanded="moreOpen"
      @click="moreOpen = !moreOpen"
    >
      <span>{{ moreOpen ? 'Show fewer pins' : `More pins (${overflowCount})` }}</span>
      <Icon name="ui-chevron-down" class="pins-more-chevron" />
    </button>
  </div>

  <ContextMenu ref="pinMenu" :label="menuPin ? searchLabel(menuPin) : 'Pinned search actions'">
    <template v-if="menuPin">
      <p class="pop-menu-label list-meta" aria-hidden="true">{{ searchLabel(menuPin) }}</p>
      <a
        :href="menuPinHref"
        target="_blank"
        rel="noopener noreferrer"
        class="list-row pop-menu-item"
        role="menuitem"
      >
        <Icon name="ui-external-link" class="ctx-glyph" />
        Open in new tab
      </a>
      <button type="button" class="list-row pop-menu-item" role="menuitem" @click="editPinnedSearch(menuPin)">
        <Icon name="ui-pencil" class="ctx-glyph" />
        Edit search
      </button>
      <button
        v-if="isFeedEligible(menuPin)"
        type="button"
        class="list-row pop-menu-item"
        role="menuitem"
        @click="pinsStore.toggleInFeed(menuPin)"
      >
        <Icon name="ui-layout" class="ctx-glyph" />
        {{ menuPin.inFeed !== false ? 'Remove from Feed' : 'Include in Feed' }}
      </button>
      <button
        v-if="menuPinIndex >= previewPinLimit"
        type="button"
        class="list-row pop-menu-item"
        role="menuitem"
        @click="movePin(menuPinIndex, 0)"
      >
        <Icon name="ui-arrow-up-down" class="ctx-glyph" />
        Move to top
      </button>
      <button type="button" class="list-row pop-menu-item" role="menuitem" @click="copyPinLink()">
        <Icon name="ui-link" class="ctx-glyph" />
        Copy link
      </button>
      <button type="button" class="list-row pop-menu-item danger" role="menuitem" @click="unpin(menuPin, menuPinIndex)">
        <Icon name="ui-pin" class="ctx-glyph" />
        Unpin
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

.pins-body {
  display: grid;
  gap: var(--space-3);
}

.pin-list {
  display: grid;
  position: relative;
  gap: var(--space-3);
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
  position: relative;
  min-width: 0;
  gap: var(--space-2);
  padding-block: 0.35rem 0.75rem;
  border-radius: var(--radius-m);
  background: var(--fill-track);
  color: hsl(var(--neutral-light));
}

.pin-card-compact {
  padding-block: 0.35rem;
}

.pin-card-compact.is-first-compact {
  margin-top: var(--space-1);
}

.dragging .pin-card:not(.lifted) {
  transition: translate var(--dur-glide) var(--ease-out-soft);
}

.pin-card.lifted {
  z-index: 2;
  box-shadow: var(--shadow-float);
}

.pin-head {
  display: grid;
  gap: var(--space-1);
  margin-inline: 0.35rem;
  min-width: 0;
}

.pin-toprow {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  min-width: 0;
}

.pin-header {
  flex: 1;
  min-width: 0;
  display: block;
  padding: 0.4rem 0.55rem;
  border-radius: calc(var(--radius-m) - 0.35rem);
}

.pin-title {
  display: block;
  overflow: hidden;
  font-size: var(--type-heading);
  font-weight: 700;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.pins-all .pin-title,
.pin-card-compact .pin-title {
  font-size: var(--type-control-l);
}

.pin-subrow {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-1);
  padding-inline: 0.55rem 0;
  min-width: 0;
}

.pin-board {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  min-width: 0;
  color: hsl(var(--text-muted));
  font-size: var(--type-meta);
}

.pin-board-text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.pin-ratings {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 0.1rem;
}

.pin-rating {
  width: 0.9em;
  height: 0.9em;
}

.pin-actions {
  flex: none;
}

.pin-feed-toggle {
  color: hsl(var(--text-muted));
  opacity: 0.55;
}

.pin-feed-toggle.is-active {
  color: hsl(var(--link));
  opacity: 1;
}

.pin-strip {
  display: flex;
  gap: var(--space-2);
  margin: 0;
  padding: 0 0.75rem;
  list-style: none;
  overflow-x: auto;
  overscroll-behavior-x: contain;
  scroll-snap-type: x proximity;
  scroll-padding-inline: 0.75rem;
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
  width: 5.5rem;
  height: 5.5rem;
  object-fit: cover;
  background: hsl(var(--surface));
  transition: transform var(--dur-snap), filter var(--dur-snap);
}

.pins-all .pin-strip img {
  width: 4.25rem;
  height: 4.25rem;
}

.pin-strip a:hover img {
  transform: scale(1.04);
}

.pin-loading {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 5.5rem;
  color: hsl(var(--primary-light));
}

.pins-all .pin-loading {
  height: 4.25rem;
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

.pins-more-summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  width: 100%;
  padding: 0.55rem 0.9rem;
  border: 0;
  border-radius: var(--radius-m);
  background: var(--fill-track);
  color: hsl(var(--text-muted));
  font-family: inherit;
  font-size: var(--type-control-m);
  font-weight: 700;
  cursor: pointer;
  user-select: none;
}

.pins-more-summary:hover,
.pins-more-summary:focus-visible {
  color: hsl(var(--neutral-light));
}

.pins-more-chevron {
  width: 1rem;
  height: 1rem;
  transition: transform var(--dur-snap) var(--ease-out-soft);
}

.pins-more-summary.is-open .pins-more-chevron {
  transform: rotate(180deg);
}
</style>
