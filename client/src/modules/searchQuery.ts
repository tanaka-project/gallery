import { computed } from 'vue'
import { useLocalStorage } from '@vueuse/core'

export const searchSortOptions = [
  { value: 'newest', label: 'Newest' },
  { value: 'oldest', label: 'Oldest' },
  { value: 'score', label: 'Highest score' },
  { value: 'favorites', label: 'Most favorited' }
] as const

export type SearchSort = typeof searchSortOptions[number]['value']

// Values follow zen-bridge's ratings. Moebooru has a single "s" for both
// general and sensitive posts.
export const ratingOptions = [
  { value: 'safe', label: 'General', danbooru: 'g', moebooru: 's' },
  { value: 'sensitive', label: 'Sensitive', danbooru: 's', moebooru: 's' },
  { value: 'questionable', label: 'Questionable', danbooru: 'q', moebooru: 'q' },
  { value: 'explicit', label: 'Explicit', danbooru: 'e', moebooru: 'e' }
] as const

export type SearchRating = typeof ratingOptions[number]['value']

/** General and Sensitive, as Safebooru shows: the ratings until the user picks others. */
export const boardRatings: SearchRating[] = ['safe', 'sensitive']

/**
 * The user's ratings for a board search whose URL names none (Content &
 * filters): either the ones last searched, or a fixed choice. This device
 * keeps them, like the blurred ratings.
 */
export const ratingPreference = useLocalStorage<{ remember: boolean; ratings: SearchRating[]; last: SearchRating[] }>(
  'tanaka-search-ratings',
  { remember: false, ratings: [...boardRatings], last: [...boardRatings] },
  { mergeDefaults: true }
)

/**
 * The ratings a board search shows when its URL names none. A URL leaves out
 * the rating when it matches, so the gallery link, a tag's link and Home all
 * search the user's ratings, and a shared link shows its reader theirs.
 */
export const defaultRatings = computed<SearchRating[]>(() => {
  const { remember, ratings, last } = ratingPreference.value
  const chosen = remember ? last : ratings
  return ratingOptions.map((option) => option.value).filter((rating) => chosen.includes(rating))
})

/** Keeps a board search's ratings as the last ones, while they are remembered. */
export function rememberRatings(ratings: SearchRating[] | undefined) {
  if (!ratingPreference.value.remember) return
  const next = ratings ?? ratingOptions.map((option) => option.value)
  if (next.join(',') !== ratingPreference.value.last.join(',')) ratingPreference.value = { ...ratingPreference.value, last: next }
}

export interface SearchFilters {
  sort: SearchSort
  width?: number
  height?: number
  /** Allowed ratings; undefined allows every rating. */
  ratings?: SearchRating[]
}

export function parseTagQuery(value: unknown): string[] {
  return typeof value === 'string' ? value.trim().split(/\s+/).filter(Boolean) : []
}

export function tagName(value: string) {
  return value.startsWith('-') ? value.slice(1) : value
}

// Faces such as +_+, @_@, o_o and 6_9 are one character, an underscore and
// one character: their underscores are the eyes and mouth, so they keep them.
export function displayTag(value: string) {
  const name = tagName(value)
  return /^[^\s_]_[^\s_]$/u.test(name) ? name : name.replaceAll('_', ' ')
}

export function canonicalTag(value: string, excluded = false) {
  const name = tagName(value.trim()).trim().replace(/\s+/g, '_').toLowerCase()
  if (!name || name.startsWith('-')) return ''
  return (excluded || value.trim().startsWith('-') ? '-' : '') + name
}

/**
 * Toggles a tag in a search: included adds or drops "tag", excluded adds or
 * drops "-tag". Adding one form replaces the other.
 */
export function toggleSearchTerm(terms: string[], tag: string, excluded: boolean) {
  const name = tagName(tag)
  const wanted = (excluded ? '-' : '') + name
  const present = terms.includes(wanted)
  const rest = terms.filter((term) => tagName(term) !== name)
  return present ? rest : [...rest, wanted]
}

/** Whether a search includes the tag (1), excludes it (-1) or leaves it out (0). */
export function searchTermState(terms: string[], tag: string) {
  const name = tagName(tag)
  if (terms.includes(name)) return 1
  if (terms.includes('-' + name)) return -1
  return 0
}

function positiveDimension(value: unknown) {
  if (typeof value !== 'string' && typeof value !== 'number') return
  const text = String(value).trim()
  if (!/^\d+$/.test(text)) return
  const number = Number(text)
  return Number.isSafeInteger(number) && number > 0 ? number : undefined
}

export function parseRatings(value: unknown): SearchRating[] | undefined {
  const requested = typeof value === 'string' ? value.split(',') : Array.isArray(value) ? value : []
  const ratings = ratingOptions.map((option) => option.value).filter((rating) => requested.includes(rating))
  return ratings.length && ratings.length < ratingOptions.length ? ratings : undefined
}

/**
 * A URL, pin or recent search without a rating searches the user's default
 * ratings. Saved searches name every rating they allow, all four included;
 * older ones without the field take the default too.
 */
export function searchFilters(query: Record<string, unknown>): SearchFilters {
  const order = searchSortOptions.find((option) => option.value === query.sort)
  const missing = parseRatings(defaultRatings.value)
  return {
    sort: order?.value ?? 'newest',
    width: positiveDimension(query.width),
    height: positiveDimension(query.height),
    ratings: query.rating === undefined ? missing && [...missing] : parseRatings(query.rating)
  }
}

export function searchFilterParams({ sort, width, height, ratings }: SearchFilters) {
  return {
    sort: sort === 'newest' ? undefined : sort,
    width: width?.toString(),
    height: height?.toString(),
    rating: ratingParam(ratings)
  }
}

/** Every rating is written out (`undefined` means all), and the user's default is left out of the URL. */
function ratingParam(ratings?: SearchRating[]) {
  const all = ratingOptions.map((option) => option.value).join(',')
  if (!ratings) return all === defaultRatings.value.join(',') ? undefined : all
  const chosen = ratingOptions.map((option) => option.value).filter((rating) => ratings.includes(rating))
  return chosen.join(',') === defaultRatings.value.join(',') ? undefined : chosen.join(',')
}

/** Search terms that limit results to the allowed ratings on a board family. */
export function ratingTerms(family: 'danbooru2' | 'moebooru', ratings?: SearchRating[]) {
  if (!ratings) return []
  const allowed = ratingOptions.filter((option) => ratings.includes(option.value))
  if (family === 'danbooru2') return [`rating:${allowed.map((option) => option.danbooru).join(',')}`]
  const codes = new Set<string>(allowed.map((option) => option.moebooru))
  return ['s', 'q', 'e'].filter((code) => !codes.has(code)).map((code) => `-rating:${code}`)
}

const legacyOrder: Partial<Record<SearchSort, string>> = { oldest: 'id', score: 'score', favorites: 'favcount' }

/** The metatag name of a term: "order" for "order:score" and "-order:score". */
export function metatagName(term: string) {
  return /^-?([a-z][a-z0-9_]*):/i.exec(term)?.[1]?.toLowerCase()
}

/**
 * A board search's terms and filters from a URL or a saved search. Sort, width
 * and height used to be parameters of their own; they are metatags now and
 * live in the terms (order:score, width:>=1920), so a pin keeps them like any
 * tag. Older links, pins and recent searches still carry the parameters and
 * are folded in here; a metatag already in the tags wins.
 */
export function boardSearch(query: Record<string, unknown>) {
  const terms = parseTagQuery(query.tags)
  const { sort, width, height, ratings } = searchFilters(query)
  const named = new Set(terms.map(metatagName))
  const order = legacyOrder[sort]
  if (order && !named.has('order')) terms.push(`order:${order}`)
  if (width && !named.has('width')) terms.push(`width:>=${width}`)
  if (height && !named.has('height')) terms.push(`height:>=${height}`)
  return { terms, filters: { sort: 'newest', ratings } as SearchFilters }
}

/** Whether a URL still names sort, width or height as parameters of their own. */
export function hasLegacyFilters(query: Record<string, unknown>) {
  return ['sort', 'width', 'height'].some((name) => query[name] !== undefined)
}

/** The board order a search's terms ask for ("score", "id"), if any. */
export function searchOrder(terms: string[]) {
  const term = terms.find((item) => metatagName(item) === 'order' && !item.startsWith('-'))
  return term?.slice(term.indexOf(':') + 1).toLowerCase()
}
