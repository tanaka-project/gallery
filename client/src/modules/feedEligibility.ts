import type { SavedSearch } from '@/modules/activity'
import { boardSearch, searchOrder } from '@/modules/searchQuery'

/**
 * Only chronological newest-first searches belong in the Feed.
 * Ranked, ascending, or random queries (order:score, order:random, etc.)
 * would mix old posts out of sequence.
 */
export function isFeedEligible(search: SavedSearch): boolean {
  const { terms } = boardSearch({ ...search })
  const order = searchOrder(terms)
  if (order && order !== 'id_desc') return false
  if (terms.some((term) => /^(?:ordfav|ordfavgroup|ordvote|ordpool|random):/i.test(term))) return false
  return true
}
