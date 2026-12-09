import { BoardHttpError, BoardNotFoundError } from 'zen-bridge'
import { boardLabel, ensureBoard, postLink } from '@/modules/boards'
import { thumbnail } from '@/modules/preferences'
import type { Post } from '@/modules/safebooru'

export interface AlbumItem {
  board: string
  postId: number
}

export interface Album {
  id: number
  title: string
  shareToken: string | null
  covers?: AlbumItem[]
}

export interface SharedAlbum {
  title: string
  items: AlbumItem[]
}

export type AlbumDetail = Album & SharedAlbum

export const albumsApi = '/albums'

export function albumItemKey(item: AlbumItem) {
  return `${item.board}:${item.postId}`
}

export function albumPostLink(item: AlbumItem) {
  return postLink(item.board, item.postId)
}

export function albumBoardName(board: string) {
  return boardLabel(board)
}

export function publicPreview(post: Post, size: 'small' | 'medium' = 'medium') {
  if (post.active === false) return
  const image = thumbnail(post, size)
  if (!image) return
  try {
    const source = new URL(image)
    if (source.protocol === 'http:' || source.protocol === 'https:') return source.href
  } catch {
    // The upstream may omit or return an invalid URL.
  }
}

/** Loads posts named by board and ID, batching ID lookups where the board allows it. */
export async function fetchPosts(items: AlbumItem[]) {
  const byBoard = new Map<string, Set<number>>()
  for (const { board, postId } of items) {
    const ids = byBoard.get(board) ?? new Set<number>()
    ids.add(postId)
    byBoard.set(board, ids)
  }
  const resolved = await Promise.all(Array.from(byBoard.keys(), (key) => ensureBoard(key)))
  const requests = Array.from(byBoard, ([key, postIds], at) => {
    const board = resolved[at]
    if (!board || board.aggregate) return [Promise.reject(new Error('Unknown board.'))]
    const ids = [...postIds]
    const size = board.family === 'danbooru2' ? 30 : 1
    return Array.from({ length: Math.ceil(ids.length / size) }, async (_, index) => {
      const batch = ids.slice(index * size, (index + 1) * size)
      const keyOf = (postId: number) => albumItemKey({ board: key, postId })
      try {
        // Danbooru leaves deleted posts out of a search unless asked.
        const posts = board.family === 'danbooru2'
          ? await board.posts([`id:${batch.join(',')}`, 'status:any'], batch.length)
          : [await board.post(batch[0])]
        const found = posts.filter((post) => batch.includes(post.id))
        const seen = new Set(found.map((post) => post.id))
        return {
          found: found.map((post) => [keyOf(post.id), post] as const),
          // A board that answered without a post no longer has it to show.
          gone: batch.filter((postId) => !seen.has(postId)).map(keyOf)
        }
      } catch (error) {
        if (error instanceof BoardNotFoundError || (error instanceof BoardHttpError && error.status === 404)) {
          return { found: [], gone: batch.map(keyOf) }
        }
        throw error
      }
    })
  }).flat()
  const results = await Promise.allSettled(requests)
  const settled = results.flatMap((result) => result.status === 'fulfilled' ? [result.value] : [])
  return {
    posts: Object.fromEntries(settled.flatMap((result) => result.found)) as Record<string, Post>,
    /** Keys of posts the board answered for but no longer has. */
    gone: settled.flatMap((result) => result.gone),
    failed: results.some((result) => result.status === 'rejected')
  }
}

export async function albumPreviews(items: AlbumItem[], size: 'small' | 'medium' = 'medium') {
  const { posts, failed } = await fetchPosts(items)
  const previews: Record<string, string> = {}
  for (const [key, post] of Object.entries(posts)) {
    const url = publicPreview(post, size)
    if (url) previews[key] = url
  }
  return { previews, posts, failed }
}
