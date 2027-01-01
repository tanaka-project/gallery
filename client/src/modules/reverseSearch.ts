import { computed, ref, shallowRef, watch } from 'vue'
import { boards, resolveBoard, tagPostBoard, type Board } from '@/modules/boards'
import { prepareSearchImage, type PreparedSearchImage } from '@/modules/imagePrep'
import { offlineStatus } from '@/modules/offlineStatus'
import type { Post } from '@/modules/safebooru'
import { tanakaFetchBlob, tanakaRequest, tanakaUpload } from '@/modules/tanakaApi'
import { openSecret, openServiceSecret, sealServiceSecret, withVault } from '@/modules/vault'
import { useAuthStore } from '@/stores/auth'

export type ImageSearchMode = 'hash' | 'danbooru' | 'saucenao'

const modeKey = 'tanaka-image-search-mode'
const autoOpenKey = 'tanaka-image-search-auto-open'

function readMode(): ImageSearchMode {
  try {
    const saved = localStorage.getItem(modeKey)
    if (saved === 'hash' || saved === 'danbooru' || saved === 'saucenao') return saved
  } catch {
    // Ignore storage errors.
  }
  return 'danbooru'
}

function readAutoOpen(): boolean {
  try {
    return localStorage.getItem(autoOpenKey) === '1'
  } catch {
    return false
  }
}

export const imageSearchMode = ref<ImageSearchMode>(readMode())
watch(imageSearchMode, (value) => {
  try {
    localStorage.setItem(modeKey, value)
  } catch {
    // Ignore storage errors.
  }
})

export const autoOpenClearMatch = ref<boolean>(readAutoOpen())
watch(autoOpenClearMatch, (value) => {
  try {
    localStorage.setItem(autoOpenKey, value ? '1' : '0')
  } catch {
    // Ignore storage errors.
  }
})

// Encrypted SauceNAO key stored on the server, decrypted only inside the browser vault.
export const saucenaoCipher = ref<string | undefined>()
export const serviceSecretsLoaded = ref(false)
let loadedForUser: number | undefined

export async function loadServiceSecrets(force = false) {
  const auth = useAuthStore()
  if (!auth.user) {
    saucenaoCipher.value = undefined
    loadedForUser = undefined
    serviceSecretsLoaded.value = true
    return
  }
  if (!force && loadedForUser === auth.user.id && serviceSecretsLoaded.value) return
  try {
    const data = await tanakaRequest<Record<string, string>>('/profile/services')
    saucenaoCipher.value = typeof data?.saucenao === 'string' && data.saucenao ? data.saucenao : undefined
    loadedForUser = auth.user.id
    serviceSecretsLoaded.value = true
  } catch {
    // Leave current state untouched on transient failure.
  }
}

export const hasSauceNAOKey = computed(() => Boolean(saucenaoCipher.value))

export async function saveSauceNAOKey(rawKey: string) {
  const key = rawKey.trim()
  if (key.length < 8) throw new Error('Enter a valid SauceNAO API key.')
  const auth = useAuthStore()
  if (!auth.user) throw new Error('Sign in to save a SauceNAO key.')
  const userId = auth.user.id
  const secret = await withVault(() => sealServiceSecret(userId, 'saucenao', key))
  await tanakaRequest('/profile/services/saucenao', 'PUT', { secret }, auth.csrfToken)
  saucenaoCipher.value = secret
  loadedForUser = userId
  serviceSecretsLoaded.value = true
}

export async function removeSauceNAOKey() {
  const auth = useAuthStore()
  if (!auth.user) return
  await tanakaRequest('/profile/services/saucenao', 'DELETE', undefined, auth.csrfToken)
  saucenaoCipher.value = undefined
}

export function clearServiceSecrets() {
  saucenaoCipher.value = undefined
  loadedForUser = undefined
  serviceSecretsLoaded.value = false
}

export type EngineState = 'pending' | 'done' | 'skipped' | 'error'

export interface EngineStatus {
  id: string
  label: string
  state: EngineState
  note?: string
}

export interface BoardMatch {
  board: string
  postId: number
  similarity: number
  via: string
  post?: Post
}

export interface ExternalMatch {
  similarity: number
  url: string
  sourceName: string
  title?: string
  author?: string
}

export interface ReverseSearchState {
  active: boolean
  busy: boolean
  scopeBoard?: string
  sourceUrl?: string
  image?: PreparedSearchImage
  engines: EngineStatus[]
  boardMatches: BoardMatch[]
  externalMatches: ExternalMatch[]
  error?: string
  limits?: { shortRemaining?: number; longRemaining?: number }
  canExpandVisual: boolean
}

export const reverseSearchState = shallowRef<ReverseSearchState>({
  active: false,
  busy: false,
  engines: [],
  boardMatches: [],
  externalMatches: [],
  canExpandVisual: false
})

export const reverseSearchActive = computed(() => reverseSearchState.value.active)
export const weakMatchThreshold = 55
export const showWeakMatches = ref(false)

export const visibleBoardMatches = computed(() => {
  const min = showWeakMatches.value ? 0 : weakMatchThreshold
  return reverseSearchState.value.boardMatches.filter((m) => m.similarity >= min)
})

export const visibleExternalMatches = computed(() => {
  const min = showWeakMatches.value ? 0 : weakMatchThreshold
  return reverseSearchState.value.externalMatches.filter((m) => m.similarity >= min)
})

export const weakMatchCount = computed(() =>
  reverseSearchState.value.boardMatches.filter((m) => m.similarity < weakMatchThreshold).length +
  reverseSearchState.value.externalMatches.filter((m) => m.similarity < weakMatchThreshold).length
)

let activeController: AbortController | undefined
let lastFile: Blob | undefined
let lastSourceUrl: string | undefined
let pickerHandler: ((scopeBoard?: string) => void) | undefined
let navigateHandler: ((scopeBoard?: string) => void) | undefined
let openPostHandler: ((board: string, postId: number) => void) | undefined

export function registerReverseSearchHandlers(handlers: {
  pick: (scopeBoard?: string) => void
  navigate: (scopeBoard?: string) => void
  openPost: (board: string, postId: number) => void
}) {
  pickerHandler = handlers.pick
  navigateHandler = handlers.navigate
  openPostHandler = handlers.openPost
}

/**
 * Picks a single unmistakable match for auto-open:
 * - a unique 100% exact match (not tied across multiple boards), or
 * - a >= 95% match with no close runner-up (< 85% or >= 10 points behind).
 */
export function pickClearMatch(matches: BoardMatch[]): BoardMatch | undefined {
  if (!matches.length) return undefined
  const [top, second] = matches
  if (top.similarity >= 100) {
    return !second || second.similarity < 100 ? top : undefined
  }
  if (top.similarity >= 95 && (!second || second.similarity < 85 || top.similarity - second.similarity >= 10)) {
    return top
  }
  return undefined
}

export function openReverseSearchPicker(scopeBoard?: string) {
  pickerHandler?.(scopeBoard)
}

function patchState(patch: Partial<ReverseSearchState>) {
  reverseSearchState.value = { ...reverseSearchState.value, ...patch }
}

export function closeReverseSearch() {
  activeController?.abort()
  activeController = undefined
  const preview = reverseSearchState.value.image?.previewUrl
  if (preview) URL.revokeObjectURL(preview)
  lastFile = undefined
  lastSourceUrl = undefined
  reverseSearchState.value = {
    active: false,
    busy: false,
    engines: [],
    boardMatches: [],
    externalMatches: [],
    canExpandVisual: false
  }
}

export function reverseMatchFor(board: string, postId: number): BoardMatch | undefined {
  return reverseSearchState.value.boardMatches.find((m) => m.board === board && m.postId === postId)
}

interface DanbooruIqdbEntry {
  score?: number
  post_id?: number
  post?: { id?: number }
}

async function queryDanbooruIqdb(board: Board, blob: Blob, signal: AbortSignal): Promise<{ matches: BoardMatch[]; note?: string }> {
  const auth = useAuthStore()
  if (!auth.user || !board.account) {
    return { matches: [], note: 'Needs a connected board account' }
  }
  const apiKey = await withVault(() => openSecret(auth.user!.id, board.key, board.account!.secret))
  const url = new URL('/iqdb_queries.json', board.base)
  url.searchParams.set('login', board.account.username)
  url.searchParams.set('api_key', apiKey)

  const form = new FormData()
  form.append('search[file]', blob, 'image.jpg')

  let response: Response
  try {
    response = await fetch(url.toString(), { method: 'POST', body: form, signal })
  } catch (reason) {
    if (reason instanceof DOMException && reason.name === 'AbortError') throw reason
    // Danbooru omits Access-Control-Allow-Origin on 401/403 POST rejections,
    // so a missing iqdb_queries:create permission surfaces here as a TypeError.
    throw new Error('Refused or unreachable (key needs iqdb_queries:create)')
  }
  if (response.status === 401) throw new Error('Account key rejected')
  if (response.status === 403) throw new Error('Key needs iqdb_queries:create permission')
  if (response.status === 404 || response.status === 501) throw new Error('IQDB is not enabled on this board')
  if (response.status === 429) throw new Error('Rate limited')
  if (!response.ok) throw new Error(`Board error (${response.status})`)

  const payload = await response.json().catch(() => null)
  if (!Array.isArray(payload)) return { matches: [] }
  const matches: BoardMatch[] = []
  for (const item of payload as DanbooruIqdbEntry[]) {
    const postId = Number(item?.post_id ?? item?.post?.id)
    const score = Number(item?.score ?? 0)
    if (Number.isInteger(postId) && postId > 0) {
      matches.push({ board: board.key, postId, similarity: Math.round(score * 10) / 10, via: `${board.label} IQDB` })
    }
  }
  return { matches }
}

interface SauceNAOApiResponse {
  matches: Array<{
    similarity: number
    board?: string
    postId?: number
    externalUrl?: string
    sourceName?: string
    title?: string
    author?: string
  }>
  limits?: { shortRemaining?: number; longRemaining?: number }
}

async function querySauceNAO(blob: Blob, signal: AbortSignal) {
  const auth = useAuthStore()
  if (!auth.user || !saucenaoCipher.value) {
    throw new Error('Add a SauceNAO API key in Preferences.')
  }
  const apiKey = await withVault(() => openServiceSecret(auth.user!.id, 'saucenao', saucenaoCipher.value!))
  const form = new FormData()
  form.append('file', blob, 'image.jpg')
  form.append('api_key', apiKey)
  return tanakaUpload<SauceNAOApiResponse>('/reverse-search/saucenao', form, auth.csrfToken, signal)
}

function mergeBoardMatches(existing: BoardMatch[], incoming: BoardMatch[]) {
  const map = new Map<string, BoardMatch>()
  for (const item of [...existing, ...incoming]) {
    const key = `${item.board}:${item.postId}`
    const prev = map.get(key)
    if (!prev || item.similarity > prev.similarity) {
      map.set(key, { ...prev, ...item, post: item.post ?? prev?.post })
    } else if (item.post && !prev.post) {
      map.set(key, { ...prev, post: item.post })
    }
  }
  return [...map.values()].sort((a, b) => b.similarity - a.similarity)
}

async function hydrateBoardMatches(matches: BoardMatch[], signal: AbortSignal): Promise<BoardMatch[]> {
  const missingByBoard = new Map<string, number[]>()
  for (const match of matches) {
    if (match.post) continue
    const list = missingByBoard.get(match.board) ?? []
    if (!list.includes(match.postId)) list.push(match.postId)
    missingByBoard.set(match.board, list)
  }
  if (!missingByBoard.size) return matches

  const hydrated = new Map<string, Post>()
  await Promise.all([...missingByBoard.entries()].map(async ([boardKey, ids]) => {
    const board = resolveBoard(boardKey)
    if (!board || board.aggregate) return
    try {
      const posts = await board.posts([`id:${ids.join(',')}`], ids.length)
      if (signal.aborted) return
      for (const post of posts) hydrated.set(`${boardKey}:${post.id}`, tagPostBoard(post, boardKey))
    } catch {
      // Keep unhydrated link if board read fails.
    }
  }))
  return matches.map((match) => ({
    ...match,
    post: match.post ?? hydrated.get(`${match.board}:${match.postId}`)
  }))
}

export async function runReverseSearch(file: Blob, options: { scopeBoard?: string; forceVisual?: boolean; sourceUrl?: string } = {}) {
  navigateHandler?.(options.scopeBoard)

  if (!offlineStatus.online) {
    patchState({ active: true, busy: false, error: 'Image search needs an internet connection.' })
    return
  }

  activeController?.abort()
  const controller = new AbortController()
  activeController = controller
  lastFile = file
  lastSourceUrl = options.sourceUrl

  const prevPreview = reverseSearchState.value.image?.previewUrl
  if (prevPreview) URL.revokeObjectURL(prevPreview)

  const scopeBoard = options.scopeBoard
  patchState({
    active: true,
    busy: true,
    scopeBoard,
    sourceUrl: options.sourceUrl,
    image: undefined,
    engines: [],
    boardMatches: [],
    externalMatches: [],
    error: undefined,
    limits: undefined,
    canExpandVisual: false
  })

  let prepared: PreparedSearchImage
  try {
    prepared = await prepareSearchImage(file)
  } catch (reason) {
    if (controller.signal.aborted) return
    patchState({ busy: false, error: reason instanceof Error ? reason.message : 'Could not read this image.' })
    return
  }
  if (controller.signal.aborted) {
    URL.revokeObjectURL(prepared.previewUrl)
    return
  }
  patchState({ image: prepared })

  const auth = useAuthStore()
  if (auth.user && !serviceSecretsLoaded.value) await loadServiceSecrets()

  const singleBoard = scopeBoard ? resolveBoard(scopeBoard) : undefined
  const targetBoards: Board[] = singleBoard && !singleBoard.aggregate
    ? [singleBoard]
    : boards.value

  const mode = imageSearchMode.value
  const engines: EngineStatus[] = [{ id: 'md5', label: 'Exact hash (MD5)', state: 'pending' }]
  const danbooruTargets = (singleBoard && !singleBoard.aggregate)
    ? (singleBoard.family === 'danbooru2' ? [singleBoard] : [])
    : (mode === 'danbooru' || mode === 'saucenao' ? targetBoards.filter((b) => b.family === 'danbooru2') : [])

  for (const board of danbooruTargets) {
    engines.push({ id: `iqdb:${board.key}`, label: `${board.label} IQDB`, state: 'pending' })
  }
  const wantsSauceNAO = mode === 'saucenao' && Boolean(auth.user && saucenaoCipher.value)
  if (wantsSauceNAO) {
    engines.push({ id: 'saucenao', label: 'SauceNAO', state: 'pending' })
  }
  patchState({ engines: [...engines] })

  const setEngine = (id: string, state: EngineState, note?: string) => {
    const next = reverseSearchState.value.engines.map((entry) => entry.id === id ? { ...entry, state, note } : entry)
    patchState({ engines: next })
  }

  let boardMatches: BoardMatch[] = []
  let externalMatches: ExternalMatch[] = []

  // Stage 1: Exact MD5 lookup across target boards (free, works for guests & custom boards).
  try {
    const found: BoardMatch[] = []
    await Promise.all(targetBoards.map(async (board) => {
      try {
        const posts = await board.posts([`md5:${prepared.md5}`], 1)
        if (controller.signal.aborted) return
        if (posts[0]) {
          found.push({
            board: board.key,
            postId: posts[0].id,
            similarity: 100,
            via: 'Exact hash',
            post: tagPostBoard(posts[0], board.key)
          })
        }
      } catch {
        // Ignore individual board errors during hash sweep.
      }
    }))
    if (controller.signal.aborted) return
    boardMatches = mergeBoardMatches(boardMatches, found)
    setEngine('md5', 'done', found.length ? `${found.length} exact` : 'No exact match')
    patchState({ boardMatches })
  } catch {
    if (controller.signal.aborted) return
    setEngine('md5', 'error', 'Failed')
  }

  // If auto-open is enabled and MD5 found a single unique 100% match, open it
  // immediately without waiting for IQDB/SauceNAO (and keep Search visually available).
  if (autoOpenClearMatch.value && !options.forceVisual && boardMatches.length === 1 && boardMatches[0].similarity >= 100) {
    for (const engine of reverseSearchState.value.engines) {
      if (engine.id !== 'md5') setEngine(engine.id, 'skipped', 'Exact match found')
    }
    patchState({ busy: false, canExpandVisual: wantsSauceNAO || danbooruTargets.length > 0 })
    openPostHandler?.(boardMatches[0].board, boardMatches[0].postId)
    return
  }

  // Save SauceNAO quota when a single-board search already found an exact MD5 match.
  const skipSauceNAO = Boolean(wantsSauceNAO && singleBoard && !singleBoard.aggregate && boardMatches.length > 0 && !options.forceVisual)
  if (skipSauceNAO) {
    setEngine('saucenao', 'skipped', 'Exact match found')
    patchState({ canExpandVisual: true })
  }

  // Stage 2 & 3 in parallel: Danbooru2 IQDB + SauceNAO (if enabled and not skipped).
  const tasks: Promise<void>[] = []

  for (const board of danbooruTargets) {
    const engineId = `iqdb:${board.key}`
    if (!auth.user || !board.account) {
      setEngine(engineId, 'skipped', 'Connect a board account')
      continue
    }
    tasks.push((async () => {
      try {
        const { matches, note } = await queryDanbooruIqdb(board, prepared.uploadBlob, controller.signal)
        if (controller.signal.aborted) return
        if (matches.length) {
          boardMatches = mergeBoardMatches(boardMatches, matches)
          patchState({ boardMatches })
        }
        const strong = matches.filter((m) => m.similarity >= weakMatchThreshold).length
        const weak = matches.length - strong
        const summary = strong ? `${strong} found` : weak ? `${weak} weak` : 'No matches'
        setEngine(engineId, note && !matches.length ? 'skipped' : 'done', note ?? summary)
      } catch (reason) {
        if (controller.signal.aborted) return
        setEngine(engineId, 'error', reason instanceof Error ? reason.message : 'Failed')
      }
    })())
  }

  if (wantsSauceNAO && !skipSauceNAO) {
    tasks.push((async () => {
      try {
        const result = await querySauceNAO(prepared.uploadBlob, controller.signal)
        if (controller.signal.aborted) return
        const incomingBoards: BoardMatch[] = []
        const incomingExternal: ExternalMatch[] = []
        for (const match of result.matches) {
          if (match.board && match.postId) {
            incomingBoards.push({
              board: match.board,
              postId: match.postId,
              similarity: Math.round(match.similarity * 10) / 10,
              via: 'SauceNAO'
            })
          } else if (match.externalUrl) {
            incomingExternal.push({
              similarity: Math.round(match.similarity * 10) / 10,
              url: match.externalUrl,
              sourceName: match.sourceName || 'External',
              title: match.title,
              author: match.author
            })
          }
        }
        boardMatches = mergeBoardMatches(boardMatches, incomingBoards)
        externalMatches = incomingExternal.sort((a, b) => b.similarity - a.similarity)
        patchState({ boardMatches, externalMatches, limits: result.limits })
        const total = incomingBoards.length + incomingExternal.length
        const strong = incomingBoards.filter((m) => m.similarity >= weakMatchThreshold).length +
          incomingExternal.filter((m) => m.similarity >= weakMatchThreshold).length
        const weak = total - strong
        const summary = strong ? `${strong} found` : weak ? `${weak} weak` : 'No matches'
        const remaining = result.limits?.longRemaining
        const quota = typeof remaining === 'number'
          ? ` · ${remaining} API ${remaining === 1 ? 'call' : 'calls'} left today for this key`
          : ''
        setEngine('saucenao', 'done', summary + quota)
      } catch (reason) {
        if (controller.signal.aborted) return
        setEngine('saucenao', 'error', reason instanceof Error ? reason.message : 'Failed')
      }
    })())
  }

  await Promise.all(tasks)
  if (controller.signal.aborted) return

  // Hydrate visible board matches so they render as full Tanaka cards with blur/ratings.
  const minSim = showWeakMatches.value ? 0 : weakMatchThreshold
  if (boardMatches.some((m) => !m.post && m.similarity >= minSim)) {
    const toHydrate = boardMatches.filter((m) => m.similarity >= minSim)
    const rest = boardMatches.filter((m) => m.similarity < minSim)
    const hydrated = await hydrateBoardMatches(toHydrate, controller.signal)
    if (controller.signal.aborted) return
    boardMatches = mergeBoardMatches(hydrated, rest)
    patchState({ boardMatches })
  }
  patchState({ busy: false })

  if (autoOpenClearMatch.value && !options.forceVisual) {
    const clear = pickClearMatch(boardMatches)
    if (clear) openPostHandler?.(clear.board, clear.postId)
  }
}

// When the user enables weak matches after a search, hydrate any unhydrated board matches on demand.
watch(showWeakMatches, async (enabled) => {
  if (!enabled || !reverseSearchState.value.active) return
  const current = reverseSearchState.value.boardMatches
  if (!current.some((m) => !m.post)) return
  const controller = activeController ?? new AbortController()
  const hydrated = await hydrateBoardMatches(current, controller.signal)
  if (!controller.signal.aborted && reverseSearchState.value.active) {
    patchState({ boardMatches: hydrated })
  }
})

export async function rerunReverseSearch(scopeBoard?: string, forceVisual = false) {
  if (!lastFile) return
  await runReverseSearch(lastFile, { scopeBoard, forceVisual, sourceUrl: lastSourceUrl })
}

export async function expandVisualSearch() {
  await rerunReverseSearch(reverseSearchState.value.scopeBoard, true)
}

export function parseImageUrl(raw: string): string | undefined {
  const trimmed = raw.trim()
  if (!trimmed || trimmed.length > 2048 || /\s/.test(trimmed)) return undefined
  if (!/^https?:\/\//i.test(trimmed)) return undefined
  try {
    const parsed = new URL(trimmed)
    if ((parsed.protocol !== 'http:' && parsed.protocol !== 'https:') || !parsed.hostname || parsed.username || parsed.password) {
      return undefined
    }
    return parsed.toString()
  } catch {
    return undefined
  }
}

async function fetchImageBlobFromUrl(url: string, signal: AbortSignal): Promise<Blob> {
  // Try a direct CORS fetch first (works for guests and CORS-enabled CDNs without server traffic).
  try {
    const response = await fetch(url, { mode: 'cors', signal })
    if (response.ok) {
      const contentType = (response.headers.get('content-type') || '').toLowerCase()
      if (contentType.startsWith('text/') || contentType.includes('json') || contentType.includes('html')) {
        throw Object.assign(new Error('That URL did not return an image. Paste a direct image link.'), { directFatal: true })
      }
      const blob = await response.blob()
      if (blob.size > 0) return blob
    }
  } catch (reason) {
    if (reason instanceof DOMException && reason.name === 'AbortError') throw reason
    if (reason && typeof reason === 'object' && 'directFatal' in reason) throw reason
  }

  // Fallback through Tanaka's SSRF-protected image fetcher for non-CORS hosts (Pixiv, Twitter, Discord, etc.).
  const auth = useAuthStore()
  if (!auth.user) {
    throw new Error('This host blocks direct downloads. Sign in to fetch image URLs through Tanaka, or paste or drop the image itself.')
  }
  return tanakaFetchBlob('/reverse-search/fetch-image', { url }, auth.csrfToken, signal)
}

export async function runReverseSearchFromUrl(rawUrl: string, options: { scopeBoard?: string; forceVisual?: boolean } = {}) {
  const url = parseImageUrl(rawUrl)
  if (!url) return

  navigateHandler?.(options.scopeBoard)

  if (!offlineStatus.online) {
    patchState({ active: true, busy: false, error: 'Image search needs an internet connection.' })
    return
  }

  activeController?.abort()
  const controller = new AbortController()
  activeController = controller
  lastFile = undefined

  const prevPreview = reverseSearchState.value.image?.previewUrl
  if (prevPreview) URL.revokeObjectURL(prevPreview)

  patchState({
    active: true,
    busy: true,
    scopeBoard: options.scopeBoard,
    sourceUrl: url,
    image: undefined,
    engines: [{ id: 'fetch', label: 'Fetch image', state: 'pending' }],
    boardMatches: [],
    externalMatches: [],
    error: undefined,
    limits: undefined,
    canExpandVisual: false
  })

  let blob: Blob
  try {
    blob = await fetchImageBlobFromUrl(url, controller.signal)
  } catch (reason) {
    if (controller.signal.aborted) return
    const message = reason instanceof Error ? reason.message : 'Could not fetch that image URL.'
    patchState({
      busy: false,
      engines: [{ id: 'fetch', label: 'Fetch image', state: 'error', note: 'Failed' }],
      error: message
    })
    return
  }
  if (controller.signal.aborted) return
  activeController = undefined
  await runReverseSearch(blob, { ...options, sourceUrl: url })
}
