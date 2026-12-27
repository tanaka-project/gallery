<route>
name: pool
meta:
  title: Pool
  requiresAuth: false
</route>

<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, provide, ref, shallowRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { defaultBoard, ensureBoard, galleryLink, type AnyBoard } from '@/modules/boards'
import { fetchPosts } from '@/modules/albums'
import { useGalleryLayout, type GalleryEntry, type GalleryPosition, useAppearanceControl } from '@/modules/galleryLayout'
import { coverIds, poolMeta, poolTitle } from '@/modules/pools'
import type { PoolSummary, Post } from '@/modules/safebooru'
import { openWikiKey } from '@/types/symbols'
import type TagWiki from '@/components/tagWiki.vue'
import type PostList from '@/components/postList.vue'

import { scrubber, showBookmarks, useChapterMount } from '@/components/gallery/galleryAppearance'
import { collectionKey, type CollectionAxis } from '@/components/gallery/collectionAxis'
import { usePoolReading } from '@/modules/poolReading'
import { useUiStore } from '@/stores/ui'

const mountChapters = useChapterMount()
const Chapters = defineAsyncComponent(() => import('@/components/gallery/Chapters.vue'))
const ui = useUiStore()
defineOptions({ name: 'PoolGallery' })
const route = useRoute()
const router = useRouter()
const { size, square, gap } = useGalleryLayout()
const grid = ref<InstanceType<typeof PostList>>()
const board = shallowRef<AnyBoard>()
const pool = shallowRef<PoolSummary>()
const entries = shallowRef<GalleryEntry[]>([])
const covers = shallowRef<Post[]>([])
const loading = ref(false)
const failed = ref(false)
const complete = ref(false)
const tagWiki = ref<InstanceType<typeof TagWiki>>()
provide(openWikiKey, (title, from) => tagWiki.value?.showTitle(title, from))
const missing = ref(0)
const retry = ref(0)
const batch = 60
const firstPage = ref(1)
let page = 1
const poolKey = computed(() => 'pool:' + board.value?.key + ':' + pool.value?.id)
const numbers = shallowRef(new Map<number, number>())
const count = computed(() => board.value?.family === 'danbooru2' ? pool.value?.postIds.length : pool.value?.postCount)
let poolPath = ''
const reading = usePoolReading(() => pool.value?.category === 'series' && board.value
  ? { board: board.value.key, poolId: pool.value.id, path: poolPath } : undefined,
  () => route.name === 'pool')
const resume = computed(() => {
  const id = reading.postId.value
  return id ? numbers.value.get(id) : undefined
})
const axis = computed<CollectionAxis>(() => ({
  kind: pool.value?.category === 'series' ? 'series' : 'pool', ascending: true,
  count: count.value ?? entries.value.length,
  number: (_, id) => numbers.value.get(id),
  resume: showBookmarks.value && resume.value && resume.value <= (count.value ?? entries.value.length) ? resume.value : undefined
}))
let generation = 0
let loaded = ''
const title = computed(() => pool.value ? poolTitle(pool.value) : '')
const description = computed(() => pool.value?.description.trim() ?? '')
const jumpError = ref('')
const back = ref('/pools')

watch([() => route.fullPath, retry], async () => {
  if (route.name !== 'pool') return
  const key = route.query.board ?? defaultBoard.value?.key
  const id = Number(route.params.id)
  const previous = window.history.state?.back
  back.value = typeof previous === 'string' && router.resolve(previous).name === 'pools'
    ? previous : router.resolve({ name: 'pools', query: { board: route.query.board } }).fullPath
  const identity = JSON.stringify([key, id, retry.value])
  if (loaded === identity) return
  jumpError.value = ''
  loaded = identity
  poolPath = route.fullPath
  firstPage.value = 1
  numbers.value = new Map()
  const token = ++generation
  board.value = pool.value = undefined
  entries.value = []
  covers.value = []
  missing.value = 0
  page = 1
  failed.value = complete.value = false
  loading.value = true
  try {
    if (typeof key !== 'string' || !Number.isSafeInteger(id) || id < 1) return
    const source = await ensureBoard(key)
    if (!source || source.aggregate || token !== generation) return
    const result = await source.poolDetail(id)
    if (!result || token !== generation) return
    board.value = source
    pool.value = result
    if (source.family === 'danbooru2') {
      numbers.value = new Map(result.postIds.map((id, i) => [id, i + 1]))
      const ids = coverIds(result)
      void fetchPosts(ids.map(postId => ({ board: key, postId })), 'background').then(({ posts }) => {
        if (token === generation) covers.value = ids.flatMap(postId => posts[`${key}:${postId}`] ?? [])
      }).catch(() => {})
    }
  } catch {
    if (token === generation) failed.value = true
  } finally {
    if (token === generation) loading.value = false
  }
  if (token === generation && pool.value) void load()
}, { immediate: true })

type Target = { id?: number; number: number; position?: GalleryPosition; viewer?: boolean }
let retryDirection: 'more' | 'earlier' = 'more'
async function load(direction: 'more' | 'earlier' = 'more', target?: Target) {
  const source = board.value
  const detail = pool.value
  const earlier = direction === 'earlier'
  const requested = target ? Math.ceil(target.number / batch) : earlier ? firstPage.value - 1 : page
  if (!source || !detail || loading.value || requested < 1 || (!target && (failed.value || (!earlier && complete.value)))) return
  const token = generation
  loading.value = true
  try {
    let posts: Post[]
    let end: boolean
    let absent = 0
    const base = (requested - 1) * batch
    let first = requested
    if (source.family === 'danbooru2') {
      // Resume at the start of a batch must still have a previous page.
      // Keep requests aligned so prepending later doesn't skip or repeat IDs.
      if (target && requested > 1 && target.number - base <= batch / 2) first--
      const ids = detail.postIds.slice((first - 1) * batch, base + batch)
      const result = await fetchPosts(ids.map(postId => ({ board: source.key, postId })))
      if (token !== generation) return
      if (result.failed) throw new Error('Pool batch unavailable')
      posts = ids.flatMap(id => result.posts[source.key + ':' + id] ?? [])
      absent = ids.length - posts.length
      end = base + batch >= detail.postIds.length
    } else {
      posts = await source.poolPosts(detail.id, requested, batch)
      if (token !== generation) return
      if (requested === 1) covers.value = posts.slice(0, 3)
      end = posts.length < batch || base + batch >= (detail.postCount ?? Infinity)
      const ranks = new Map(numbers.value)
      posts.forEach((post, i) => ranks.set(post.id, base + i + 1))
      numbers.value = ranks
    }
    const match = target && posts.find(post => target.id ? post.id === target.id : numbers.value.get(post.id) === target.number)
    if (target && (!match || route.name !== 'pool')) return 'Page unavailable.'
    const existing = target ? [] : entries.value
    const seen = new Set(existing.map(item => item.post.id))
    const fresh = posts.flatMap(post => {
      if (seen.has(post.id)) return []
      seen.add(post.id)
      return [{ post, board: source.key, page: Math.ceil(numbers.value.get(post.id)! / batch) }]
    })
    missing.value = (target ? 0 : missing.value) + absent
    if (target || earlier) firstPage.value = first
    if (!earlier) {
      complete.value = end || (!!posts.length && !fresh.length)
      page = requested + 1
    }
    failed.value = false
    entries.value = earlier ? [...fresh, ...existing] : [...existing, ...fresh]
    if (match) {
      await nextTick()
      if (token === generation && !target?.viewer) grid.value?.revealPost(source.key, match.id, target?.position)
    }
  } catch {
    if (target) return 'Couldn’t load that page.'
    if (token === generation) {
      retryDirection = direction
      failed.value = true
    }
  } finally {
    if (token === generation) loading.value = false
  }
}

async function seek(target: string | (GalleryPosition & { time?: number | null })) {
  const number = typeof target === 'string' ? Number(target) : numbers.value.get(target.id) ?? target.time
  if (!number || !board.value) return 'Page unavailable.'
  const id = typeof target === 'string' ? undefined : target.id
  const position = typeof target === 'string' ? undefined : target
  const tile = entries.value.find(entry => id ? entry.post.id === id : numbers.value.get(entry.post.id) === number)
  if (tile && grid.value?.revealPost(board.value.key, tile.post.id, position)) return
  return load('more', { number, id, position })
}
async function resumeReading(event: MouseEvent) {
  const id = reading.postId.value
  const token = generation
  if (!id || !resume.value || loading.value) return
  jumpError.value = ''
  const error = entries.value.some(entry => entry.post.id === id) ? undefined
    : await load('more', { number: resume.value, id, viewer: true })
  if (token !== generation || route.fullPath !== poolPath || id !== reading.postId.value) return
  if (error || !grid.value?.openById(event, id)) jumpError.value = error ?? 'Page unavailable.'
}
async function showPage(number: number) {
  jumpError.value = ''
  jumpError.value = await seek(String(number)) ?? ''
}
function retryLoad() {
  if (!pool.value) retry.value++
  else {
    failed.value = false
    void load(retryDirection)
  }
}

// The header (or the phone's corner) shows the grid's appearance control.
useAppearanceControl(() => Boolean(pool.value))
</script>

<template>
  <section class="page page-wide">
    <header class="page-header">
      <BackButton :to="back" label="Pools" />
      <div class="page-title-row">
        <h1 class="page-title grad-type">{{ title || 'Pool' }}</h1>
      </div>
      <div v-if="pool && board" class="pool-summary">
        <PrintStack :pool-key="board.key + ':' + pool.id" :series="pool.category === 'series'" :posts="covers" />
        <div class="pool-info">
          <p class="page-subtitle">{{ board.label }} · {{ poolMeta(pool) }}</p>
          <ExpandableDText v-if="description" :lines="6" :board="board" :description="description" expand-label="Show the full pool description" />
          <div class="pool-actions">
            <button v-if="axis.resume" class="button button-primary" :disabled="loading" @click="resumeReading">
              Resume · p. {{ axis.resume }}
            </button>
            <button v-if="entries.length && firstPage === 1" class="button" :class="{ 'button-primary': !axis.resume }" @click="grid?.openFirst($event)">
              Open first post
            </button>
            <button v-else-if="entries.length" class="button" :disabled="loading" @click="showPage(1)">Back to start</button>
            <button v-if="firstPage > 1" class="button" :disabled="loading" @click="load('earlier')">Load earlier pages</button>
            <!-- The gallery narrows the pool with tags; its order gives way to the search's. -->
            <RouterLink class="button" :to="galleryLink(board.key, { tags: `pool:${pool.id}` })">Search in this pool</RouterLink>
          </div>
          <p v-if="reading.syncError.value" class="notice notice-error" role="alert">
            {{ reading.syncError.value }}
            <button type="button" class="button button-m" @click="reading.retry()">Retry</button>
          </p>
          <p v-if="jumpError" class="notice notice-error" role="alert">{{ jumpError }}</p>
        </div>
      </div>
    </header>
    <template v-if="pool && board">
      <TagWiki ref="tagWiki" :board="board" :board-key="board.key" />
      <div :class="{ 'chapter-grid': scrubber || showBookmarks, 'chapter-bookmarks': showBookmarks }">
        <PostList v-if="entries.length" :start="firstPage === 1" :margin-bookmarks="showBookmarks" ref="grid" :collection="count || complete ? axis : undefined" v-model:size="size" v-model:square="square"
          :entries="entries" :gap="gap" :pool="{ id: pool.id, title }" :label="title" :complete="complete" @more="load()" @earlier="load('earlier')">
          <template v-if="mountChapters" #markers="layout">
            <Chapters v-bind="layout" :key="poolKey" :query="collectionKey('pool', board.key, pool.id)" :terms="[]" :board="board.key" :collection="axis"
              :hidden="ui.isOpen" :busy="loading" :restore-mark="seek" :seek="count || complete ? seek : undefined"
              :complete="complete && firstPage === 1" />
          </template>
        </PostList>
      </div>
      <p v-if="missing" class="notice">{{ missing }} unavailable</p>
    </template>
    <p v-if="loading" class="loading-state" role="status"><Loader /> Loading…</p>
    <p v-else-if="failed" class="notice notice-error" role="alert">
      Couldn’t load this pool.
      <button class="button button-m" @click="retryLoad">Retry</button>
    </p>
    <p v-else-if="!pool" class="empty-state">Pool unavailable.</p>
    <div v-else-if="!complete" class="loading-state"><button class="button" @click="load()">Load more</button></div>
    <p v-else-if="!entries.length" class="empty-state">No posts available.</p>
  </section>
</template>

<style scoped>
.page-title-row h1 { overflow-wrap: anywhere; min-width: 0; }
.pool-summary {
  display: grid;
  grid-template-columns: clamp(10rem, 22vw, 16rem) minmax(0, 1fr);
  align-items: start;
  gap: var(--space-4);
}
.pool-info {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  justify-items: start;
  gap: var(--space-3);
  padding-block-start: var(--space-5);
}
.pool-info .commentary { width: 100%; }
.pool-actions { display: flex; flex-wrap: wrap; gap: var(--space-2); }
@media (max-width: 640px) {
  .pool-summary { grid-template-columns: minmax(0, 1fr); gap: var(--space-2); }
  .print-stack { width: min(60%, 13rem); justify-self: center; }
  .pool-info { padding-block-start: 0; }
  .pool-heading h1 { font-size: var(--type-title); }
}
</style>
