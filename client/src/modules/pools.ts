import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { boards, defaultBoard } from './boards'
import type { PoolFilters, PoolSummary } from './safebooru'

export function usePoolQuery() {
  const route = useRoute()
  const board = computed(() => route.query.board
    ? boards.value.find(item => item.key === route.query.board)
    : defaultBoard.value)
  const filters = computed<PoolFilters>(() => {
    const { q, type, sort } = route.query
    const typed = board.value?.family === 'danbooru2'
    return {
      name: typeof q === 'string' ? q : '',
      category: typed && (type === 'series' || type === 'collection') ? type : '',
      order: sort === 'name' || sort === 'created_at' || (typed && sort === 'post_count') ? sort : 'updated'
    }
  })
  return { board, filters }
}

export function poolTitle(pool: PoolSummary) {
  return pool.name.replaceAll('_', ' ') || `Pool ${pool.id}`
}

export function poolMeta(pool: PoolSummary) {
  const type = pool.category === 'series' ? 'Series' : pool.category === 'collection' ? 'Collection' : ''
  const count = pool.postCount ?? pool.postIds.length
  return [type, `${count.toLocaleString()} ${count === 1 ? 'post' : 'posts'}`].filter(Boolean).join(' · ')
}

export function coverIds(pool: PoolSummary) {
  const ids = pool.postIds
  return pool.category === 'collection' && ids.length > 3
    ? [ids[0], ids[Math.floor(ids.length / 2)], ids[ids.length - 1]]
    : ids.slice(0, 3)
}
