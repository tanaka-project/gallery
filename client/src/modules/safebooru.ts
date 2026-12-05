import { Danbooru2, type PostCursor } from 'zen-bridge'
import { ratingTerms, type SearchFilters, type SearchSort } from '@/modules/searchQuery'

export type { Post, PostCursor, TagSuggestion } from 'zen-bridge'

const danbooruOrder: Record<SearchSort, string> = {
  newest: '',
  oldest: 'id',
  score: 'score',
  favorites: 'favcount'
}

export class DanbooruBoard extends Danbooru2 {
  searchPosts(terms: string[], { sort, width, height, ratings }: SearchFilters, page: number | PostCursor, limit: number) {
    const controls = new Map<string, string>()
    if (danbooruOrder[sort]) controls.set('order', danbooruOrder[sort])
    if (width) controls.set('width', `>=${width}`)
    if (height) controls.set('height', `>=${height}`)

    const tags = terms.filter((term) => !controls.has(term.split(':')[0]))
    for (const [name, value] of controls) tags.push(`${name}:${value}`)
    if (!tags.some((term) => /^-?rating:/i.test(term))) tags.push(...ratingTerms('danbooru2', ratings))
    const pagination = typeof page === 'number' ? { page } : { cursor: page }
    return this.posts({ tags, limit, ...pagination })
  }
}

export const safebooru = new DanbooruBoard('https://safebooru.donmai.us')
export const testbooru = new DanbooruBoard('https://testbooru.donmai.us')
