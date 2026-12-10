import type { PostComment } from './safebooru'

// Comments under a post, grouped into conversations from the quotes their
// replies start with. Danbooru's reply button writes
// "[quote]NAME said in comment #ID:" so the parent is known by id; older
// Danbooru replies and every Moebooru reply only say "NAME said:", and the
// parent is the author's earlier comment that starts with the quoted text.
// The reply button drops the quoted comment's own quote, so quotes are not
// nested. Threads are one level deep: a reply to a reply stays in the thread
// of its first comment, in time order, and names whom it answers.

/** Danbooru hides comments at or below this score until asked. */
export const hiddenScore = -8

export interface ThreadComment {
  comment: PostComment
  /** The text without the quote that placed it as a reply. */
  body: string
  /** Whom it answers, when that is not the thread's first comment. */
  answers?: string
  /** A quote whose comment is not in the list (deleted for guests, or too old), kept so the reply still reads. */
  quote?: { author: string; text: string }
}

export interface CommentThread {
  /** The first comment, or a stand-in for a deleted one that has replies. */
  root: ThreadComment
  replies: ThreadComment[]
  /** Time of the newest comment in the thread, for ordering. */
  latest: number
}

const leadingQuote = /^\s*\[quote\]\s*([^\n]*?) said(?: in comment #(\d+))?:[ \t]*\r?\n([\s\S]*?)\[\/quote\]\s*/i

const plain = (text: string) => text
  .replace(/\[quote\][\s\S]*?\[\/quote\]/gi, ' ')
  .replace(/\s+/g, ' ')
  .trim()
  .toLowerCase()

const timeOf = (comment: PostComment) => Date.parse(comment.createdAt ?? '') || comment.id

/** Comments, oldest first, as threads ordered by their newest comment, pinned ones first. */
export function commentThreads(comments: PostComment[]): CommentThread[] {
  const byId = new Map(comments.map((comment) => [comment.id, comment]))
  const parentOf = new Map<number, number>()
  const items = new Map<number, ThreadComment>()

  for (const [index, comment] of comments.entries()) {
    const item: ThreadComment = { comment, body: comment.body }
    items.set(comment.id, item)
    const match = leadingQuote.exec(comment.body)
    if (!match) continue
    const [whole, author, id, quoted] = match
    let parent = id ? byId.get(Number(id)) : undefined
    if (!parent && !id) {
      // The older form: the author's latest earlier comment that reads the same.
      const wanted = plain(quoted).slice(0, 60)
      for (let earlier = index - 1; earlier >= 0 && !parent; earlier--) {
        const candidate = comments[earlier]
        if (candidate.author !== author) continue
        const text = plain(candidate.body)
        if (wanted && (text.startsWith(wanted) || wanted.startsWith(text.slice(0, 60)))) parent = candidate
      }
    }
    item.body = comment.body.slice(whole.length)
    if (parent && parent.id !== comment.id) parentOf.set(comment.id, parent.id)
    else item.quote = { author, text: quoted.trim() }
  }

  const rootOf = (id: number) => {
    const seen = new Set<number>()
    let current = id
    while (parentOf.has(current) && !seen.has(current)) {
      seen.add(current)
      current = parentOf.get(current)!
    }
    return current
  }

  const threads = new Map<number, CommentThread>()
  for (const comment of comments) {
    const rootId = rootOf(comment.id)
    let thread = threads.get(rootId)
    if (!thread) {
      thread = { root: items.get(rootId)!, replies: [], latest: 0 }
      threads.set(rootId, thread)
    }
    if (comment.id !== rootId) {
      const item = items.get(comment.id)!
      const parentId = parentOf.get(comment.id)
      if (parentId !== undefined && parentId !== rootId) item.answers = byId.get(parentId)?.author
      thread.replies.push(item)
    }
    if (!comment.deleted) thread.latest = Math.max(thread.latest, timeOf(comment))
  }

  // A deleted comment stays only as the start of a thread that has live replies.
  return [...threads.values()]
    .map((thread) => ({ ...thread, replies: thread.replies.filter((reply) => !reply.comment.deleted) }))
    .filter((thread) => !thread.root.comment.deleted || thread.replies.length)
    .sort((a, b) => Number(b.root.comment.sticky) - Number(a.root.comment.sticky) || a.latest - b.latest)
}

/** Removes quote blocks, innermost first, as Danbooru does before quoting a comment. */
function withoutQuotes(text: string) {
  let previous
  let current = text
  do {
    previous = current
    current = current.replace(/\[quote\](?:(?!\[quote\])[\s\S])*?\[\/quote\]/gi, '')
  } while (current !== previous)
  return current.trim()
}

/** The quote Danbooru's reply button writes, which places the reply here and on the board. */
export function replyQuote(comment: PostComment) {
  return `[quote]\n${comment.author} said in comment #${comment.id}:\n\n${withoutQuotes(comment.body)}\n[/quote]\n\n`
}
