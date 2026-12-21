import { copiesPaused } from '@/modules/browsing'
import { watch } from 'vue'
import type { Post } from 'zen-bridge'
import { dbAll, dbDelete, dbGet, dbPut, dbWrite, stores } from '@/modules/offlineDb'
import { offlineStatus } from '@/modules/offlineStatus'
import { mirror } from '@/modules/accountMirror'
import { ensureBoard } from '@/modules/boards'
import { fetchPosts } from '@/modules/albums'
import { BoardPausedError } from '@/modules/boardGate'
import { isNetworkFailure } from '@/modules/tanakaApi'
import { playableFile, videoStill } from '@/modules/postMedia'

// Images the user has seen are kept on this device when the mode asks for it.
// The service worker stores and evicts them (service-worker.js reads these same
// settings); this module decides what to pin, which is the favorites copy.
//
//   off        nothing is kept beyond what the browser caches on its own
//   recent     thumbnails, samples and originals that were loaded, least recent evicted first
//   favorites  as recent, plus the preview and sample of every favorite, kept until it is
//              removed. Full originals are copied only when `originals` is on, as they are large.

export type MediaMode = 'off' | 'recent' | 'favorites'

export const budgetOptions = [
  { label: '512 MB', bytes: 512 * 1024 ** 2 },
  { label: '2 GB', bytes: 2 * 1024 ** 3 },
  { label: '8 GB', bytes: 8 * 1024 ** 3 },
  { label: 'No limit', bytes: null }
] as const

export const mediaCacheName = 'tanaka-media-v1'
const settingsKey = 'media'
const copyPrefix = 'copy|'
const defaultSettings = { mode: 'recent' as MediaMode, budget: 512 * 1024 ** 2 as number | null, originals: false }
const copyChunk = 100 // favorites per metadata request (Danbooru id lists; see albums.ts)

export interface MediaSettings {
  mode: MediaMode
  /** Bytes, or null for no limit. */
  budget: number | null
  /** Also copy the full-size original of each favorite (large). */
  originals: boolean
}

export async function readMediaSettings(): Promise<MediaSettings> {
  const row = await dbGet<MediaSettings & { key: string }>(stores.settings, settingsKey).catch(() => undefined)
  return row ? { mode: row.mode, budget: row.budget, originals: row.originals ?? false } : { ...defaultSettings }
}

export async function writeMediaSettings(next: Partial<MediaSettings>) {
  const current = await readMediaSettings()
  const merged = { ...current, ...next }
  await dbPut(stores.settings, { key: settingsKey, ...merged })
  offlineStatus.media.mode = merged.mode
  offlineStatus.media.budget = merged.budget ?? undefined
  await refreshMediaUsage()
  if (merged.mode !== 'favorites') await unpinAllCopies()
  else {
    if (!merged.originals) await unpinOriginals()
    scheduleCopies()
  }
  return merged
}

interface MediaRecord {
  url: string
  tier: 'thumb' | 'sample' | 'original'
  bytes: number
  lastUsed: number
  pinned: number
}

export async function refreshMediaUsage() {
  const rows = await dbAll<MediaRecord>(stores.media).catch(() => [] as MediaRecord[])
  offlineStatus.media.used = rows.reduce((total, row) => total + row.bytes, 0)
  offlineStatus.media.entries = rows.length
  const settings = await readMediaSettings()
  offlineStatus.media.mode = settings.mode
  offlineStatus.media.budget = settings.budget ?? undefined
}

/** Removes every cached image and every copy record. Settings stay. */
export async function clearMediaCache() {
  if ('caches' in globalThis) await caches.delete(mediaCacheName).catch(() => {})
  await dbWrite(stores.media, (store) => { store.clear() })
  const copies = (await dbAll<{ key: string }>(stores.settings)).filter((row) => row.key.startsWith(copyPrefix))
  await dbWrite(stores.settings, (store) => { for (const row of copies) store.delete(row.key) })
  await refreshMediaUsage()
}

// ---- Favorites copy -------------------------------------------------------

// One record per favorite that has been copied: the URLs it pins, and which of
// those are full originals. `full` says whether originals were included.
interface CopyRecord { key: string; urls: string[]; originals?: string[]; full?: boolean }

const https = (url: unknown): url is string => typeof url === 'string' && url.startsWith('https://')

/**
 * The preview and sample of a post, plus its original when asked for. The
 * worker keeps pictures only, so a video or an ugoira gives the still its tile
 * shows in place of a sample, and its video and zip are left out.
 */
function imageSets(post: Post, originals: boolean) {
  const files = post.files as { preview?: string; sample?: string; full?: string }
  const moving = Boolean(playableFile(files))
  const small = [files.preview, moving ? videoStill(post) : files.sample].filter(https)
  const original = originals && !moving && https(files.full) && !small.includes(files.full) ? [files.full] : []
  return { urls: [...new Set([...small, ...original])], originals: original }
}

async function pin(url: string, pinned: boolean) {
  const existing = await dbGet<MediaRecord>(stores.media, url).catch(() => undefined)
  await dbPut(stores.media, existing ? { ...existing, pinned: pinned ? 1 : 0 } : {
    url, tier: 'original', bytes: 0, lastUsed: Date.now(), pinned: pinned ? 1 : 0
  } satisfies MediaRecord)
}

async function copyRecords() {
  return (await dbAll<CopyRecord & { key: string }>(stores.settings)).filter((row) => row.key.startsWith(copyPrefix))
}

async function unpinAllCopies() {
  const copies = await copyRecords()
  for (const copy of copies) {
    for (const url of copy.urls) await pin(url, false).catch(() => {})
  }
  await dbWrite(stores.settings, (store) => { for (const copy of copies) store.delete(copy.key) })
}

/** Turns off the pins of full originals, keeping the previews and samples. */
async function unpinOriginals() {
  for (const copy of await copyRecords()) {
    const originals = copy.originals ?? []
    if (!originals.length) continue
    for (const url of originals) await pin(url, false).catch(() => {})
    await dbPut(stores.settings, {
      ...copy, urls: copy.urls.filter((url) => !originals.includes(url)), originals: [], full: false
    } satisfies CopyRecord & { key: string })
  }
}

let copying = false
let copyTimer: ReturnType<typeof setTimeout> | undefined

// Copying is background work. It starts a few seconds after a change, runs only
// while the app is open and visible, and is paced by the board gate (one board
// request a second) and by a short pause between images.
const copyStartDelay = 10_000
const imageGap = 250
const retryAfterFailure = 5 * 60_000

export function scheduleCopies(delay = copyStartDelay) {
  clearTimeout(copyTimer)
  copyTimer = setTimeout(() => void syncFavoriteCopies(), delay)
}

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms))
const copyAllowed = () => !copiesPaused.value && offlineStatus.online && document.visibilityState === 'visible'

/**
 * Brings the favorites copy up to date. Favorites are read in batches (one
 * metadata request per hundred on Danbooru), then their images are copied one
 * favorite at a time. A favorite is recorded only once its images are stored,
 * so an interrupted run resumes where it stopped.
 */
export async function syncFavoriteCopies() {
  if (copying) return
  const settings = await readMediaSettings()
  if (settings.mode !== 'favorites' || mirror.user === undefined || !copyAllowed()) return
  copying = true
  offlineStatus.prefetch.active = true
  let retry = false
  try {
    const wanted = new Set(mirror.favorites)
    const records = await copyRecords()
    const kept = new Map<string, CopyRecord & { key: string }>()
    for (const copy of records) {
      const key = copy.key.slice(copyPrefix.length)
      if (!wanted.has(key)) {
        for (const url of copy.urls) await pin(url, false).catch(() => {})
        await dbDelete(stores.settings, copy.key)
      } else {
        kept.set(key, copy)
      }
    }
    if (!settings.originals) await unpinOriginals()
    // A favorite needs copying if it has no record, or if originals are now wanted and it has none.
    const todo = [...wanted].filter((key) => {
      const copy = kept.get(key)
      return !copy || (settings.originals && !copy.full)
    })
    offlineStatus.prefetch.total = todo.length
    offlineStatus.prefetch.done = 0
    for (let start = 0; start < todo.length; start += copyChunk) {
      const outcome = await copyFavorites(todo.slice(start, start + copyChunk), settings.originals)
      if (outcome === 'retry') {
        retry = true
        break
      }
      if (outcome === 'stopped') break
    }
  } finally {
    copying = false
    offlineStatus.prefetch.active = false
    await refreshMediaUsage()
    if (retry) scheduleCopies(retryAfterFailure)
  }
}

async function record(key: string, urls: string[], originals: string[], full: boolean) {
  await dbPut(stores.settings, { key: copyPrefix + key, urls, originals, full } satisfies CopyRecord & { key: string })
  offlineStatus.prefetch.done++
}

/**
 * Copies a batch of favorites. Returns 'done', 'retry' after a board failure
 * (nothing recorded for the rest), or 'stopped' when the app went away.
 */
async function copyFavorites(keys: string[], originals: boolean): Promise<'done' | 'retry' | 'stopped'> {
  const items = keys.map((key) => {
    const [board, id] = key.split('|')
    return { key, board, postId: Number(id) }
  })
  // Boards that are not connected here will not get better; their favorites are recorded without images.
  const connected = new Map<string, boolean>()
  for (const board of new Set(items.map((item) => item.board))) connected.set(board, Boolean(await ensureBoard(board)))
  for (const item of items) {
    if (!connected.get(item.board)) await record(item.key, [], [], originals)
  }
  const reachable = items.filter((item) => connected.get(item.board))
  if (!reachable.length) return 'done'

  if (!copyAllowed()) return 'stopped'
  let result: Awaited<ReturnType<typeof fetchPosts>>
  try {
    result = await fetchPosts(reachable.map(({ board, postId }) => ({ board, postId })), 'background')
  } catch (reason) {
    if (reason instanceof BoardPausedError || isNetworkFailure(reason)) return 'retry'
    throw reason
  }
  for (const item of reachable) {
    if (!copyAllowed()) return 'stopped'
    // fetchPosts keys its results by albumItemKey (board:postId), not by the stored key.
    const resultKey = `${item.board}:${item.postId}`
    const post = result.posts[resultKey]
    if (!post) {
      // Gone from the board: recorded without images. Otherwise the board failed for it, so stop and retry.
      if (result.gone.includes(resultKey)) await record(item.key, [], [], originals)
      else return 'retry'
      continue
    }
    const sets = imageSets(post, originals)
    for (const url of sets.urls) {
      if (!copyAllowed()) return 'stopped'
      await pin(url, true)
      // The worker stores what passes through it; the response body is not needed.
      await fetch(url, { mode: 'no-cors', cache: 'no-store' }).catch(() => {})
      await sleep(imageGap)
    }
    await record(item.key, sets.urls, sets.originals, originals)
  }
  return 'done'
}

/** Keeps the copy in step with the signed-in account's favorites and the network. */
export async function startMediaCache() {
  // The worker reads these settings too; write the default once so both agree.
  const saved = await dbGet(stores.settings, settingsKey).catch(() => undefined)
  if (!saved) await dbPut(stores.settings, { key: settingsKey, ...defaultSettings }).catch(() => {})
  void refreshMediaUsage()
  watch(copiesPaused, (paused) => { if (!paused) scheduleCopies() })
  watch(() => [mirror.favorites.size, mirror.user, offlineStatus.online], () => scheduleCopies(), { deep: false })
  window.addEventListener('online', () => scheduleCopies())
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') scheduleCopies()
  })
}
