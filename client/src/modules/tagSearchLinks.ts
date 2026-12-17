import { computed, type Ref } from 'vue'
import { useRoute, useRouter, type LocationQuery, type RouteLocationRaw, type RouteParamsGeneric } from 'vue-router'
import { parseTagQuery, searchTermState, toggleSearchTerm } from '@/modules/searchQuery'

/**
 * Links that add a tag to, or exclude it from, the search the post was opened
 * from. Post links carry that search in their query (board, tags, filters);
 * a post opened on its own starts a new search on its board. A post seen on
 * Favorites or in an album, or opened from there, changes that page's search.
 */
export function useTagSearchLinks(boardKey: Readonly<Ref<string>>) {
  const route = useRoute()
  const router = useRouter()

  // The favorites or album search on the page, or on the page this post was opened from.
  type Saved = { name: 'favorites' | 'album'; params: RouteParamsGeneric; query: LocationQuery }
  const saved = computed((): Saved | undefined => {
    const own = (location: { name?: unknown; params: RouteParamsGeneric; query: LocationQuery }) =>
      location.name === 'favorites' || location.name === 'album'
        ? { name: location.name, params: location.params, query: location.query } as Saved
        : undefined
    if (own(route)) return own(route)
    if (route.name !== 'post') return
    void route.fullPath
    const back = router.options.history.state.back
    if (typeof back !== 'string') return
    const from = router.resolve(back)
    return own(from)
  })
  const terms = computed(() => parseTagQuery((saved.value?.query ?? route.query).tags))

  function link(tag: string, excluded: boolean) {
    const tags = toggleSearchTerm(terms.value, tag, excluded).join(' ') || undefined
    if (saved.value) {
      const { name, params, query } = saved.value
      return { name, params, query: { ...query, tags } } as RouteLocationRaw
    }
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
