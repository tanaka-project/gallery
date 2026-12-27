<script setup lang="ts">
// Where the post sits in the list it was opened from (the search, favorites,
// an album) and in each pool it belongs to, with a button for the post before
// and after. The list's steps are the page's own (the same as the a and d
// keys); a pool's are links to the neighbouring post, which replace the page
// as the list's steps do, so back still leads to the list.
import { computed, shallowRef, watch } from 'vue'
import { useRoute } from 'vue-router'
import { poolLink, postLink, type AnyBoard } from '@/modules/boards'
import { loadPostPools } from '@/modules/postPools'
import { ariaKeys } from '@/modules/shortcuts'
import type { PoolInfo, Post } from '@/modules/safebooru'
import chevronIcon from '@/assets/gallery/chevron.svg'

export interface ListPosition {
  poolId?: number
  /** What the list is: its tags, or "Favorites". */
  title: string
  /** The icon of the kind of list: a magnifier for a search, the page's own otherwise. */
  icon: string
  index: number
  total: number
  absolute?: { number: number; count: number }
  /** The list can load more posts at its end. */
  hasMore: boolean
}

const props = defineProps<{
  post: Post
  boardKey: string
  board?: AnyBoard
  /** Set when the post was opened from a list that is still there. */
  list?: ListPosition
}>()
const emit = defineEmits<{ step: [direction: 1 | -1]; empty: [value: boolean] }>()

const route = useRoute()

interface PoolEntry {
  info: PoolInfo
  /** Place in the pool, or -1 when the pool's posts read did not include this one. */
  index: number
  previous?: number
  next?: number
}
const pools = shallowRef<PoolEntry[]>([])

watch(() => [props.post.id, props.boardKey, props.board] as const, async (_, __, onCleanup) => {
  let current = true
  onCleanup(() => { current = false })
  pools.value = []
  const board = props.board
  if (!board) return
  const loaded = await loadPostPools(board, props.boardKey, props.post)
  if (!current) return
  pools.value = loaded.map((info) => {
    const index = info.postIds.indexOf(props.post.id)
    return { info, index, previous: index > 0 ? info.postIds[index - 1] : undefined, next: index >= 0 ? info.postIds[index + 1] : undefined }
  })
}, { immediate: true })

watch(() => !props.list && !pools.value.length, (empty) => emit('empty', empty), { immediate: true })

const otherPools = computed(() => pools.value.filter(entry => entry.info.id !== props.list?.poolId))
const hasPrevious = computed(() => Boolean(props.list && props.list.index > 0))
const hasNext = computed(() => Boolean(props.list && (props.list.index + 1 < props.list.total || props.list.hasMore)))

// The post's own search stays in the address, so a step keeps the way back.
const poolStep = (id: number) => ({ ...postLink(props.boardKey, id), query: route.query })
const poolSearch = (pool: PoolInfo) => poolLink(props.boardKey, pool.id)
const poolName = (pool: PoolInfo) => (pool.name || `Pool ${pool.id}`).replaceAll('_', ' ')
</script>

<template>
  <nav class="post-navigation" aria-label="Post navigation">
    <div v-if="list" class="nav-row">
      <Icon class="nav-icon" :name="list.icon" thickness="1.5" />
      <div class="nav-text">
        <p class="nav-title">{{ list.title }}</p>
        <p class="nav-position" aria-live="polite">
          <template v-if="list.absolute">{{ list.absolute.number }} of {{ list.absolute.count }}</template>
          <template v-else>{{ list.index + 1 }} of {{ list.total }}{{ list.hasMore ? '+' : '' }}</template>
        </p>
      </div>
      <div class="nav-buttons">
        <button type="button" class="button button-icon button-m" :disabled="!hasPrevious" aria-label="Previous post" data-tip="Previous post" data-shortcut="post-previous" :aria-keyshortcuts="ariaKeys('post-previous')" @click="emit('step', -1)">
          <img :src="chevronIcon" alt="">
        </button>
        <button type="button" class="button button-icon button-m is-next" :disabled="!hasNext" aria-label="Next post" data-tip="Next post" data-shortcut="post-next" :aria-keyshortcuts="ariaKeys('post-next')" @click="emit('step', 1)">
          <img :src="chevronIcon" alt="">
        </button>
      </div>
    </div>
    <div v-for="entry in otherPools" :key="entry.info.id" class="nav-row">
      <Icon class="nav-icon" name="page-pools" thickness="1.5" />
      <div class="nav-text">
        <RouterLink class="nav-title" :to="poolSearch(entry.info)">{{ poolName(entry.info) }}</RouterLink>
        <p class="nav-position" aria-live="polite">
          <template v-if="entry.index >= 0">{{ entry.index + 1 }} of {{ entry.info.postCount }}</template>
          <template v-else>Pool, {{ entry.info.postCount }} posts</template>
        </p>
      </div>
      <div v-if="entry.index >= 0" class="nav-buttons">
        <RouterLink v-if="entry.previous" replace class="button button-icon button-m" :to="poolStep(entry.previous)" :aria-label="`Previous post in ${poolName(entry.info)}`" data-tip="Previous in the pool">
          <img :src="chevronIcon" alt="">
        </RouterLink>
        <button v-else type="button" class="button button-icon button-m" disabled :aria-label="`Previous post in ${poolName(entry.info)}`">
          <img :src="chevronIcon" alt="">
        </button>
        <RouterLink v-if="entry.next" replace class="button button-icon button-m is-next" :to="poolStep(entry.next)" :aria-label="`Next post in ${poolName(entry.info)}`" data-tip="Next in the pool">
          <img :src="chevronIcon" alt="">
        </RouterLink>
        <button v-else type="button" class="button button-icon button-m is-next" disabled :aria-label="`Next post in ${poolName(entry.info)}`">
          <img :src="chevronIcon" alt="">
        </button>
      </div>
    </div>
  </nav>
</template>

<style scoped>
.post-navigation { display: grid; gap: var(--space-3); }
.nav-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
}
.nav-icon { flex: none; font-size: 1.4rem; color: hsl(var(--neutral-light) / 65%); }
.nav-text { min-width: 0; flex: 1; display: grid; }
.nav-title {
  margin: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 700;
  color: hsl(var(--neutral-light));
  text-decoration: none;
}
a.nav-title:hover { text-decoration: underline; }
.nav-position { margin: 0; font-size: var(--type-meta); color: hsl(var(--neutral-light) / 65%); font-variant-numeric: tabular-nums; }
.nav-buttons { display: flex; flex: none; gap: var(--space-1); }
.is-next img { transform: scaleX(-1); }
</style>
