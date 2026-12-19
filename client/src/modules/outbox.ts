import { reactive, watch } from 'vue'
import { useAuthStore } from '@/stores/auth'
import { albumsApi, type Album } from '@/modules/albums'
import { dbAll, dbDelete, dbPut, dbWrite, stores } from '@/modules/offlineDb'
import { isNetworkFailure, tanakaRequest } from '@/modules/tanakaApi'
import { offlineStatus } from '@/modules/offlineStatus'
import {
  addAlbumLocal, clearAccountMirror, favoriteKey, loadAccountMirror, mirror,
  refreshAccountMirror, removeAlbumLocal, replaceAlbumId, setAlbumItemLocal, setFavoriteLocal
} from '@/modules/accountMirror'
import { writeFavorite } from '@/modules/boardAccounts'
import { vaultState } from '@/modules/vault'
import { cachedPostTags, type PostTags } from '@/modules/favoriteSearch'

// Account writes are applied to the local mirror at once and queued here. The
// queue replays in order once the server answers, after the session has been
// revalidated. A row is only sent for the account that made it. A refused
// write stays queued, marked failed, until the user dismisses it.

type Op =
  | { kind: 'favorite'; board: string; postId: number; wanted: boolean; sync: boolean; tags?: PostTags }
  | { kind: 'album.create'; localId: number; title: string; serverId?: number }
  | { kind: 'album.add'; albumId: number; board: string; postId: number; tags?: PostTags }
  | { kind: 'album.remove'; albumId: number; board: string; postId: number }

interface Row {
  id?: number
  user: number
  key: string
  label: string
  op: Op
  failed?: string
  createdAt: number
}

export const outbox = reactive({ rows: [] as Row[] })

// Local album id -> server id, for routes opened before the album was sent.
const albumIds = new Map<number, number>()
export function resolvedAlbumId(id: number) {
  return albumIds.get(id) ?? id
}

const retryInterval = 60_000
// The whole mirror is re-read at most this often when nothing was sent.
const mirrorMaxAge = 5 * 60_000
let flushing: Promise<void> | undefined
let timer: ReturnType<typeof setTimeout> | undefined

async function readRows(): Promise<Row[]> {
  const rows = await dbAll<Row>(stores.outbox).catch(() => [] as Row[])
  return rows.sort((a, b) => (a.id ?? 0) - (b.id ?? 0))
}

/** Adds a row. A newer write to the same thing replaces the older one that is still waiting. */
async function enqueue(row: Omit<Row, 'id' | 'createdAt'>) {
  const existing = (await readRows()).filter((other) => other.key === row.key && other.user === row.user && !other.failed)
  await dbWrite(stores.outbox, (store) => {
    for (const other of existing) if (other.id !== undefined) store.delete(other.id)
    store.add({ ...row, createdAt: Date.now() })
  })
  outbox.rows = await readRows()
  countStatus()
}

function countStatus() {
  const user = mirror.user
  const mine = outbox.rows.filter((row) => row.user === user)
  offlineStatus.pending = mine.filter((row) => !row.failed).length
  offlineStatus.failed = mine.filter((row) => row.failed)
    .map((row) => ({ id: row.id!, label: row.label, reason: row.failed! }))
  offlineStatus.waitingUnlock = mine.filter((row) =>
    !row.failed && row.op.kind === 'favorite' && row.op.sync && vaultState.value !== 'unlocked').length
}

/** Queues a favorite change. The mirror shows it at once. Tags default to those of a post read lately. */
export async function enqueueFavorite(board: string, postId: number, wanted: boolean, sync: boolean, known?: PostTags) {
  const user = mirror.user
  if (user === undefined) throw new Error('Sign in to save favorites.')
  setFavoriteLocal(board, postId, wanted)
  // The tags travel with the favorite, so search finds it without reading the board again.
  const tags = wanted ? known ?? await cachedPostTags(board, postId) : undefined
  await enqueue({
    user,
    key: `favorite|${favoriteKey(board, postId)}`,
    label: `${wanted ? 'Favorite' : 'Unfavorite'} ${board} #${postId}`,
    op: { kind: 'favorite', board, postId, wanted, sync, tags }
  })
  scheduleFlush()
}

/** Creates an album on this device now; the server id replaces its local id once sent. */
export async function enqueueAlbumCreate(title: string): Promise<Album> {
  const user = mirror.user
  if (user === undefined) throw new Error('Sign in to make albums.')
  const album = addAlbumLocal(title, useAuthStore().user?.name ?? '')
  await enqueue({
    user,
    key: `album|${album.id}`,
    label: `Create album “${title}”`,
    op: { kind: 'album.create', localId: album.id, title }
  })
  scheduleFlush()
  return album
}

export async function enqueueAlbumItem(localOrServerId: number, board: string, postId: number, present: boolean) {
  const user = mirror.user
  if (user === undefined) throw new Error('Sign in to edit albums.')
  // A picker may still hold the local id of an album that was sent meanwhile.
  const albumId = resolvedAlbumId(localOrServerId)
  setAlbumItemLocal(albumId, { board, postId }, present)
  const tags = present ? await cachedPostTags(board, postId) : undefined
  const title = mirror.albums.find((album) => album.id === albumId)?.title ?? 'album'
  await enqueue({
    user,
    key: `item|${albumId}|${favoriteKey(board, postId)}`,
    label: `${present ? 'Add to' : 'Remove from'} “${title}”`,
    op: present
      ? { kind: 'album.add', albumId, board, postId, tags }
      : { kind: 'album.remove', albumId, board, postId }
  })
  scheduleFlush()
}

/** Drops a refused write the user has chosen to give up on. */
export async function dismissFailed(id: number) {
  const row = outbox.rows.find((other) => other.id === id)
  const localId = row?.op.kind === 'album.create' ? row.op.localId : undefined
  const dependents = localId === undefined ? [] : outbox.rows.filter((other) =>
    (other.op.kind === 'album.add' || other.op.kind === 'album.remove') && other.op.albumId === localId)
  await dbWrite(stores.outbox, (store) => {
    store.delete(id)
    for (const other of dependents) if (other.id !== undefined) store.delete(other.id)
  })
  if (localId !== undefined) removeAlbumLocal(localId)
  outbox.rows = await readRows()
  countStatus()
}

export function scheduleFlush(delay = 0) {
  clearTimeout(timer)
  timer = setTimeout(() => void flushOutbox(), delay)
}

/** Sends the queued writes. One pass runs at a time; a call during a pass joins it. */
export function flushOutbox(): Promise<void> {
  flushing ??= runFlush().finally(() => {
    flushing = undefined
  })
  return flushing
}

async function runFlush() {
  if (!offlineStatus.online) return
  const auth = useAuthStore()
  offlineStatus.syncing = true
  try {
    // Read the session again: a cached identity has no CSRF token to send writes with.
    await auth.readAccount()
    const user = auth.user
    if (!user || mirror.user !== user.id) return
    outbox.rows = await readRows()
    const skipped = new Set<number>()
    let sent = 0
    for (;;) {
      const row = outbox.rows.find((other) => other.user === user.id && !other.failed && !skipped.has(other.id!))
      if (!row) break
      if (row.op.kind === 'favorite' && row.op.sync && vaultState.value !== 'unlocked') {
        skipped.add(row.id!)
        continue
      }
      if (row.op.kind === 'album.add' || row.op.kind === 'album.remove') {
        const albumId = row.op.albumId
        const parent = outbox.rows.find((other) => other.op.kind === 'album.create' && other.op.localId === albumId)
        if (parent?.failed) {
          await markFailed(row, `The album was not created: ${parent.failed}`)
          continue
        }
      }
      try {
        const result = await execute(row, auth.csrfToken)
        await settle(row, result)
        sent++
      } catch (reason) {
        const status = (reason as { status?: number }).status
        const permanent = (reason as { permanent?: boolean }).permanent === true
        if (isNetworkFailure(reason) || status === 401 || (status === 403 && !permanent)) break
        await markFailed(row, reason instanceof Error ? reason.message : 'The server refused this change.')
        // Reconcile the local mirror when a write to an album is permanently refused.
        if (row.op.kind === 'album.add') {
          setAlbumItemLocal(row.op.albumId, { board: row.op.board, postId: row.op.postId }, false)
        } else if (row.op.kind === 'album.remove') {
          setAlbumItemLocal(row.op.albumId, { board: row.op.board, postId: row.op.postId }, true)
        }
      }
      outbox.rows = await readRows()
    }
    countStatus()
    const stale = mirror.at === undefined || Date.now() - mirror.at > mirrorMaxAge
    if (!outbox.rows.some((row) => row.user === user.id && !row.failed) && !skipped.size && (sent > 0 || stale)) {
      await refreshAccountMirror(user.id).catch(() => {})
      offlineStatus.lastSync = Date.now()
    }
  } catch {
    // The session or the network is down. The queue stays as it is.
  } finally {
    offlineStatus.syncing = false
    countStatus()
    if (outbox.rows.some((row) => !row.failed)) {
      clearTimeout(timer)
      timer = setTimeout(() => void flushOutbox(), retryInterval)
    }
  }
}

/** Sends one row. Returns the server id for an album created. */
async function execute(row: Row, csrfToken: string): Promise<{ serverId?: number }> {
  const op = row.op
  if (op.kind === 'favorite') {
    // The mirror already holds the latest intent; a reply for an older one must not overwrite it.
    await writeFavorite(op.board, op.postId, op.wanted, op.tags)
    return {}
  }
  if (op.kind === 'album.create') {
    if (op.serverId !== undefined) {
      albumIds.set(op.localId, op.serverId)
      replaceAlbumId(op.localId, op.serverId)
      return { serverId: op.serverId }
    }
    const album = await tanakaRequest<Album>(albumsApi, 'POST', { title: op.title }, csrfToken)
    // Recorded before anything else, so a restart after this point does not create it again.
    await dbPut(stores.outbox, { ...row, op: { ...op, serverId: album.id } })
    albumIds.set(op.localId, album.id)
    replaceAlbumId(op.localId, album.id)
    return { serverId: album.id }
  }
  if (op.kind === 'album.add') {
    await tanakaRequest(`${albumsApi}/${op.albumId}/items`, 'POST', {
      board: op.board,
      postId: op.postId,
      rating: op.tags?.rating,
      tags: op.tags
    }, csrfToken)
    return {}
  }
  const query = new URLSearchParams({ board: op.board, postId: String(op.postId) })
  await tanakaRequest(`${albumsApi}/${op.albumId}/items?${query}`, 'DELETE', undefined, csrfToken)
  return {}
}

/**
 * Removes a sent row. When an album was created, the queued item writes that
 * point at its local id are rewritten to the server id in the same transaction.
 */
async function settle(row: Row, result: { serverId?: number }) {
  const op = row.op
  const dependents = op.kind === 'album.create' && result.serverId !== undefined
    ? (await readRows()).filter((other) =>
      other.user === row.user && (other.op.kind === 'album.add' || other.op.kind === 'album.remove') &&
      other.op.albumId === op.localId)
    : []
  await dbWrite(stores.outbox, (store) => {
    if (row.id !== undefined) store.delete(row.id)
    for (const other of dependents) {
      store.put({ ...other, op: { ...other.op, albumId: result.serverId! } })
    }
  })
  outbox.rows = await readRows()
}

async function markFailed(row: Row, reason: string) {
  const next: Row = { ...row, failed: reason }
  await dbPut(stores.outbox, next)
  outbox.rows = outbox.rows.map((other) => other.id === row.id ? next : other)
  countStatus()
}

/** Connects the queue and the mirror to the signed-in account and the network. Call once at startup. */
export function startOutboxSync() {
  const auth = useAuthStore()
  void readRows().then((rows) => {
    outbox.rows = rows
    countStatus()
  })
  window.addEventListener('online', () => {
    offlineStatus.online = true
    scheduleFlush()
  })
  window.addEventListener('offline', () => {
    offlineStatus.online = false
    countStatus()
  })
  watch(() => vaultState.value, () => {
    countStatus()
    scheduleFlush()
  })
  watch(() => auth.user?.id, async (id, previous) => {
    if (previous !== undefined && previous !== id) await clearAccountMirror(previous)
    if (id !== undefined && id !== mirror.user) await loadAccountMirror(id)
    countStatus()
    scheduleFlush()
  }, { immediate: true })
}

export async function discardAccountWrites(user: number) {
  const rows = await readRows()
  await dbWrite(stores.outbox, (store) => {
    for (const row of rows) {
      if (row.user === user && row.id !== undefined) store.delete(row.id)
    }
  }).catch(() => {})
  outbox.rows = await readRows()
}
