<route>
meta:
  title: Pools
  nav:
    icon: page-pools
    order: 3
    authOnly: false
  requiresAuth: false
</route>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { boards, defaultBoard, poolLink } from '@/modules/boards'
import { poolsPerPage, type PoolSummary } from '@/modules/safebooru'

const route = useRoute()
const router = useRouter()
const board = computed(() => route.query.board
  ? boards.value.find(item => item.key === route.query.board)
  : defaultBoard.value)
const name = computed(() => typeof route.query.q === 'string' ? route.query.q : '')
const page = computed(() => {
  const value = Number(route.query.page)
  return Number.isSafeInteger(value) && value > 0 ? value : 1
})
const draft = ref('')
const pools = ref<PoolSummary[]>([])
const loading = ref(false)
const failed = ref(false)
const retry = ref(0)

function link(key: string, q = name.value, number = 1) {
  return { path: '/pools', query: { board: key, q: q || undefined, page: number > 1 ? String(number) : undefined } }
}

watch([board, name, page, retry], async ([source, query, number], _, cleanup) => {
  let current = true
  cleanup(() => { current = false })
  draft.value = query
  pools.value = []
  failed.value = false
  loading.value = !!source
  if (!source) return
  try {
    const result = await source.listPools(query, number)
    if (current) pools.value = result
  } catch {
    if (current) failed.value = true
  } finally {
    if (current) loading.value = false
  }
}, { immediate: true })
</script>

<template>
  <section class="page">
    <header class="page-header">
      <h1 class="page-title grad-type">Pools</h1>
    </header>
    <nav class="pool-tools" aria-label="Boards">
      <RouterLink v-for="item in boards" :key="item.key" class="button button-m"
        :class="{ 'button-primary': item.key === board?.key }" :to="link(item.key)">{{ item.label }}</RouterLink>
    </nav>
    <p v-if="!board" class="notice">Board unavailable.</p>
    <template v-else>
      <form class="pool-tools" @submit.prevent="router.push(link(board.key, draft.trim()))">
        <input v-model="draft" type="search" aria-label="Pool name" placeholder="Pool name">
        <button class="button button-primary">Search</button>
        <RouterLink v-if="name" class="button" :to="link(board.key, '')">Clear</RouterLink>
      </form>
      <p v-if="loading" role="status" class="loading-state"><Loader /> Loading pools…</p>
      <div v-else-if="failed" class="notice notice-error" role="alert">
        Couldn’t load pools from {{ board.label }}.
        <button class="button button-m" @click="retry++">Retry</button>
      </div>
      <p v-else-if="!pools.length" class="empty-state">No pools found.</p>
      <div v-else class="pool-list">
        <RouterLink v-for="pool in pools" :key="pool.id" class="card pool-row" :to="poolLink(board.key, pool.id)">
          <strong>{{ pool.name.replaceAll('_', ' ') || `Pool ${pool.id}` }}</strong>
          <span v-if="pool.category">{{ pool.category }}</span>
          <span v-if="pool.postCount != null">{{ pool.postCount }} {{ pool.postCount === 1 ? 'post' : 'posts' }}</span>
        </RouterLink>
      </div>
      <nav v-if="page > 1 || pools.length === poolsPerPage" class="pool-tools" aria-label="Pool pages">
        <RouterLink v-if="page > 1" class="button" :to="link(board.key, name, page - 1)">Previous</RouterLink>
        Page {{ page }}
        <RouterLink v-if="pools.length === poolsPerPage" class="button" :to="link(board.key, name, page + 1)">Next</RouterLink>
      </nav>
    </template>
  </section>
</template>

<style scoped>
.pool-tools, .pool-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
}
.pool-tools { margin-block: var(--space-4); }
.pool-tools input, .pool-row strong {
  flex: 1 1 12rem;
  min-width: 0;
  overflow-wrap: anywhere;
}
.pool-list { display: grid; gap: var(--space-2); }
.pool-row { color: inherit; text-decoration: none; }
.pool-row:is(:hover, :focus-visible) strong { text-decoration: underline; }
</style>
