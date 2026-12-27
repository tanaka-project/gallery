<script setup lang="ts">
import { defineAsyncComponent, computed, nextTick, ref, shallowRef, watch } from 'vue'
import { useRoute } from 'vue-router'
import { albumBoardName, albumItemKey, fetchPosts, type AlbumItem } from '@/modules/albums'
import { useGalleryLayout, type GalleryEntry, type GalleryPosition } from '@/modules/galleryLayout'
import { galleryHandoff } from '@/modules/galleryNavigation'
import type { Post } from '@/modules/safebooru'

import type { FavoriteSearch } from '@/modules/favoriteSearch'
import { collectionKey, favoriteAxis, rankAt } from './gallery/collectionAxis'
import { scrubber, showBookmarks, useChapterMount } from './gallery/galleryAppearance'
import { useUiStore } from '@/stores/ui'
import type PostList from './postList.vue'

const mountChapters = useChapterMount()
const Chapters = defineAsyncComponent(() => import('./gallery/Chapters.vue'))
const ui = useUiStore()
const props = defineProps<{
  items: AlbumItem[]
  favorites?: { key: string; search: FavoriteSearch }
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

const start = ref(0)
const grid = ref<InstanceType<typeof PostList>>()
const axis = computed(() => {
  const search = props.favorites?.search
  return search && favoriteAxis(props.items, search.sort === 'oldest',
    !search.tags.length && !search.boards.length && !search.ratings && search.sort !== 'posted')
})
const shown = computed(() => props.items.slice(start.value, limit.value))
const seeking = ref(false)
let loadDirection: 'more' | 'earlier' = 'more'
function windowStart(index: number) {
  return Math.max(0, Math.min(index - batch / 2, props.items.length - batch))
}
async function seek(target: string | GalleryPosition) {
  const scale = axis.value
  if (!scale || loading.value || seeking.value) return
  const list = props.items
  const number = typeof target === 'string'
    ? rankAt(scale, scale.dates ? Date.parse(target) : Number(target))
    : scale.number(target.board ?? '', target.id)
  const item = number && list[number - 1]
  if (!item) return 'Favorite no longer here.'
  const reveal = (entry: AlbumItem, smooth = false) => grid.value?.revealPost(entry.board, entry.postId, typeof target === 'string' ? undefined : target, smooth)
  if (reveal(item, true)) return
  seeking.value = true
  try {
    const from = windowStart(number - 1)
    const slice = list.slice(from, from + batch)
    const result = await fetchPosts(slice)
    if (route.name !== 'favorites') return
    if (list !== props.items) return 'Favorites changed. Try that jump again.'
    const match = result.posts[albumItemKey(item)] ? item
      : typeof target === 'string'
        ? slice.map((entry, i) => ({ entry, dist: Math.abs(from + i - (number - 1)) }))
            .filter(({ entry }) => result.posts[albumItemKey(entry)])
            .sort((a, b) => a.dist - b.dist)[0]?.entry
        : undefined
    if (!match) return 'Favorite unavailable.'
    const next = { ...posts.value }
    for (const entry of slice) next[albumItemKey(entry)] = result.posts[albumItemKey(entry)] ?? null
    posts.value = next
    gone.value = new Set([...gone.value, ...result.gone])
    loadDirection = 'more'
    start.value = from
    limit.value = from + batch
    await nextTick()
    reveal(match)
  } catch {
    return 'Couldn’t load favorites.'
  } finally {
    seeking.value = false
  }
}
function earlier() {
  if (start.value && settled.value && !seeking.value) {
    loadDirection = 'earlier'
    start.value = Math.max(0, start.value - batch)
  }
}
watch(() => props.items, list => {
  if (start.value && start.value >= list.length) {
    start.value = Math.max(0, list.length - batch)
    limit.value = Math.max(batch, list.length)
  }
})
const entries = computed<GalleryEntry[]>(() => shown.value.flatMap((item) => {
  const post = posts.value[albumItemKey(item)]
  return post ? [{ post, page: 1 + Math.ceil(start.value / batch), board: item.board }] : []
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
  if (props.favorites && index >= batch) {
    start.value = windowStart(index)
    limit.value = start.value + batch
  } else if (index >= 0) limit.value = Math.max(batch, Math.ceil((index + 1) / batch) * batch)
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
  if (entries.value.length === before) (loadDirection === 'earlier' ? earlier : more)()
  if (returning) {
    const target = returning
    returning = undefined
    await nextTick()
    requestAnimationFrame(() => {
      if (!current || route.fullPath !== target.returnTo) return
      if (!start.value || !grid.value?.revealPost(target.board, target.post.id)) window.scrollTo(0, target.scrollTop)
      window.dispatchEvent(new Event('tanaka-gallery-restored'))
    })
  }
}, { immediate: true })

function more() {
  if (!seeking.value && settled.value && limit.value < props.items.length) {
    loadDirection = 'more'
    limit.value += batch
  }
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
  <div class="album-items" :class="{ 'chapter-grid': favorites && (scrubber || showBookmarks), 'chapter-bookmarks': favorites && showBookmarks }">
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
    <button v-if="start" type="button" class="button button-m previous" :disabled="loading || seeking" @click="earlier">Load earlier favorites</button>
    <PostList
      v-if="entries.length" ref="grid" :collection="axis" :start="!start" @earlier="earlier"
      :margin-bookmarks="!!favorites && showBookmarks"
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
      <template v-if="favorites && mountChapters && axis" #markers="layout">
        <Chapters v-bind="layout" :query="collectionKey('favorites', favorites.key)" :terms="favorites.search.tags" board=""
          :collection="axis" :hidden="ui.isOpen" :busy="loading || seeking" :restore-mark="seek" :seek="seek"
          :complete="!start && settled && limit >= items.length" />
      </template>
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
.previous { justify-self: center; }
.album-items {
  display: grid;
  gap: var(--space-4);
}
</style>
