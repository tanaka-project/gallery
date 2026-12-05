import { computed, shallowRef, watch } from 'vue'
import { Danbooru2, Moebooru } from 'zen-bridge'
import { DanbooruBoard, safebooru, testbooru, type PostCursor } from '@/modules/safebooru'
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

function connectBoard(definition: BoardDefinition) {
  const { id, base, family } = definition
  const label = defaultNames[id] ?? base.replace(/^https?:\/\//, '')
  const danbooru = family === 'danbooru2'
  const adapter = danbooru ? new DanbooruBoard(base) : new Moebooru(base)
  const accountBoard: 'safebooru' | 'testbooru' | undefined = id === 'safebooru' || id === 'testbooru' ? id : undefined

  return {
    ...definition,
    label,
    accountBoard,
    libraryKey: id.startsWith('profile-') ? id : base,
    post: (postId: number) => adapter.post(postId),
    posts: (tags: string[], limit: number) => adapter.posts({ tags, limit }),
    postUrl: (postId: number) => base + (danbooru ? '/posts/' : '/post/show/') + postId,
    suggestTags: adapter instanceof DanbooruBoard ? adapter.suggestTags.bind(adapter) : undefined,
    searchPosts(terms: string[], filters: SearchFilters, page: number | PostCursor, limit: number) {
      if (adapter instanceof DanbooruBoard) return adapter.searchPosts(terms, filters, page, limit)
      if (typeof page !== 'number') throw new TypeError('Moebooru uses numbered pages.')
      return adapter.posts({ tags: terms, page, limit })
    }
  }
}

const allBoards = computed(() => [...defaults, ...profileBoards.value].map(connectBoard))
export const boards = computed(() => allBoards.value.filter((board) => !board.archived))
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
  const id = value === undefined ? 'safebooru' : value
  return allBoards.value.find((board) => board.id === id)
}

export function boardForLibrary(key: string) {
  return allBoards.value.find((board) => board.libraryKey === key)
}

export function boardQuery(id: string) {
  return id === 'safebooru' ? undefined : id
}

export async function detectBoard(base: string): Promise<BoardFamily> {
  const adapters = [
    { family: 'danbooru2' as const, adapter: new Danbooru2(base) },
    { family: 'moebooru' as const, adapter: new Moebooru(base) }
  ]
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      Promise.any(adapters.map(async ({ family, adapter }) => {
        await adapter.posts({ limit: 1 })
        return family
      })),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Board detection timed out.')), 5000)
      })
    ])
  } finally {
    clearTimeout(timer)
  }
}
