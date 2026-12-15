<route>
name: pools
meta:
  title: Pools
  nav:
    icon: page-pools
    order: 3
    authOnly: false
  requiresAuth: false
</route>

<script setup lang="ts">
import { computed, inject, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useIntersectionObserver } from '@vueuse/core'
import { isMobileKey } from '@/types/symbols'
import { fetchPosts } from '@/modules/albums'
import { poolLink } from '@/modules/boards'
import { coverIds, poolMeta, poolTitle, usePoolQuery } from '@/modules/pools'
import { poolsPerPage, type PoolSummary, type Post } from '@/modules/safebooru'

defineOptions({ name: 'PoolIndex' })
const route = useRoute()
const mobile = inject(isMobileKey)
const { board, filters } = usePoolQuery()
const pools = shallowRef<PoolSummary[]>([])
const covers = shallowRef<Record<number, Post[]>>({})
const loading = ref(false)
const failed = ref(false)
const complete = ref(false)
const more = ref<HTMLElement>()
const active = computed(() => route.name === 'pools')
let page = 1
let generation = 0
let previous = ''
let previews = new AbortController()
onBeforeUnmount(() => previews.abort())

watch([active, board, filters], () => {
  if (!active.value) {
    previews.abort()
    return
  }
  const key = JSON.stringify([board.value?.key, filters.value])
  if (previous !== key || previews.signal.aborted) {
    previews.abort()
    previews = new AbortController()
  }
  if (previous === key) return
  previous = key
  generation++
  page = 1
  pools.value = []
  covers.value = {}
  loading.value = complete.value = failed.value = false
  void load()
}, { immediate: true })

async function load() {
  const source = board.value
  if (!active.value || !source || loading.value || complete.value) return
  const token = generation
  loading.value = true
  failed.value = false
  try {
    const rows = await source.listPools(filters.value, page)
    if (token !== generation) return
    const seen = new Set(pools.value.map(pool => pool.id))
    const fresh = rows.filter(pool => !seen.has(pool.id))
    pools.value = [...pools.value, ...fresh]
    complete.value = rows.length < poolsPerPage || !fresh.length
    page++
    if (source.family === 'danbooru2') {
      const items = fresh.flatMap(pool => coverIds(pool).map(postId => ({ board: source.key, postId })))
      void fetchPosts(items, 'background').then(({ posts }) => {
        if (token !== generation) return
        const batch = Object.fromEntries(fresh.map(pool => [pool.id, coverIds(pool).flatMap(id => posts[`${source.key}:${id}`] ?? [])]))
        covers.value = { ...covers.value, ...batch }
      }).catch(() => {})
    }
  } catch {
    if (token === generation) failed.value = true
  } finally {
    if (token === generation) loading.value = false
  }
}

// Moebooru omits post IDs from its index. Only request visible covers.
const cards = ref<HTMLElement[]>([])
const pending = new WeakSet<HTMLElement>()
useIntersectionObserver(() => active.value ? cards.value : [], entries => {
  const source = board.value
  if (!active.value || source?.family !== 'moebooru') return
  const token = generation
  for (const entry of entries) {
    const card = entry.target as HTMLElement
    if (!entry.isIntersecting || pending.has(card)) continue
    pending.add(card)
    const id = Number(card.dataset.pool)
    void source.poolPosts(id, 1, 3, 'background', previews.signal).then(posts => {
      if (token === generation) covers.value = { ...covers.value, [id]: posts }
    }).catch(() => pending.delete(card))
  }
})
useIntersectionObserver(more, ([entry]) => {
  if (entry?.isIntersecting && !failed.value) void load()
}, { rootMargin: '300px' })
</script>

<template>
  <section class="page page-wide library">
    <aside v-if="!mobile" class="card"><PoolSearch /></aside>
    <div>
      <header class="page-header">
        <h1 class="page-title grad-type">Pools</h1>
        <p v-if="board" class="page-subtitle">{{ [board.label, filters.category, filters.name].filter(Boolean).join(' · ') }}</p>
      </header>
      <p v-if="!board" class="notice">Board unavailable.</p>
      <template v-else>
        <ul v-if="pools.length" class="pool-grid">
          <li v-for="pool in pools" :key="board.key + ':' + pool.id" ref="cards" :data-pool="pool.id">
            <RouterLink :to="poolLink(board.key, pool.id)">
              <PoolCover :series="pool.category === 'series'" :posts="covers[pool.id] ?? []" />
              <strong :title="poolTitle(pool)">{{ poolTitle(pool) }}</strong>
              <span>{{ poolMeta(pool) }}</span>
            </RouterLink>
          </li>
        </ul>
        <p v-if="loading" role="status" class="loading-state"><Loader /> Loading pools…</p>
        <p v-else-if="failed" class="notice notice-error" role="alert">
          Couldn’t load pools from {{ board.label }}.
          <button class="button button-m" @click="load">Retry</button>
        </p>
        <p v-else-if="!pools.length" class="empty-state">No pools found.</p>
        <div v-else-if="!complete" class="loading-state"><button ref="more" class="button" @click="load">Load more</button></div>
      </template>
    </div>
  </section>
</template>

<style scoped>
.library { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--space-5); }
@media (min-width: 1025px) {
  .library { grid-template-columns: minmax(16.5rem, 19.5rem) minmax(0, 1fr); }
  aside { position: sticky; top: calc(var(--header-bottom) + var(--header-overhang)); align-self: start;
    max-height: calc(100dvh - var(--header-bottom) - var(--header-overhang) - var(--space-2)); overflow: auto; }
}
.pool-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(44%, 10rem), 1fr));
  gap: var(--space-5) var(--space-4);
  padding: 0;
  margin: 0;
  list-style: none;
}
.pool-grid a { display: grid; color: inherit; text-decoration: none; }
.pool-grid strong {
  margin-block-start: var(--space-2);
  overflow-wrap: anywhere;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.pool-grid span { font-size: var(--type-meta); color: hsl(var(--text-muted)); }
</style>
