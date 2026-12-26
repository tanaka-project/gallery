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
import { useRoute, useRouter } from 'vue-router'
import { useIntersectionObserver } from '@vueuse/core'
import { isMobileKey } from '@/types/symbols'
import { fetchPosts } from '@/modules/albums'
import { poolLink } from '@/modules/boards'
import { coverIds, poolMeta, poolTitle, usePoolQuery } from '@/modules/pools'
import { poolsPerPage, type PoolSummary, type Post } from '@/modules/safebooru'
import { announce } from '@/modules/shortcuts'
import { offlineStatus } from '@/modules/offlineStatus'
import ContextMenu from '@/components/contextMenu.vue'

defineOptions({ name: 'PoolIndex' })
const route = useRoute()
const router = useRouter()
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

watch(() => offlineStatus.online, (online) => {
  if (online && active.value && failed.value) void load()
})

const poolMenu = ref<InstanceType<typeof ContextMenu>>()
const menuPool = ref<{ boardKey: string; pool: PoolSummary }>()
const menuPoolHref = computed(() => (menuPool.value ? router.resolve(poolLink(menuPool.value.boardKey, menuPool.value.pool.id)).href : ''))

function openPoolMenu(event: MouseEvent, boardKey: string, pool: PoolSummary) {
  if (!poolMenu.value?.open(event)) return
  menuPool.value = { boardKey, pool }
}

async function copyPoolText(text: string, message: string) {
  try {
    await navigator.clipboard.writeText(text)
    announce(message)
  } catch {
    announce('Could not copy to clipboard.')
  }
}

function copyPoolLink() {
  if (!menuPoolHref.value) return
  void copyPoolText(new URL(menuPoolHref.value, location.origin).href, 'Link copied')
}
</script>

<template>
  <section class="gallery">
    <h1 v-if="mobile" class="visually-hidden">Pools</h1>
    <GallerySidebar label="Pool previews">
      <PoolSearch v-if="!mobile" />
      <GalleryAppearance pool-previews />
    </GallerySidebar>
    <div class="gallery-results">
      <p v-if="!board" class="notice">Board unavailable.</p>
      <template v-else>
        <ul v-if="pools.length" class="pool-grid">
          <li v-for="pool in pools" :key="board.key + ':' + pool.id" ref="cards" :data-pool="pool.id">
            <RouterLink :to="poolLink(board.key, pool.id)" @contextmenu="openPoolMenu($event, board.key, pool)">
              <PrintStack :pool-key="board.key + ':' + pool.id" :series="pool.category === 'series'" :posts="covers[pool.id] ?? []" />
              <strong :title="poolTitle(pool)">{{ poolTitle(pool) }}</strong>
              <span>{{ poolMeta(pool) }}</span>
            </RouterLink>
          </li>
        </ul>
        <p v-if="loading" role="status" class="loading-state"><Loader /> Loading pools…</p>
        <OfflineNotice v-else-if="failed && !pools.length && !offlineStatus.online">
          Pools will appear when you’re back online.
        </OfflineNotice>
        <p v-else-if="failed" class="notice notice-error" role="alert">
          Couldn’t load pools from {{ board.label }}.
          <button class="button button-m" @click="load">Retry</button>
        </p>
        <p v-else-if="!pools.length" class="empty-state">No pools found.</p>
        <div v-else-if="!complete" class="loading-state"><button ref="more" class="button" @click="load">Load more</button></div>
      </template>
    </div>

    <ContextMenu ref="poolMenu" :label="menuPool ? poolTitle(menuPool.pool) : 'Pool actions'">
      <template v-if="menuPool">
        <p class="pop-menu-label list-meta" aria-hidden="true">{{ poolTitle(menuPool.pool) }}</p>
        <a
          :href="menuPoolHref"
          target="_blank"
          rel="noopener noreferrer"
          class="list-row pop-menu-item"
          role="menuitem"
        >
          <svg class="ctx-glyph" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M14 4h6v6M10 14 20 4M18 13v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h5" />
          </svg>
          Open in new tab
        </a>
        <button
          type="button"
          class="list-row pop-menu-item"
          role="menuitem"
          @click="copyPoolLink"
        >
          <svg class="ctx-glyph" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M10 14a4 4 0 0 0 5.7 0l2.8-2.8a4 4 0 0 0-5.7-5.7L11 7.2M14 10a4 4 0 0 0-5.7 0l-2.8 2.8a4 4 0 0 0 5.7 5.7l1.7-1.7" />
          </svg>
          Copy link
        </button>
        <button
          type="button"
          class="list-row pop-menu-item"
          role="menuitem"
          @click="copyPoolText(String(menuPool.pool.id), `Copied pool #${menuPool.pool.id}`)"
        >
          <svg class="ctx-glyph" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M9 5 7 19M17 5l-2 14M4 9h16M3 15h16" />
          </svg>
          Copy pool ID
        </button>
      </template>
    </ContextMenu>
  </section>
</template>

<style scoped>
.pool-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(44%, 15rem), 1fr));
  gap: var(--space-6) var(--space-5);
  padding: var(--space-2) 0;
  margin: 0;
  list-style: none;
}
@media (max-width: 1024px) {
  .pool-grid { padding-inline: var(--space-4); }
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
