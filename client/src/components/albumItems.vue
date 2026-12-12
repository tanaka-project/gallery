<script setup lang="ts">
import { computed, nextTick, ref, shallowRef, watch } from 'vue'
import { useRoute } from 'vue-router'
import { albumBoardName, albumItemKey, fetchPosts, type AlbumItem } from '@/modules/albums'
import { useGalleryLayout, type GalleryEntry } from '@/modules/galleryLayout'
import { galleryHandoff } from '@/modules/galleryNavigation'
import type { Post } from '@/modules/safebooru'

const props = defineProps<{ items: AlbumItem[]; editable?: boolean; busy?: boolean; empty?: string }>()
const emit = defineEmits<{ (event: 'remove', item: AlbumItem): void }>()
const route = useRoute()
const { size, square, gap } = useGalleryLayout()
const batch = 60

// Posts load a batch at a time as the grid nears its end. A post that could
// not be read is null until the next retry. One its board no longer has is
// null as well, but retrying cannot bring it back, so it is also in `gone`.
const posts = shallowRef<Record<string, Post | null>>({})
const gone = shallowRef(new Set<string>())
const limit = ref(batch)
const loading = ref(false)
const generation = ref(0)

const shown = computed(() => props.items.slice(0, limit.value))
const entries = computed<GalleryEntry[]>(() => shown.value.flatMap((item) => {
  const post = posts.value[albumItemKey(item)]
  return post ? [{ post, page: 1, board: item.board }] : []
}))
const unavailable = computed(() => shown.value.filter((item) => posts.value[albumItemKey(item)] === null && !gone.value.has(albumItemKey(item))))
const removed = computed(() => shown.value.filter((item) => gone.value.has(albumItemKey(item))))
const settled = computed(() => shown.value.every((item) => posts.value[albumItemKey(item)] !== undefined))

// Returning from a post opened here scrolls back to it once its batch loads.
const handoff = galleryHandoff.value
let returning = handoff?.returnTo === route.fullPath ? handoff : undefined
if (returning) {
  const index = props.items.findIndex((item) => item.board === returning?.board && item.postId === returning.post.id)
  if (index >= 0) limit.value = Math.max(batch, Math.ceil((index + 1) / batch) * batch)
  else returning = undefined
}

watch([shown, generation], async ([visible], _, onCleanup) => {
  let current = true
  onCleanup(() => { current = false })
  const missing = visible.filter((item) => posts.value[albumItemKey(item)] === undefined)
  if (!missing.length) {
    loading.value = false
    return
  }
  loading.value = true
  const before = entries.value.length
  const result = await fetchPosts(missing).catch(() => ({ posts: {} as Record<string, Post>, gone: [] as string[] }))
  if (!current) return
  const next = { ...posts.value }
  for (const item of missing) next[albumItemKey(item)] = result.posts[albumItemKey(item)] ?? null
  posts.value = next
  gone.value = new Set([...gone.value, ...result.gone])
  loading.value = false
  // A batch that added nothing to the grid would not move it, so read on.
  if (entries.value.length === before) more()
  if (returning) {
    const target = returning
    returning = undefined
    await nextTick()
    requestAnimationFrame(() => {
      window.scrollTo(0, target.scrollTop)
      window.dispatchEvent(new Event('tanaka-gallery-restored'))
    })
  }
}, { immediate: true })

function more() {
  if (settled.value && limit.value < props.items.length) limit.value += batch
}

function retry() {
  const next = { ...posts.value }
  for (const item of unavailable.value) delete next[albumItemKey(item)]
  posts.value = next
  generation.value++
}

function itemOf(entry: GalleryEntry) {
  return { board: entry.board ?? '', postId: entry.post.id }
}
</script>

<template>
  <div class="album-items">
    <div v-if="!items.length" class="empty-state">
      <Icon name="page-posts" thickness="1.5" />
      <h2>{{ empty ?? 'This album is empty' }}</h2>
    </div>
    <p v-if="unavailable.length && !loading" class="notice" role="status">
      {{ unavailable.length === 1 ? 'One post' : `${unavailable.length} posts` }} could not be loaded.
      <button type="button" class="button button-small" @click="retry">Try again</button>
    </p>
    <p v-if="removed.length && !loading" class="notice" role="status">
      {{ removed.length === 1 ? 'One post is' : `${removed.length} posts are` }} no longer available on {{ removed.length === 1 ? 'its board' : 'their boards' }}.
    </p>
    <PostList
      v-if="entries.length"
      v-model:size="size"
      v-model:square="square"
      :entries="entries"
      :gap="gap"
      label="Album posts"
      :complete="settled && limit >= items.length"
      @more="more"
    >
      <template v-if="editable" #overlay="{ entry }">
        <button
          type="button"
          class="button glass button-icon button-small remove-item"
          :disabled="busy"
          :aria-label="`Remove ${albumBoardName(entry.board ?? '')} #${entry.post.id} from album`"
          data-tip="Remove from album"
          @click="emit('remove', itemOf(entry))"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
        </button>
      </template>
    </PostList>
    <p v-if="loading" class="loading-state" :class="{ 'loading-state-initial': !entries.length }" role="status">
      <Loader />
      {{ entries.length ? 'Loading more posts…' : 'Loading posts…' }}
    </p>
  </div>
</template>

<style scoped>
.album-items {
  display: grid;
  gap: 1rem;
  --tile-radius: var(--radius-s);
  --tile-frame: inset 0 0 0 1px hsl(0deg 0% 100% / 9%);
  --tile-lift: -4px;
  --tile-lift-scale: 1.75;
  --tile-lift-shadow: hsl(226deg 40% 3% / 85%);
}

.remove-item {
  position: absolute;
  top: 0.35rem;
  right: 0.35rem;
  color: hsl(var(--primary-text));
}

.remove-item::before {
  content: '';
  position: absolute;
  inset: -0.4rem;
}

.remove-item svg {
  width: 1rem;
  height: 1rem;
  fill: none;
  stroke: currentColor;
  stroke-width: 2.5;
  stroke-linecap: round;
}
</style>
