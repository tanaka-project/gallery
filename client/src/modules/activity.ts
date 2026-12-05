import { resolveBoard } from '@/modules/boards'
import { useAuthStore } from '@/stores/auth'
import { displayTag, parseTagQuery, searchFilterParams, searchFilters } from '@/modules/searchQuery'
import { tanakaRequest } from '@/modules/tanakaApi'

type Board = 'safebooru' | 'testbooru'

export interface SavedSearch {
  kind: 'search'
  board: Board
  tags?: string
  sort?: string
  width?: number
  height?: number
}

export interface ViewedPost {
  kind: 'post'
  board: Board
  postId: number
}

interface ActivityDates {
  seenAt?: string
  pinnedAt?: string
}

export interface Activity {
  searches: (SavedSearch & ActivityDates)[]
  posts: (ViewedPost & ActivityDates)[]
  pinned: (SavedSearch & ActivityDates)[]
}

const pendingActivity = new Set<Promise<void>>()

export function savedSearch(query: Record<string, unknown>): SavedSearch | undefined {
  const board = resolveBoard(query.board)?.accountBoard
  if (!board) return
  const tags = parseTagQuery(query.tags).join(' ')
  const { sort, width, height } = searchFilters(query)
  if (!tags && sort === 'newest' && !width && !height) return
  return {
    kind: 'search',
    board,
    tags: tags || undefined,
    sort: sort === 'newest' ? undefined : sort,
    width,
    height
  }
}

export function searchLink(search: SavedSearch) {
  return {
    name: 'posts',
    query: {
      board: search.board === 'testbooru' ? 'testbooru' : undefined,
      tags: search.tags || undefined,
      ...searchFilterParams(searchFilters({ ...search }))
    }
  }
}

export function activityPostLink(post: ViewedPost) {
  return {
    name: 'post',
    params: { id: post.postId },
    query: { board: post.board === 'testbooru' ? 'testbooru' : undefined }
  }
}

export function boardLabel(board: Board) {
  return board === 'testbooru' ? 'Testbooru' : 'Safebooru'
}

export function searchLabel(search: SavedSearch) {
  return parseTagQuery(search.tags).map((tag) => (tag.startsWith('-') ? 'not ' : '') + displayTag(tag)).join(', ') || 'All posts'
}

export function searchKey(search: SavedSearch) {
  return JSON.stringify(searchLink(search).query)
}

export async function loadActivity() {
  await Promise.all(pendingActivity)
  return tanakaRequest<Activity>('/activity')
}

export function recordActivity(activity: SavedSearch | ViewedPost) {
  const auth = useAuthStore()
  const originalUser = auth.user?.id
  const pending = auth.ensureSession().then(async () => {
    if (!auth.user || (originalUser !== undefined && originalUser !== auth.user.id)) return
    await tanakaRequest('/activity', 'POST', activity, auth.csrfToken).catch(() => {})
  }).finally(() => { pendingActivity.delete(pending) })
  pendingActivity.add(pending)
}

export function setPinned(search: SavedSearch, pinned: boolean, csrfToken: string) {
  return tanakaRequest<{ pinned: boolean }>('/activity/pin', 'PUT', { ...search, pinned }, csrfToken)
}
