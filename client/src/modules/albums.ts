import { safebooru, testbooru, type Post } from '@/modules/safebooru'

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
  return {
    name: 'post',
    params: { id: item.postId },
    query: { board: item.board === testbooru.base ? 'testbooru' : undefined }
  }
}

export function albumBoardName(board: string) {
  if (board === safebooru.base) return 'Safebooru'
  if (board === testbooru.base) return 'Testbooru'
  return 'Unknown board'
}

function publicPreview(post: Post) {
  if (post.active === false) return
  const image = post.files.preview || post.files.sample
  if (!image) return
  try {
    const source = new URL(image)
    if (source.protocol === 'https:' && source.hostname.endsWith('.donmai.us')) return source.href
  } catch {
    // The upstream may omit or return an invalid URL.
  }
}

export async function albumPreviews(items: AlbumItem[]) {
  const requests = [safebooru, testbooru].flatMap((board) => {
    const ids = [...new Set(items.filter((item) => item.board === board.base).map((item) => item.postId))]
    return Array.from({ length: Math.ceil(ids.length / 30) }, async (_, index) => {
      const batch = ids.slice(index * 30, (index + 1) * 30)
      const posts = await board.posts({ tags: [`id:${batch.join(',')}`], limit: batch.length })
      return posts.flatMap((post) => {
        const url = batch.includes(post.id) && publicPreview(post)
        return url ? [[albumItemKey({ board: board.base, postId: post.id }), url] as const] : []
      })
    })
  })
  const results = await Promise.allSettled(requests)
  return {
    previews: Object.fromEntries(results.flatMap((result) => result.status === 'fulfilled' ? result.value : [])),
    failed: results.some((result) => result.status === 'rejected')
  }
}
