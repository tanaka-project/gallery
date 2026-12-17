<route>
name: pool
meta:
  title: Pool
  requiresAuth: false
</route>

<script setup lang="ts">
import { computed, provide, ref, shallowRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { defaultBoard, ensureBoard, galleryLink, type AnyBoard } from '@/modules/boards'
import { fetchPosts } from '@/modules/albums'
import { useGalleryLayout, type GalleryEntry, useAppearanceControl } from '@/modules/galleryLayout'
import { coverIds, poolMeta, poolTitle } from '@/modules/pools'
import type { PoolSummary, Post } from '@/modules/safebooru'
import backIcon from '@/assets/gallery/back.svg'
import { openWikiKey } from '@/types/symbols'
import type TagWiki from '@/components/tagWiki.vue'
import type PostList from '@/components/postList.vue'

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
let page = 1
let generation = 0
let loaded = ''
const title = computed(() => pool.value ? poolTitle(pool.value) : '')
const description = computed(() => pool.value?.description.trim() ?? '')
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
  loaded = identity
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

async function load() {
  const source = board.value
  const detail = pool.value
  if (!source || !detail || loading.value || complete.value || failed.value) return
  const token = generation
  loading.value = true
  try {
    let posts: Post[]
    if (source.family === 'danbooru2') {
      const ids = detail.postIds.slice((page - 1) * batch, page * batch)
      const result = await fetchPosts(ids.map(postId => ({ board: source.key, postId })))
      if (token !== generation) return
      if (result.failed) throw new Error('Pool batch unavailable')
      posts = ids.flatMap(id => result.posts[`${source.key}:${id}`] ?? [])
      missing.value += ids.length - posts.length
      complete.value = page * batch >= detail.postIds.length
    } else {
      posts = await source.poolPosts(detail.id, page, batch)
      if (token !== generation) return
      if (page === 1) covers.value = posts.slice(0, 3)
      complete.value = posts.length < batch || page * batch >= (detail.postCount ?? Infinity)
    }
    const seen = new Set(entries.value.map(item => item.post.id))
    const fresh = posts.filter(post => !seen.has(post.id))
    if (posts.length && !fresh.length) complete.value = true
    entries.value = [...entries.value, ...fresh.map(post => ({ post, board: source.key, page }))]
    page++
  } catch {
    if (token === generation) failed.value = true
  } finally {
    if (token === generation) loading.value = false
  }
}

function retryLoad() {
  if (!pool.value) retry.value++
  else {
    failed.value = false
    void load()
  }
}

function returnToPools(event: MouseEvent) {
  if (window.history.state?.back === back.value && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
    event.preventDefault()
    router.back()
  }
}

// The header (or the phone's corner) shows the grid's appearance control.
useAppearanceControl(() => Boolean(pool.value))
</script>

<template>
  <section class="page page-wide">
    <header class="page-header">
      <div class="page-title-row">
        <div class="pool-heading">
          <RouterLink class="button button-quiet button-icon button-m" :to="back" aria-label="Back to pools"
            data-tip="Back to pools" @click.capture="returnToPools"><img :src="backIcon" alt=""></RouterLink>
          <h1 class="page-title grad-type">{{ title || 'Pool' }}</h1>
        </div>
      </div>
      <div v-if="pool && board" class="pool-summary">
        <PrintStack :pool-key="board.key + ':' + pool.id" :series="pool.category === 'series'" :posts="covers" />
        <div class="pool-info">
          <p class="page-subtitle">{{ board.label }} · {{ poolMeta(pool) }}</p>
          <ExpandableDText v-if="description" :lines="6" :board="board" :description="description" expand-label="Show the full pool description" />
          <div class="pool-actions">
            <button v-if="entries.length" class="button button-primary" @click="grid?.openFirst($event)">
              Open first post
            </button>
            <!-- The gallery narrows the pool with tags; its order gives way to the search's. -->
            <RouterLink class="button" :to="galleryLink(board.key, { tags: `pool:${pool.id}` })">Search in this pool</RouterLink>
          </div>
        </div>
      </div>
    </header>
    <template v-if="pool && board">
      <TagWiki ref="tagWiki" :board="board" :board-key="board.key" />
      <PostList v-if="entries.length" ref="grid" v-model:size="size" v-model:square="square"
        :entries="entries" :gap="gap" :pool="{ id: pool.id, title }" :label="title" :complete="complete" @more="load" />
      <p v-if="missing" class="notice">{{ missing }} unavailable</p>
    </template>
    <p v-if="loading" class="loading-state" role="status"><Loader /> Loading…</p>
    <p v-else-if="failed" class="notice notice-error" role="alert">
      Couldn’t load this pool.
      <button class="button button-m" @click="retryLoad">Retry</button>
    </p>
    <p v-else-if="!pool" class="empty-state">Pool unavailable.</p>
    <div v-else-if="!complete" class="loading-state"><button class="button" @click="load">Load more</button></div>
    <p v-else-if="!entries.length" class="empty-state">No posts available.</p>
  </section>
</template>

<style scoped>
.pool-heading { display: flex; align-items: center; gap: var(--space-1); }
.pool-heading .button { flex: none; }
.pool-heading h1 { overflow-wrap: anywhere; min-width: 0; }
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
