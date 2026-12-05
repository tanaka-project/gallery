import { boardForLibrary, boardQuery } from '@/modules/boards'
import type { Post } from '@/modules/safebooru'

export interface AlbumItem {
  board: string
  postId: number
}

export interface Album {
  id: number
  title: string
  shareToken: string | null
  coverBoard?: string | null
  coverPostId?: number | null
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
  const board = boardForLibrary(item.board)
  return {
    name: 'post',
    params: { id: item.postId },
    query: { board: board ? boardQuery(board.id) : item.board }
  }
}

export function albumBoardName(board: string) {
  return boardForLibrary(board)?.label ?? 'Unknown board'
}

function publicPreview(post: Post, custom: boolean) {
  if (post.active === false) return
  const image = post.files.preview || post.files.sample
  if (!image) return
  try {
    const source = new URL(image)
    if (custom && (source.protocol === 'http:' || source.protocol === 'https:')) return source.href
    if (source.protocol === 'https:' && source.hostname.endsWith('.donmai.us')) return source.href
  } catch {
    // The upstream may omit or return an invalid URL.
  }
}

export async function albumPreviews(items: AlbumItem[]) {
  const byBoard = new Map<string, Set<number>>()
  for (const { board, postId } of items) {
    const ids = byBoard.get(board) ?? new Set<number>()
    ids.add(postId)
    byBoard.set(board, ids)
  }
  const requests = Array.from(byBoard, ([key, postIds]) => {
    const board = boardForLibrary(key)
    if (!board) return []
    const ids = [...postIds]
    const size = board.family === 'danbooru2' ? 30 : 1
    return Array.from({ length: Math.ceil(ids.length / size) }, async (_, index) => {
      const batch = ids.slice(index * size, (index + 1) * size)
      const posts = board.family === 'danbooru2'
        ? await board.posts([`id:${batch.join(',')}`], batch.length)
        : [await board.post(batch[0])]
      return posts.flatMap((post) => {
        const url = batch.includes(post.id) && publicPreview(post, key.startsWith('profile-'))
        return url ? [[albumItemKey({ board: key, postId: post.id }), url] as const] : []
      })
    })
  }).flat()
  const results = await Promise.allSettled(requests)
  return {
    previews: Object.fromEntries(results.flatMap((result) => result.status === 'fulfilled' ? result.value : [])),
    failed: results.some((result) => result.status === 'rejected')
  }
}
