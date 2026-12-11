import type { PoolInfo, Post } from '@/modules/safebooru'

/**
 * The pools a post belongs to. Danbooru lists them as "pool:123", Moebooru as
 * the bare id; anything else is left out.
 */
export function postPoolIds(post: Post): number[] {
  const ids = (post.pools ?? []).flatMap((entry) => {
    const match = /^(?:pool:)?(\d+)$/.exec(entry)
    return match ? [Number(match[1])] : []
  })
  return [...new Set(ids)]
}

const loaded = new Map<string, Promise<PoolInfo | undefined>>()

/**
 * A pool with the ids of its posts, read once per board and pool for as long as
 * the page lives, so stepping from post to post in a pool asks the board once.
 * A pool that could not be read resolves to nothing and is asked again next time.
 */
export function loadPool(board: { pool: (id: number) => Promise<PoolInfo | undefined> }, boardKey: string, id: number) {
  const key = `${boardKey}:${id}`
  let found = loaded.get(key)
  if (!found) {
    found = board.pool(id).catch(() => {
      loaded.delete(key)
      return undefined
    })
    loaded.set(key, found)
  }
  return found
}
