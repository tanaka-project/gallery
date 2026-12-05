<script setup lang="ts">
import { ref, watch } from 'vue'
import { useAuthStore } from '@/stores/auth'
import { useUiStore } from '@/stores/ui'
import { loadActivity, searchKey, searchLabel, searchLink, type SavedSearch } from '@/modules/activity'
import { resolveBoard } from '@/modules/boards'
import { parseTagQuery, searchFilters } from '@/modules/searchQuery'

interface Pin {
  search: SavedSearch
  previews: { id: number; src: string }[]
  state: 'loading' | 'ready' | 'failed'
}

const previewCount = 6
const auth = useAuthStore()
const uiState = useUiStore()
const pins = ref<Pin[]>([])
const status = ref<'loading' | 'ready' | 'failed'>('loading')

async function loadPreviews(pin: Pin) {
  const board = resolveBoard(pin.search.board)
  if (!board) {
    pin.state = 'failed'
    return
  }
  try {
    const posts = await board.searchPosts(parseTagQuery(pin.search.tags), searchFilters({ ...pin.search }), 1, previewCount)
    pin.previews = posts.flatMap((post) => post.files.preview ? [{ id: post.id, src: post.files.preview }] : [])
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
    pins.value = activity.pinned.map((search) => known.get(searchKey(search)) ?? { search, previews: [], state: 'loading' })
    status.value = 'ready'
    for (const pin of pins.value) if (pin.state !== 'ready') void loadPreviews(pin)
  } catch {
    if (current && !pins.value.length) status.value = 'failed'
  }
}, { immediate: true })
</script>

<template>
  <p v-if="status === 'loading'" class="pins-note" role="status">Loading pins…</p>
  <p v-else-if="status === 'failed'" class="pins-note" role="alert">Pins could not be loaded.</p>
  <p v-else-if="!pins.length" class="pins-note">
    Pin a search from the gallery layout menu and it will wait for you here.
  </p>
  <ul v-else class="pin-list">
    <li v-for="pin in pins" :key="searchKey(pin.search)">
      <RouterLink class="pin-card" :to="searchLink(pin.search)" @click="uiState.close">
        <span class="pin-title">{{ searchLabel(pin.search) }}</span>
        <span class="pin-strip" aria-hidden="true">
          <template v-if="pin.previews.length">
            <img v-for="preview in pin.previews" :key="preview.id" :src="preview.src" alt="" loading="lazy" referrerpolicy="strict-origin">
          </template>
          <template v-else>
            <span v-for="n in 3" :key="n" class="pin-placeholder" :class="{ pulse: pin.state === 'loading' }" />
          </template>
        </span>
      </RouterLink>
    </li>
  </ul>
</template>

<style scoped>
.pins-note {
  margin: 0 auto;
  max-width: 20rem;
  color: hsl(var(--text-muted));
  font-size: 0.9rem;
}

.pin-list {
  display: grid;
  gap: 1rem;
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
  gap: 0.75rem;
  padding: 1rem 0 1rem 1.25rem;
  border-radius: var(--radius-m);
  background: hsl(var(--compl-background));
  color: hsl(var(--neutral-light));
  text-decoration: none;
  transition: background-color 150ms;
}

.pin-card:hover {
  background: hsl(var(--surface-sunken));
}

.pin-title {
  padding-inline-end: 1.25rem;
  overflow: hidden;
  font-size: 1.05rem;
  font-weight: 700;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.pin-strip {
  display: flex;
  gap: 0.9rem;
  overflow: hidden;
  padding-inline-end: 1.25rem;
  mask-image: linear-gradient(to right, #000 80%, transparent);
}

.pin-strip img,
.pin-placeholder {
  flex: none;
  width: 6.25rem;
  height: 6.25rem;
  object-fit: cover;
  background: hsl(var(--surface));
}

.pulse {
  animation: pin-pulse 1.2s ease-in-out infinite alternate;
}

@keyframes pin-pulse {
  to { opacity: 0.45; }
}

@media (prefers-reduced-motion: reduce) {
  .pulse { animation: none; }
}
</style>
