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
      const posts = board.family === 'danbooru2'
        ? await board.posts([`id:${batch.join(',')}`], batch.length)
        : [await board.post(batch[0])]
      return posts.flatMap((post) => batch.includes(post.id) ? [[albumItemKey({ board: key, postId: post.id }), post] as const] : [])
    })
  }).flat()
  const results = await Promise.allSettled(requests)
  return {
    posts: Object.fromEntries(results.flatMap((result) => result.status === 'fulfilled' ? result.value : [])) as Record<string, Post>,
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
