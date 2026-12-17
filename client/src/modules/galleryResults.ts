import { shallowRef } from 'vue'
import type { Post } from '@/modules/safebooru'
import type { FavoriteFacets } from '@/modules/favoriteSearch'
import { rememberTagCategory, tagCategories, type TagCategoryKey } from '@/modules/tagCategories'

/**
 * The posts the gallery has loaded for its search, for the search panel's
 * "tags in these results". Kept while a post from the gallery is open, so
 * the panel over the post still lists them.
 */
export const galleryResults = shallowRef<{ board: string; key: string; posts: Post[] }>()

/**
 * The tags most common among the saved posts Favorites or an album shows, as
 * the server counts them over the whole result, for the same list, with the
 * panel scope they belong to.
 */
export const savedResults = shallowRef<{
  scope: string
  key: string
  facets: FavoriteFacets
  /** Saved posts per board, counted as if no board were chosen. */
  boards: { board: string; count: number }[]
}>()

/** The album its page shows, which the search panel offers as a scope there. */
export const openAlbum = shallowRef<{ id: number; title: string }>()

export interface ResultTag {
  name: string
  category: TagCategoryKey
  /** How many of the loaded posts carry it. */
  local: number
}

const listed: TagCategoryKey[] = ['character', 'copyright', 'artist', 'general']

/**
 * The tags of loaded posts, most common first within each category, without
 * the chosen ones, meta tags and tags every post shares. Categories come with
 * the posts; circles and faults count as general.
 */
export function resultTags(posts: Post[], chosen: string[]): ResultTag[] {
  const skip = new Set(chosen.map((term) => term.replace(/^-/, '')))
  const counts = new Map<string, ResultTag>()
  for (const post of posts) {
    const placed = new Set<string>()
    for (const [category, names] of Object.entries(post.tags)) {
      if (category === 'all' || !Array.isArray(names)) continue
      const key = (tagCategories.find((item) => item.key === category)?.key ?? 'general') as TagCategoryKey
      for (const name of names) {
        if (placed.has(name)) continue
        placed.add(name)
        const tag = counts.get(name)
        if (tag) tag.local++
        else counts.set(name, { name, category: key, local: 1 })
      }
    }
    // Posts without categories (an adapter that does not say) list their tags as general.
    for (const name of post.tags.all ?? []) {
      if (placed.has(name)) continue
      const tag = counts.get(name)
      if (tag) tag.local++
      else counts.set(name, { name, category: 'general', local: 1 })
    }
  }
  return [...counts.values()]
    .filter((tag) => !skip.has(tag.name) && listed.includes(tag.category) && (tag.local < posts.length || posts.length === 1))
    .sort((a, b) => listed.indexOf(a.category) - listed.indexOf(b.category) || b.local - a.local || a.name.localeCompare(b.name))
}

/** Remembers the categories the posts name, so a chosen tag keeps its colour. */
export function rememberPostCategories(posts: Post[]) {
  for (const post of posts) {
    for (const [category, names] of Object.entries(post.tags)) {
      const id = tagCategories.find((item) => item.key === category)?.id
      if (id !== undefined && Array.isArray(names)) for (const name of names) rememberTagCategory(name, id)
    }
  }
}
