import { computed, type Ref } from 'vue'
import { useRoute } from 'vue-router'
import { parseTagQuery, searchTermState, toggleSearchTerm } from '@/modules/searchQuery'

/**
 * Links that add a tag to, or exclude it from, the search the post was opened
 * from. Post links carry that search in their query (board, tags, filters);
 * a post opened on its own starts a new search on its board.
 */
export function useTagSearchLinks(boardKey: Readonly<Ref<string>>) {
  const route = useRoute()
  const terms = computed(() => parseTagQuery(route.query.tags))

  function link(tag: string, excluded: boolean) {
    const tags = toggleSearchTerm(terms.value, tag, excluded).join(' ') || undefined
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
