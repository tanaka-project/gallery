<script setup lang="ts">
import { mediaReferrer } from '@/modules/preferences'
import { computed, ref, watch } from 'vue'
import { albumBoardName, albumItemKey, albumPostLink, albumPreviews, type AlbumItem } from '@/modules/albums'
import { blurred } from '@/modules/preferences'
import type { Post } from '@/modules/safebooru'

const props = defineProps<{ items: AlbumItem[]; editable?: boolean; busy?: boolean; empty?: string }>()
const emit = defineEmits<{ (event: 'remove', item: AlbumItem): void }>()
const pageSize = 30
const page = ref(1)
const pages = computed(() => Math.max(1, Math.ceil(props.items.length / pageSize)))
const items = computed(() => props.items.slice((page.value - 1) * pageSize, page.value * pageSize))
const previews = ref<Record<string, string>>({})
const posts = ref<Record<string, Post>>({})
const loading = ref(false)
const failed = ref(false)
const retry = ref(0)

watch(pages, (count) => { page.value = Math.min(page.value, count) })

watch([items, retry], async ([visible], _, onCleanup) => {
  let current = true
  onCleanup(() => { current = false })
  previews.value = {}
  loading.value = visible.length > 0
  failed.value = false
  const result = await albumPreviews(visible)
  if (!current) return
  previews.value = result.previews
  posts.value = result.posts
  loading.value = false
  failed.value = result.failed
}, { immediate: true })

function previewFailed(item: AlbumItem) {
  delete previews.value[albumItemKey(item)]
}
</script>

<template>
  <div class="album-items">
    <div v-if="!items.length" class="empty-state">
      <Icon name="page-posts" thickness="1.5" />
      <h2>{{ empty ?? 'This album is empty' }}</h2>
      <p v-if="!empty">Use “Add to Album” on a post to collect it here.</p>
    </div>
    <p v-if="failed" class="notice" role="status">
      Some previews could not be loaded.
      <button type="button" class="button button-small" @click="retry++">Retry previews</button>
    </p>
    <ul class="album-grid">
      <li v-for="item in items" :key="albumItemKey(item)" class="album-entry">
        <RouterLink class="album-item" :to="albumPostLink(item)" :aria-label="`${albumBoardName(item.board)} #${item.postId}`">
          <img
            v-if="previews[albumItemKey(item)]"
            :src="previews[albumItemKey(item)]"
            :class="{ blurred: posts[albumItemKey(item)] && blurred(posts[albumItemKey(item)]) }"
            alt=""
            loading="lazy"
            :referrerpolicy="mediaReferrer(previews[albumItemKey(item)])"
            @error="previewFailed(item)"
          >
          <span v-else class="album-placeholder" :class="{ pulse: loading }">
            {{ loading ? '' : `#${item.postId}` }}
          </span>
        </RouterLink>
        <button
          v-if="editable"
          type="button"
          class="remove-item"
          :disabled="busy"
          :aria-label="`Remove ${albumBoardName(item.board)} #${item.postId} from album`"
          title="Remove from album"
          @click="emit('remove', item)"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
        </button>
      </li>
    </ul>
    <nav v-if="pages > 1" class="album-pages" aria-label="Album pages">
      <button type="button" class="button button-small" :disabled="page === 1" @click="page--">Previous</button>
      <span>{{ page }} / {{ pages }}</span>
      <button type="button" class="button button-small" :disabled="page === pages" @click="page++">Next</button>
    </nav>
  </div>
</template>

<style scoped>
.album-items {
  display: grid;
  gap: 1rem;
}

.album-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 6.5rem), 1fr));
  gap: 0.5rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

@media (min-width: 1025px) {
  .album-grid {
    grid-template-columns: repeat(auto-fill, minmax(11rem, 1fr));
    gap: 0.75rem;
  }
}

.album-entry {
  position: relative;
}

.album-item {
  display: grid;
  place-items: center;
  aspect-ratio: 1;
  overflow: hidden;
  border-radius: var(--radius-s);
  background: hsl(var(--surface));
  color: hsl(var(--text-muted));
  font-size: 0.8rem;
  text-decoration: none;
}

.album-item img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform 250ms var(--gallery-ease);
}

.album-item:hover img {
  transform: scale(1.04);
}

.album-placeholder {
  display: grid;
  place-items: center;
  width: 100%;
  height: 100%;
}

.remove-item {
  position: absolute;
  top: 0.35rem;
  right: 0.35rem;
  display: grid;
  place-items: center;
  width: 2rem;
  height: 2rem;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: hsl(var(--compl-background) / 75%);
  backdrop-filter: blur(6px);
  color: hsl(var(--neutral-light));
}

.remove-item::before {
  content: '';
  position: absolute;
  inset: -0.4rem;
}

.remove-item:hover {
  background: hsl(var(--primary-dark));
}

.remove-item svg {
  width: 1rem;
  height: 1rem;
  fill: none;
  stroke: currentColor;
  stroke-width: 2.5;
  stroke-linecap: round;
}

.album-pages {
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 1rem;
  color: hsl(var(--text-muted));
  font-size: 0.9rem;
}

.pulse {
  animation: album-pulse 1.2s ease-in-out infinite alternate;
}

@keyframes album-pulse {
  to { opacity: 0.5; }
}

@media (prefers-reduced-motion: reduce) {
  .pulse { animation: none; }
  .album-item img { transition: none; }
}

.blurred {
  filter: blur(12px);
  transition: filter 200ms;
}

.album-item:hover .blurred,
.album-item:focus-visible .blurred {
  filter: none;
}
</style>
