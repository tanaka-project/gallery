import { Danbooru2, Moebooru, type Post, type PostCursor } from 'zen-bridge'
import { ratingTerms, type SearchFilters, type SearchSort } from '@/modules/searchQuery'

export type { Post, PostCursor, TagSuggestion } from 'zen-bridge'

const danbooruOrder: Record<SearchSort, string> = {
  newest: '',
  oldest: 'id',
  score: 'score',
  favorites: 'favcount'
}

/** A file uploaded without a post, shaped as a post with no tags for the tiles. */
function assetPost(value: unknown): Post | undefined {
  const data = value as { id?: unknown; md5?: unknown; image_width?: unknown; image_height?: unknown; variants?: unknown }
  if (typeof data?.id !== 'number' || !Array.isArray(data.variants)) return
  const variants = data.variants as { type?: unknown; url?: unknown }[]
  const url = (type: string) => {
    const found = variants.find((variant) => variant.type === type)?.url
    return typeof found === 'string' ? found : undefined
  }
  return {
    id: data.id,
    md5: typeof data.md5 === 'string' ? data.md5 : '',
    rating: 'safe',
    votes: { up: 0, down: 0, score: 0 },
    files: { preview: url('360x360') ?? url('180x180'), sample: url('720x720'), full: url('original') },
    dimensions: { width: Number(data.image_width) || 0, height: Number(data.image_height) || 0 },
    tagCount: { all: 0 },
    tags: { all: [] }
  }
}

/** The category of the exactly named tag among a board's rows. */
function categoryOf(rows: unknown, name: string, field: 'category' | 'type') {
  const row = (Array.isArray(rows) ? rows : []).find((item) => item?.name === name)
  const value = row?.[field]
  return typeof value === 'number' ? value : undefined
}

export class MoebooruBoard extends Moebooru {
  /** Moebooru numbers artist, copyright and character as Danbooru does; its 5 and 6 are circles and faults. */
  async tagCategory(name: string) {
    const query = new URLSearchParams({ name, limit: '20' })
    const category = categoryOf(await this.fetch('/tag.json?' + query), name, 'type')
    return category !== undefined && [0, 1, 3, 4].includes(category) ? category : undefined
  }
}

export class DanbooruBoard extends Danbooru2 {
  async tagCategory(name: string) {
    const query = new URLSearchParams({ 'search[name]': name, only: 'name,category', limit: '1' })
    return categoryOf(await this.fetch('/tags.json?' + query), name, 'category')
  }

  /** Categories of several tags in one request; tags the board lacks are left out. */
  async tagCategories(names: string[]) {
    const query = new URLSearchParams({ 'search[name_comma]': names.join(','), only: 'name,category', limit: String(names.length) })
    const rows = await this.fetch('/tags.json?' + query)
    const found = new Map<string, number>()
    for (const row of Array.isArray(rows) ? rows : []) {
      if (typeof row?.name === 'string' && typeof row.category === 'number') found.set(row.name, row.category)
    }
    return found
  }

  /** Media assets by id, the pictures behind "!asset" in wiki pages. */
  async mediaAssets(ids: number[]) {
    const query = new URLSearchParams({ 'search[id]': ids.join(','), limit: String(ids.length) })
    const rows = await this.fetch('/media_assets.json?' + query)
    return (Array.isArray(rows) ? rows : []).map(assetPost).filter((post): post is Post => Boolean(post))
  }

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

