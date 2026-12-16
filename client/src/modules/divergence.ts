import type { Activity, SavedSearch } from './activity'

export const steinsGate = '1048596'

function searchFields({ board, tags, sort, width, height, rating }: SavedSearch) {
  return [board, tags, sort, width, height, rating]
}

export function divergence({ posts, searches, pinned }: Activity) {
  if (!posts.length && !searches.length && !pinned.length) return '0000000'

  // Keep section boundaries and order, independent of timestamps and JSON key order.
  const snapshot = JSON.stringify([
    posts.map(({ board, postId }) => [board, postId]),
    searches.map(searchFields),
    pinned.map(searchFields)
  ])
  // FNV-1a over UTF-16 code units. Reserve the top 1% for Steins Gate.
  let hash = 2166136261
  for (let i = 0; i < snapshot.length; i++) {
    hash = Math.imul(hash ^ snapshot.charCodeAt(i), 16777619)
  }
  const fraction = (hash >>> 0) / 2 ** 32
  if (fraction >= .99) return steinsGate
  return String(1 + Math.floor(fraction / .99 * 999999)).padStart(7, '0')
}
