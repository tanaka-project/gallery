<script setup lang="ts">
import { computed, nextTick, ref, shallowRef, watch } from 'vue'
import { useRoute } from 'vue-router'
import { albumBoardName, albumItemKey, fetchPosts, type AlbumItem } from '@/modules/albums'
import { useGalleryLayout, type GalleryEntry } from '@/modules/galleryLayout'
import { galleryHandoff } from '@/modules/galleryNavigation'
import type { Post } from '@/modules/safebooru'

const props = defineProps<{
  items: AlbumItem[]
  shareToken?: string
  editing?: boolean
  selected?: Set<string>
  busy?: boolean
  empty?: string
  canSelect?: (item: AlbumItem) => boolean
}>()
const emit = defineEmits<{ toggle: [key: string]; remove: [key: string] }>()
const route = useRoute()
const signIn = computed(() => ({ name: 'signin', query: { redirect: route.fullPath } }))
const { size, square, gap } = useGalleryLayout()
const batch = 60

// Posts load a batch at a time as the grid nears its end. A post that could
// not be read is null until the next retry. One its board no longer has is
// null as well, but retrying cannot bring it back, so it is also in `gone`.
const posts = shallowRef<Record<string, Post | null>>({})
const gone = shallowRef(new Set<string>())
const signInRequired = ref(false)
const failedBoards = ref<string[]>([])
const limit = ref(batch)
const loading = ref(false)
const generation = ref(0)

const shown = computed(() => props.items.slice(0, limit.value))
const entries = computed<GalleryEntry[]>(() => shown.value.flatMap((item) => {
  const post = posts.value[albumItemKey(item)]
  return post ? [{ post, page: 1, board: item.board }] : []
}))
const unavailable = computed(() => shown.value.filter((item) => posts.value[albumItemKey(item)] === null && !gone.value.has(albumItemKey(item))))
const failedBoardSuffix = computed(() => {
  const names = [...new Set(unavailable.value.map((item) => item.board))]
    .filter((key) => !failedBoards.value.length || failedBoards.value.includes(key))
    .map(albumBoardName)
  if (names.length === 1) return ` from ${names[0]}`
  if (names.length === 2) return ` from ${names[0]} and ${names[1]}`
  return ''
})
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
  const result = await fetchPosts(missing, 'foreground', props.shareToken).catch(() => ({
    posts: {} as Record<string, Post>,
    gone: [] as string[],
    signInRequired: false,
    failedBoards: [] as string[]
  }))
  if (!current) return
  const next = { ...posts.value }
  for (const item of missing) next[albumItemKey(item)] = result.posts[albumItemKey(item)] ?? null
  posts.value = next
  gone.value = new Set([...gone.value, ...result.gone])
  if (result.signInRequired) signInRequired.value = true
  if (result.failedBoards.length) failedBoards.value = [...new Set([...failedBoards.value, ...result.failedBoards])]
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
  signInRequired.value = false
  failedBoards.value = []
  generation.value++
}

function keyOf(entry: GalleryEntry) {
  return albumItemKey({ board: entry.board ?? '', postId: entry.post.id })
}

const itemByKey = computed(() => new Map(props.items.map((item) => [albumItemKey(item), item] as const)))
function albumRemoval(key: string) {
  return selectable(key) ? () => emit('remove', key) : undefined
}

function selectable(key: string) {
  if (!props.canSelect) return true
  const item = itemByKey.value.get(key)
  return item ? props.canSelect(item) : false
}

/** What an edit can choose: the selectable tiles shown, and selectable posts their boards lost. */
const choosable = computed(() => [
  ...entries.value.map(keyOf).filter(selectable),
  ...removed.value.map(albumItemKey).filter(selectable)
])
defineExpose({ choosable })
</script>

<template>
  <div class="album-items">
    <div v-if="!items.length" class="empty-state">
      <Icon name="page-posts" thickness="1.5" />
      <h2>{{ empty ?? 'This album is empty' }}</h2>
      <slot name="empty" />
    </div>
    <p v-if="unavailable.length && !loading" class="notice" role="status">
      <template v-if="signInRequired">
        {{ unavailable.length === 1 ? 'One post' : `${unavailable.length} posts` }}{{ failedBoardSuffix }} can only be read after signing in.
        <RouterLink :to="signIn" class="button button-m">Sign in</RouterLink>
      </template>
      <template v-else>
        {{ unavailable.length === 1 ? 'One post' : `${unavailable.length} posts` }}{{ failedBoardSuffix }} could not be loaded.
        <button type="button" class="button button-m" @click="retry">Try again</button>
      </template>
    </p>
    <p v-if="removed.length && !loading && !editing" class="notice" role="status">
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
      :selecting="editing"
      :remove-from-album="canSelect && !busy && !editing ? albumRemoval : undefined"
      @more="more"
    >
      <template v-if="editing" #overlay="{ entry }">
        <label v-if="selectable(keyOf(entry))" class="check select-post">
          <input type="checkbox" :disabled="busy" :checked="selected?.has(keyOf(entry))"
            :aria-label="`Select ${albumBoardName(entry.board ?? '')} post ${entry.post.id}`" @change="emit('toggle', keyOf(entry))">
        </label>
      </template>
    </PostList>
    <ul v-if="editing && removed.some((item) => selectable(albumItemKey(item))) && !loading" class="list" data-spotlight aria-label="Posts no longer on their boards">
      <li v-for="item in removed.filter((row) => selectable(albumItemKey(row)))" :key="albumItemKey(item)" class="list-row">
        <label class="list-main check">
          <input type="checkbox" :checked="selected?.has(albumItemKey(item))" :disabled="busy" @change="emit('toggle', albumItemKey(item))">
          {{ albumBoardName(item.board) }} #{{ item.postId }}
        </label>
      </li>
    </ul>
    <p v-if="loading" class="loading-state" :class="{ 'loading-state-initial': !entries.length }" role="status">
      <Loader />
      {{ entries.length ? 'Loading more posts…' : 'Loading posts…' }}
    </p>
  </div>
</template>

<style scoped>
.album-items {
  display: grid;
  gap: var(--space-4);
}
</style>
