import { dbAll, dbGet, dbWrite, stores } from '@/modules/offlineDb'
import type { Post } from '@/modules/safebooru'

// Post metadata read from boards, kept for a week so that revisiting favorites,
// albums or recents does not ask the boards again. Stored in the settings store
// under `post|board|id`. Cleared when the account changes.

const ttl = 7 * 24 * 60 * 60 * 1000
const prefix = 'post|'

interface Stored {
  key: string
  post: Post
  at: number
}

function keyOf(board: string, postId: number) {
  return `${prefix}${board}|${postId}`
}

/** The fresh stored posts among those asked for, keyed by `board:postId`. */
export async function storedPosts(items: { board: string; postId: number }[]) {
  const found = new Map<string, Post>()
  await Promise.all(items.map(async ({ board, postId }) => {
    const row = await dbGet<Stored>(stores.settings, keyOf(board, postId)).catch(() => undefined)
    if (row && Date.now() - row.at < ttl) found.set(`${board}:${postId}`, row.post)
  }))
  return found
}

export async function storePosts(posts: { board: string; postId: number; post: Post }[]) {
  if (!posts.length) return
  const at = Date.now()
  await dbWrite(stores.settings, (store) => {
    for (const { board, postId, post } of posts) store.put({ key: keyOf(board, postId), post, at } satisfies Stored)
  }).catch(() => {
    // A full or blocked store only costs a later request.
  })
}

export async function clearPostCache() {
  const rows = (await dbAll<{ key: string }>(stores.settings).catch(() => [] as { key: string }[]))
    .filter((row) => row.key.startsWith(prefix))
  await dbWrite(stores.settings, (store) => {
    for (const row of rows) store.delete(row.key)
  }).catch(() => {})
}
