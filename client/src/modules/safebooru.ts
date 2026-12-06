import { Danbooru2, type Post, type PostCursor } from 'zen-bridge'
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

export class DanbooruBoard extends Danbooru2 {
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

