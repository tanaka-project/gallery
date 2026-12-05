<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { albumBoardName, albumItemKey, albumPostLink, albumPreviews, type AlbumItem } from '@/modules/albums'

const props = defineProps<{ items: AlbumItem[]; editable?: boolean; busy?: boolean; empty?: string }>()
const emit = defineEmits<{ (event: 'remove', item: AlbumItem): void }>()
const pageSize = 30
const page = ref(1)
const pages = computed(() => Math.max(1, Math.ceil(props.items.length / pageSize)))
const items = computed(() => props.items.slice((page.value - 1) * pageSize, page.value * pageSize))
const previews = ref<Record<string, string>>({})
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
  loading.value = false
  failed.value = result.failed
}, { immediate: true })

function previewFailed(item: AlbumItem) {
  delete previews.value[albumItemKey(item)]
}
</script>

<template>
  <div>
    <p v-if="!items.length">{{ empty ?? 'This album is empty.' }}</p>
    <p v-if="failed" role="status">
      Some previews could not be loaded.
      <button type="button" @click="retry++">Retry previews</button>
    </p>
    <ul class="album-grid">
      <li v-for="item in items" :key="albumItemKey(item)">
        <RouterLink class="album-item" :to="albumPostLink(item)">
          <div class="album-preview">
            <img
              v-if="previews[albumItemKey(item)]"
              :src="previews[albumItemKey(item)]"
              alt=""
              loading="lazy"
              referrerpolicy="no-referrer"
              @error="previewFailed(item)"
            >
            <span v-else>{{ loading ? 'Loading preview…' : 'Preview unavailable' }}</span>
          </div>
          <span>{{ albumBoardName(item.board) }} #{{ item.postId }}</span>
        </RouterLink>
        <button
          v-if="editable"
          type="button"
          :disabled="busy"
          :aria-label="`Remove ${albumBoardName(item.board)} #${item.postId}`"
          @click="emit('remove', item)"
        >
          Remove from album
        </button>
      </li>
    </ul>
    <nav v-if="pages > 1" class="album-pages" aria-label="Album pages">
      <button type="button" :disabled="page === 1" @click="page--">Previous</button>
      <span>{{ page }} / {{ pages }}</span>
      <button type="button" :disabled="page === pages" @click="page++">Next</button>
    </nav>
  </div>
</template>

<style scoped>
.album-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 12rem), 1fr));
  gap: 1rem;
  padding: 0;
  list-style: none;
}

.album-item {
  display: block;
  color: inherit;
}

.album-preview {
  display: grid;
  place-items: center;
  aspect-ratio: 1;
  overflow: hidden;
  border-radius: 0.75rem;
  background: hsl(var(--compl-dark));
}

.album-preview img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

li button {
  margin-block-start: 0.5rem;
}

.album-pages {
  display: flex;
  align-items: center;
  gap: 0.75rem;
}
</style>
