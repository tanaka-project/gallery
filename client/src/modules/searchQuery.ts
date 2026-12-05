export const searchSortOptions = [
  { value: 'newest', label: 'Newest' },
  { value: 'oldest', label: 'Oldest' },
  { value: 'score', label: 'Highest score' },
  { value: 'favorites', label: 'Most favorited' }
] as const

export type SearchSort = typeof searchSortOptions[number]['value']

export interface SearchFilters {
  sort: SearchSort
  width?: number
  height?: number
}

export const tagLimit = 3

export function parseTagQuery(value: unknown): string[] {
  return typeof value === 'string' ? value.trim().split(/\s+/).filter(Boolean) : []
}

export function tagName(value: string) {
  return value.startsWith('-') ? value.slice(1) : value
}

export function displayTag(value: string) {
  return tagName(value).replaceAll('_', ' ')
}

export function canonicalTag(value: string, excluded = false) {
  const name = tagName(value.trim()).trim().replace(/\s+/g, '_').toLowerCase()
  if (!name || name.startsWith('-')) return ''
  return (excluded || value.trim().startsWith('-') ? '-' : '') + name
}

export function tagCount(terms: string[]) {
  return terms.filter((value) => !/^[a-z][a-z0-9_]*:/i.test(tagName(value))).length
}

function positiveDimension(value: unknown) {
  if (typeof value !== 'string' && typeof value !== 'number') return
  const text = String(value).trim()
  if (!/^\d+$/.test(text)) return
  const number = Number(text)
  return Number.isSafeInteger(number) && number > 0 ? number : undefined
}

export function searchFilters(query: Record<string, unknown>): SearchFilters {
  const order = searchSortOptions.find((option) => option.value === query.sort)
  return {
    sort: order?.value ?? 'newest',
    width: positiveDimension(query.width),
    height: positiveDimension(query.height)
  }
}

export function searchFilterParams({ sort, width, height }: SearchFilters) {
  return {
    sort: sort === 'newest' ? undefined : sort,
    width: width?.toString(),
    height: height?.toString()
  }
}
