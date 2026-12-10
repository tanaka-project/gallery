import { ref } from 'vue'
import type { Board } from '@/modules/boards'
import type { PostComment, PostComments } from '@/modules/safebooru'

// A post's comments are read once per post and kept for the session, like the
// artist's commentary. The post page starts the read together with the post,
// so the count in the facts pill is usually known when the pill is drawn and
// the pill does not change width afterwards.

const requests = new Map<string, Promise<PostComments | undefined>>()
const settled = new Map<string, PostComments | undefined>()
const limit = 300

const keyOf = (board: Board, postId: number) => `${board.key}/${postId}`

/** What an earlier read found, available at once; `known` is false while none has finished. */
export function knownComments(board: Board, postId: number) {
  const key = keyOf(board, postId)
  return { known: settled.has(key), value: settled.get(key) }
}

/** The comments a reader sees: deleted ones are only kept to place replies to them. */
export function visibleCount(found: PostComments | undefined) {
  return found ? found.comments.filter((comment) => !comment.deleted).length : 0
}

/** The comments of a post, or undefined when the read failed. */
export function loadComments(board: Board, postId: number) {
  const key = keyOf(board, postId)
  let request = requests.get(key)
  if (!request) {
    request = board.comments(postId).then(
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

/** Counts writes made here, so the page reads the changed list again. */
export const commentsVersion = ref(0)

function change(board: Board, postId: number, edit: (list: PostComment[]) => PostComment[]) {
  const key = keyOf(board, postId)
  const found = settled.get(key) ?? { comments: [], capped: false }
  const next = { ...found, comments: edit(found.comments) }
  settled.set(key, next)
  requests.set(key, Promise.resolve(next))
  commentsVersion.value++
}

/** A comment written from Tanaka, shown at once without reading the list again. */
export function addComment(board: Board, postId: number, comment: PostComment) {
  change(board, postId, (list) => [...list.filter((item) => item.id !== comment.id), comment].sort((a, b) => a.id - b.id))
}

/** A comment deleted from Tanaka; it stays only as the start of a thread with replies. */
export function markCommentDeleted(board: Board, postId: number, commentId: number) {
  change(board, postId, (list) => list.map((item) => item.id === commentId ? { ...item, deleted: true } : item))
}
