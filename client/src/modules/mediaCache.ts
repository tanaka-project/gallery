import { watch } from 'vue'
import type { Post } from 'zen-bridge'
import { dbAll, dbDelete, dbGet, dbPut, dbWrite, stores } from '@/modules/offlineDb'
import { offlineStatus } from '@/modules/offlineStatus'
import { mirror } from '@/modules/accountMirror'
import { ensureBoard } from '@/modules/boards'
import { fetchPosts } from '@/modules/albums'
import { BoardPausedError } from '@/modules/boardGate'
import { isNetworkFailure } from '@/modules/tanakaApi'

// Images the user has seen are kept on this device when the mode asks for it.
// The service worker stores and evicts them (service-worker.js reads these same
// settings); this module decides what to pin, which is the favorites copy.
//
//   off        nothing is kept beyond what the browser caches on its own
//   recent     thumbnails, samples and originals that were loaded, least recent evicted first
//   favorites  as recent, plus a full copy of every favorite kept until it is removed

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
const defaultSettings = { mode: 'recent' as MediaMode, budget: 2 * 1024 ** 3 as number | null }

export interface MediaSettings {
  mode: MediaMode
  /** Bytes, or null for no limit. */
  budget: number | null
}

export async function readMediaSettings(): Promise<MediaSettings> {
  const row = await dbGet<MediaSettings & { key: string }>(stores.settings, settingsKey).catch(() => undefined)
  return row ? { mode: row.mode, budget: row.budget } : { ...defaultSettings }
}

export async function writeMediaSettings(next: Partial<MediaSettings>) {
  const current = await readMediaSettings()
  const merged = { ...current, ...next }
  await dbPut(stores.settings, { key: settingsKey, ...merged })
  offlineStatus.media.mode = merged.mode
  offlineStatus.media.budget = merged.budget ?? undefined
  await refreshMediaUsage()
  if (merged.mode !== 'favorites') await unpinAllCopies()
  else scheduleCopies()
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

interface CopyRecord { key: string; urls: string[] }

function imageUrls(post: Post): string[] {
  const files = post.files as { preview?: string; sample?: string; full?: string }
  return [files.preview, files.sample, files.full].filter((url): url is string => typeof url === 'string' && url.startsWith('https://'))
}

async function pin(url: string) {
  const existing = await dbGet<MediaRecord>(stores.media, url).catch(() => undefined)
  await dbPut(stores.media, existing ? { ...existing, pinned: 1 } : {
    url, tier: 'original', bytes: 0, lastUsed: Date.now(), pinned: 1
  } satisfies MediaRecord)
}

async function unpinAllCopies() {
  const copies = (await dbAll<CopyRecord & { key: string }>(stores.settings)).filter((row) => row.key.startsWith(copyPrefix))
  for (const copy of copies) {
    for (const url of (copy as CopyRecord).urls) {
      const existing = await dbGet<MediaRecord>(stores.media, url).catch(() => undefined)
      if (existing) await dbPut(stores.media, { ...existing, pinned: 0 })
    }
  }
  await dbWrite(stores.settings, (store) => { for (const copy of copies) store.delete(copy.key) })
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
const copyAllowed = () => offlineStatus.online && document.visibilityState === 'visible'

/**
 * Brings the favorites copy up to date: fetches the metadata and images of new
 * favorites, one favorite at a time, and unpins the copies of removed ones. A
 * favorite is recorded as done only once its images are stored, so a run that
 * stops part way simply resumes next time.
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
    const copies = (await dbAll<CopyRecord & { key: string }>(stores.settings)).filter((row) => row.key.startsWith(copyPrefix))
    for (const copy of copies) {
      const key = copy.key.slice(copyPrefix.length)
      if (wanted.has(key)) continue
      for (const url of (copy as CopyRecord).urls) {
        const existing = await dbGet<MediaRecord>(stores.media, url).catch(() => undefined)
        if (existing) await dbPut(stores.media, { ...existing, pinned: 0 })
      }
      await dbDelete(stores.settings, copy.key)
    }
    const done = new Set(copies.map((row) => row.key.slice(copyPrefix.length)))
    const todo = [...wanted].filter((key) => !done.has(key))
    offlineStatus.prefetch.total = todo.length
    offlineStatus.prefetch.done = 0
    for (const key of todo) {
      if (!copyAllowed()) break
      const [board, id] = key.split('|')
      const outcome = await copyFavorite(board, Number(id))
      if (outcome === 'retry') {
        retry = true
        break
      }
      if (outcome === 'stopped') break
      await dbPut(stores.settings, { key: copyPrefix + key, urls: outcome } satisfies CopyRecord & { key: string })
      offlineStatus.prefetch.done++
    }
  } finally {
    copying = false
    offlineStatus.prefetch.active = false
    await refreshMediaUsage()
    if (retry) scheduleCopies(retryAfterFailure)
  }
}

/** Copies one favorite. Returns its image URLs, 'retry' after a board failure, or 'stopped' when the app went away. */
async function copyFavorite(board: string, postId: number): Promise<string[] | 'retry' | 'stopped'> {
  // A board that is not connected here will not get better; the favorite is recorded without images.
  if (!await ensureBoard(board)) return []
  let post: Post | undefined
  try {
    const result = await fetchPosts([{ board, postId }], 'background')
    post = result.posts[`${board}:${postId}`]
    if (!post && result.failed) return 'retry'
  } catch (reason) {
    if (reason instanceof BoardPausedError || isNetworkFailure(reason)) return 'retry'
    return []
  }
  if (!post) return []
  const urls = imageUrls(post)
  for (const url of urls) {
    if (!copyAllowed()) return 'stopped'
    await pin(url)
    await sleep(imageGap)
    // The worker stores what passes through it; the response body is not needed.
    await fetch(url, { mode: 'no-cors', cache: 'no-store' }).catch(() => {})
  }
  return urls
}

/** Keeps the copy in step with the signed-in account's favorites and the network. */
export async function startMediaCache() {
  // The worker reads these settings too; write the default once so both agree.
  const saved = await dbGet(stores.settings, settingsKey).catch(() => undefined)
  if (!saved) await dbPut(stores.settings, { key: settingsKey, ...defaultSettings }).catch(() => {})
  void refreshMediaUsage()
  watch(() => [mirror.favorites.size, mirror.user, offlineStatus.online], () => scheduleCopies(), { deep: false })
  window.addEventListener('online', () => scheduleCopies())
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') scheduleCopies()
  })
}
