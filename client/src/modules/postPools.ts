import type { PoolInfo, Post } from '@/modules/safebooru'

/**
 * The pools named on a post itself: Moebooru lists their bare ids. Danbooru no
 * longer says, so its pools are asked of the board by post.
 */
export function postPoolIds(post: Post): number[] {
  const ids = (post.pools ?? []).flatMap((entry) => {
    const match = /^(?:pool:)?(\d+)$/.exec(entry)
    return match ? [Number(match[1])] : []
  })
  return [...new Set(ids)]
}

const loaded = new Map<string, Promise<PoolInfo[]>>()

/**
 * A post's pools, read once per board and post for as long as the page lives,
 * so coming back to a post does not ask the board again. A failed read gives
 * no pools and is asked again next time.
 */
export function loadPostPools(board: { postPools: (post: Post) => Promise<PoolInfo[]> }, boardKey: string, post: Post) {
  const key = `${boardKey}:${post.id}`
  let found = loaded.get(key)
  if (!found) {
    found = board.postPools(post).catch(() => {
      loaded.delete(key)
      return []
    })
    loaded.set(key, found)
  }
  return found
}
