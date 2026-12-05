import { computed, shallowRef, watch } from 'vue'
import ZenBridge, { Moebooru } from 'zen-bridge'
import { DanbooruBoard, safebooru, testbooru, type Post, type PostCursor } from '@/modules/safebooru'
import { tanakaRequest } from '@/modules/tanakaApi'
import { useAuthStore } from '@/stores/auth'
import type { SearchFilters } from '@/modules/searchQuery'

export type BoardFamily = 'danbooru2' | 'moebooru'

interface BoardDefinition {
  id: string
  base: string
  family: BoardFamily
  archived?: boolean
}

const defaults: BoardDefinition[] = [
  { id: 'safebooru', base: safebooru.base, family: 'danbooru2' },
  { id: 'testbooru', base: testbooru.base, family: 'danbooru2' },
  { id: 'danbooru', base: 'https://danbooru.donmai.us', family: 'danbooru2' }
]

const defaultNames: Record<string, string> = {
  safebooru: 'Safebooru',
  testbooru: 'Testbooru',
  danbooru: 'Danbooru'
}

const profileBoards = shallowRef<BoardDefinition[]>([])
let requestedUser: number | undefined
let pendingProfile: Promise<void> | undefined

export function boardBase(input: string) {
  try {
    const url = new URL(input.trim())
    if ((url.protocol === 'https:' || url.protocol === 'http:') &&
        !url.username && !url.password && !url.search && !url.hash) {
      return url.origin + url.pathname.replace(/\/+$/, '')
    }
  } catch {
    // Only absolute board URLs are supported.
  }
}

// Profile boards rarely send CORS headers, so their API is read through the
// owner's Tanaka session. Media still loads straight from the board.
function proxyBase(id: string) {
  return `${location.origin}/tanaka-api/profile/boards/${encodeURIComponent(id)}/api`
}

function mediaFixer(apiBase: string, base: string) {
  const fix = (url?: string) => {
    if (!url) return url
    if (url.startsWith(apiBase + '/')) return base + url.slice(apiBase.length)
    if (url.startsWith(location.origin + '/')) return new URL(url.slice(location.origin.length), base).href
    return url
  }
  return (post: Post): Post => ({
    ...post,
    files: { ...post.files, full: fix(post.files.full), preview: fix(post.files.preview), sample: fix(post.files.sample) }
  })
}

function connectBoard(definition: BoardDefinition) {
  const { id, base, family } = definition
  const label = defaultNames[id] ?? base.replace(/^https?:\/\//, '')
  const danbooru = family === 'danbooru2'
  const apiBase = id.startsWith('profile-') ? proxyBase(id) : base
  const adapter = danbooru ? new DanbooruBoard(apiBase) : new Moebooru(apiBase)
  const media = apiBase === base ? (post: Post) => post : mediaFixer(apiBase, base)
  const accountBoard: 'safebooru' | 'testbooru' | undefined = id === 'safebooru' || id === 'testbooru' ? id : undefined

  return {
    ...definition,
    label,
    aggregate: false,
    accountBoard,
    libraryKey: id.startsWith('profile-') ? id : base,
    post: async (postId: number) => media(await adapter.post(postId)),
    posts: async (tags: string[], limit: number) => (await adapter.posts({ tags, limit })).map(media),
    postUrl: (postId: number) => base + (danbooru ? '/posts/' : '/post/show/') + postId,
    suggestTags: adapter instanceof DanbooruBoard ? adapter.suggestTags.bind(adapter) : undefined,
    async searchPosts(terms: string[], filters: SearchFilters, page: number | PostCursor, limit: number) {
      if (adapter instanceof DanbooruBoard) return (await adapter.searchPosts(terms, filters, page, limit)).map(media)
      if (typeof page !== 'number') throw new TypeError('Moebooru uses numbered pages.')
      return (await adapter.posts({ tags: terms, page, limit })).map(media)
    }
  }
}

const allBoards = computed(() => [...defaults, ...profileBoards.value].map(connectBoard))
export const boards = computed(() => allBoards.value.filter((board) => !board.archived))

// "All boards" searches every visible board at once. Each result remembers the
// board it came from, and posts shared between boards (same md5) appear once.
export const everywhereId = 'all'
const postBoards = new WeakMap<Post, string>()
export const everywhereFailures = shallowRef<string[]>([])

export function postBoard(post: Post) {
  return postBoards.get(post)
}

function uniquePost(current: Post, seen: Post[]) {
  return !current.md5 || ZenBridge.builtInComparers.posts(current, seen)
}

function interleave(lists: Post[][], byDate: boolean) {
  if (byDate) {
    const time = (post: Post) => Date.parse(String(post.createdAt ?? '')) || 0
    return lists.flat().sort((a, b) => time(b) - time(a))
  }
  const merged: Post[] = []
  for (let index = 0; lists.some((list) => index < list.length); index++) {
    for (const list of lists) if (index < list.length) merged.push(list[index])
  }
  return merged
}

const everywhere = computed(() => {
  const sources = boards.value
  const suggester = sources.find((board) => board.suggestTags)
  return {
    id: everywhereId,
    base: '',
    family: 'danbooru2' as BoardFamily,
    archived: false,
    label: 'All boards',
    aggregate: true,
    accountBoard: undefined,
    libraryKey: '',
    post: (): Promise<Post> => Promise.reject(new Error('Open a post from its own board.')),
    posts: async (): Promise<Post[]> => [],
    postUrl: () => '',
    suggestTags: suggester?.suggestTags,
    async searchPosts(terms: string[], filters: SearchFilters, page: number | PostCursor, limit: number) {
      if (typeof page !== 'number') throw new TypeError('All boards use numbered pages.')
      const search = (board: (typeof sources)[number]) =>
        board.searchPosts(terms, board.family === 'danbooru2' ? filters : { sort: 'newest' }, page, limit)
      // One board failing should not hide the rest, so each gets a second try on its own.
      const settled = await Promise.allSettled(sources.map((board) =>
        search(board).catch(() => new Promise<Post[]>((resolve) => setTimeout(resolve, 1200)).then(() => search(board)))))
      const results = settled.map((result, index) => ({
        base: sources[index].id,
        status: result.status === 'fulfilled' ? 'ok' : 'error',
        data: result.status === 'fulfilled' ? result.value : result.reason
      }))
      const failed = results.filter((result) => result.status === 'error')
      everywhereFailures.value = failed.map((result) => sources.find((board) => board.id === result.base)?.label ?? result.base)
      if (failed.length === results.length && failed[0]) throw failed[0].data
      const unique = new ZenBridge([]).dedupe<Post>(results, uniquePost)
      const lists = unique.filter((result) => result.status === 'ok').map((result) => {
        const posts = result.data as Post[]
        for (const post of posts) postBoards.set(post, result.base)
        return posts
      })
      return interleave(lists, filters.sort === 'newest')
    }
  }
})
export const accountBoards = computed(() => allBoards.value.filter((board) => board.id.startsWith('profile-')))

export function watchBoardProfile() {
  const auth = useAuthStore()
  watch(() => auth.user?.id, (id) => {
    requestedUser = id
    profileBoards.value = []
    pendingProfile = undefined
    if (id !== undefined) void loadBoardProfile()
  }, { immediate: true, flush: 'sync' })
}

export function loadBoardProfile() {
  if (pendingProfile) return pendingProfile
  const user = requestedUser
  if (user === undefined) return Promise.resolve()
  const request = tanakaRequest<BoardDefinition[]>('/profile/boards').then((rows) => {
    if (requestedUser === user && pendingProfile === request) profileBoards.value = rows
  }).catch(() => {
    // Public board browsing stays available when the profile cannot be loaded.
  }).finally(() => {
    if (pendingProfile === request) pendingProfile = undefined
  })
  pendingProfile = request
  return request
}

function updateProfileBoard(row: BoardDefinition) {
  profileBoards.value = [...profileBoards.value.filter((other) => other.id !== row.id), row]
    .sort((a, b) => a.base.localeCompare(b.base))
}

export async function saveAccountBoard(base: string, family: BoardFamily) {
  const auth = useAuthStore()
  const user = auth.user?.id
  if (user === undefined) throw new Error('Sign in to save this board to your account.')
  await loadBoardProfile()
  const row = await tanakaRequest<BoardDefinition>('/profile/boards', 'POST', { base, family }, auth.csrfToken)
  if (auth.user?.id !== user) throw new Error('The active account changed.')
  updateProfileBoard(row)
  return row.id
}

export async function hideAccountBoard(id: string, archived: boolean) {
  const auth = useAuthStore()
  const user = auth.user?.id
  if (user === undefined) return
  await loadBoardProfile()
  const row = await tanakaRequest<BoardDefinition>('/profile/boards/' + encodeURIComponent(id), 'PUT', { archived }, auth.csrfToken)
  if (auth.user?.id === user) updateProfileBoard(row)
}

export function resolveBoard(value: unknown) {
  if (value === everywhereId) return everywhere.value
  const id = value === undefined ? 'safebooru' : value
  return allBoards.value.find((board) => board.id === id)
}

export function boardForLibrary(key: string) {
  return allBoards.value.find((board) => board.libraryKey === key)
}

export function boardQuery(id: string) {
  return id === 'safebooru' ? undefined : id
}

// Detection runs on the server: most boards cannot be read from the browser.
export async function detectBoard(base: string): Promise<BoardFamily> {
  const auth = useAuthStore()
  const result = await tanakaRequest<{ family: BoardFamily }>('/profile/boards/detect', 'POST', { base }, auth.csrfToken)
  return result.family
}
