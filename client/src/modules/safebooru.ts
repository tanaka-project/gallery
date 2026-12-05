import { Danbooru2, type PostCursor } from 'zen-bridge'
import type { SearchFilters, SearchSort } from '@/modules/searchQuery'

export type { Post, PostCursor, TagSuggestion } from 'zen-bridge'

const danbooruOrder: Record<SearchSort, string> = {
  newest: '',
  oldest: 'id',
  score: 'score',
  favorites: 'favcount'
}

export class DanbooruBoard extends Danbooru2 {
  searchPosts(terms: string[], { sort, width, height }: SearchFilters, page: number | PostCursor, limit: number) {
    const controls = new Map<string, string>()
    if (danbooruOrder[sort]) controls.set('order', danbooruOrder[sort])
    if (width) controls.set('width', `>=${width}`)
    if (height) controls.set('height', `>=${height}`)

    const tags = terms.filter((term) => !controls.has(term.split(':')[0]))
    for (const [name, value] of controls) tags.push(`${name}:${value}`)
    const pagination = typeof page === 'number' ? { page } : { cursor: page }
    return this.posts({ tags, limit, ...pagination })
  }
}

export const safebooru = new DanbooruBoard('https://safebooru.donmai.us')
export const testbooru = new DanbooruBoard('https://testbooru.donmai.us')
