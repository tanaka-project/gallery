import { Danbooru2 } from 'zen-bridge'
import type { SearchFilters, SearchSort } from '@/modules/searchQuery'

export type { Post } from 'zen-bridge/build/module/lib/types/interfaces/data'

export interface TagSuggestion {
  value: string
  category: number
}
export type PostCursor = `${'a' | 'b'}${number}`

const danbooruOrder: Record<SearchSort, string> = {
  newest: '',
  oldest: 'id',
  score: 'score',
  favorites: 'favcount'
}

class DanbooruBoard extends Danbooru2 {
  constructor(base: string) {
    super(base)

    // Keep zen-bridge's requests and parsing while preserving all search terms.
    const buildPostsUrl = this.uriBuilder.posts!
    this.uriBuilder = {
      ...this.uriBuilder,
      posts(query) {
        const url = new URL(buildPostsUrl(query), base)
        const cursor = (query as typeof query & { cursor?: PostCursor }).cursor
        url.searchParams.delete('cursor')
        if (cursor) url.searchParams.set('page', cursor)
        const excluded = query.exclude?.map((tag) => `-${tag}`) ?? []
        url.searchParams.set('tags', [...(query.tags ?? []), ...excluded].join(' '))
        return url.pathname + url.search
      }
    }
  }

  searchPosts(terms: string[], { sort, width, height }: SearchFilters, page: number | PostCursor, limit: number) {
    const controls = new Map<string, string>()
    if (danbooruOrder[sort]) controls.set('order', danbooruOrder[sort])
    if (width) controls.set('width', `>=${width}`)
    if (height) controls.set('height', `>=${height}`)

    const tags = terms.filter((term) => !controls.has(term.split(':')[0]))
    for (const [name, value] of controls) tags.push(`${name}:${value}`)
    const query = typeof page === 'number' ? { tags, page, limit } : { tags, cursor: page, limit }
    return this.posts(query)
  }

  async suggestTags(query: string, signal: AbortSignal): Promise<TagSuggestion[]> {
    const url = new URL('/autocomplete.json', this.base)
    url.searchParams.set('search[query]', query)
    url.searchParams.set('search[type]', 'tag_query')
    url.searchParams.set('limit', '12')
    const response = await fetch(url, { signal, headers: { Accept: 'application/json' } })
    if (!response.ok) throw new Error('Tag suggestions are unavailable.')
    const results: TagSuggestion[] = await response.json()
    if (!Array.isArray(results)) throw new Error('The board did not return tag suggestions.')
    const seen = new Set<string>()
    return results.flatMap((result) => {
      if (typeof result?.value !== 'string' || typeof result.category !== 'number' || seen.has(result.value)) return []
      seen.add(result.value)
      return [{ value: result.value, category: result.category }]
    })
  }
}

export const safebooru = new DanbooruBoard('https://safebooru.donmai.us')
export const testbooru = new DanbooruBoard('https://testbooru.donmai.us')
