import { computed, type Ref } from 'vue'
import { useRoute, useRouter, type LocationQuery } from 'vue-router'
import { parseTagQuery, searchTermState, toggleSearchTerm } from '@/modules/searchQuery'

/**
 * Links that add a tag to, or exclude it from, the search the post was opened
 * from. Post links carry that search in their query (board, tags, filters);
 * a post opened on its own starts a new search on its board. A post seen on
 * Favorites, or opened from there, changes the favorites search instead.
 */
export function useTagSearchLinks(boardKey: Readonly<Ref<string>>) {
  const route = useRoute()
  const router = useRouter()

  // The favorites search on the page, or on the page this post was opened from.
  const favorites = computed((): LocationQuery | undefined => {
    if (route.name === 'favorites') return route.query
    if (route.name !== 'post') return
    void route.fullPath
    const back = router.options.history.state.back
    if (typeof back !== 'string') return
    const from = router.resolve(back)
    return from.name === 'favorites' ? from.query : undefined
  })
  const terms = computed(() => parseTagQuery((favorites.value ?? route.query).tags))

  function link(tag: string, excluded: boolean) {
    const tags = toggleSearchTerm(terms.value, tag, excluded).join(' ') || undefined
    if (favorites.value) return { name: 'favorites' as const, query: { ...favorites.value, tags } }
    const search = Object.keys(route.query).length ? route.query : { board: boardKey.value }
    return { name: 'posts' as const, query: { ...search, tags } }
  }

  return {
    link,
    /** 1 when the search includes the tag, -1 when it excludes it, 0 otherwise. */
    state: (tag: string) => searchTermState(terms.value, tag),
    hasSearch: computed(() => terms.value.length > 0)
  }
}
