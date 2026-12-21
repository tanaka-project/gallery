import type { Board } from '@/modules/boards'
import type { ArtistCommentary } from '@/modules/safebooru'

// The viewer starts this session-cached read once it has a post to show.

const requests = new Map<string, Promise<ArtistCommentary | undefined>>()
const settled = new Map<string, ArtistCommentary | undefined>()
const limit = 300

const keyOf = (board: Board, postId: number) => `${board.key}/${postId}`

/** What an earlier read found, available at once; `known` is false while none has finished. */
export function knownCommentary(board: Board, postId: number) {
  const key = keyOf(board, postId)
  return { known: settled.has(key), value: settled.get(key) }
}

/** The commentary of a post, or undefined when there is none or the board does not say. */
export function loadCommentary(board: Board, postId: number) {
  const key = keyOf(board, postId)
  let request = requests.get(key)
  if (!request) {
    const read = board.artistCommentary
    request = (read ? read(postId) : Promise.resolve(undefined)).then(
      (value) => {
        settled.set(key, value)
        return value
      },
      () => {
        // A failed read is tried again next time.
        requests.delete(key)
        return undefined
      }
    )
    requests.set(key, request)
    if (requests.size > limit) {
      const oldest = requests.keys().next().value
      if (oldest !== undefined) {
        requests.delete(oldest)
        settled.delete(oldest)
      }
    }
  }
  return request
}
