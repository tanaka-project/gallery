import { reactive } from 'vue'
import { clearPostCache } from '@/modules/postCache'
import { dbDelete, dbGet, dbPut, stores } from '@/modules/offlineDb'
import { isNetworkFailure, tanakaRequest } from '@/modules/tanakaApi'
import { offlineStatus } from '@/modules/offlineStatus'
import { rememberAlbumBoards } from '@/modules/boards'
import { albumsApi, type Album, type AlbumDetail, type AlbumItem } from '@/modules/albums'

// A copy of this account's favorites and albums on this device. The server
// stays the source of truth: while the outbox has writes waiting, the copy is
// the server state plus those writes, so reads and edits stay consistent.
// Only one account's mirror is in memory at a time, and it is removed on
// sign-out (see clearAccountMirror).

interface Snapshot {
  favorites: string[]
  /** False until the full favorites list has been read at least once. */
  favoritesComplete: boolean
  albums: Album[]
  items: Record<string, AlbumItem[]>
  at?: number
}

export const mirror = reactive({
  user: undefined as number | undefined,
  favorites: new Set<string>(),
  favoritesComplete: false,
  albums: [] as Album[],
  items: {} as Record<string, AlbumItem[]>,
  at: undefined as number | undefined
})

const maxAlbumsRefreshed = 100

export function favoriteKey(board: string, postId: number) {
  return `${board}|${postId}`
}

function mirrorKey(user: number) {
  return `account:${user}`
}

export async function loadAccountMirror(user: number) {
  const saved = await dbGet<Snapshot & { key: string }>(stores.mirror, mirrorKey(user)).catch(() => undefined)
  mirror.user = user
  mirror.favorites = new Set(saved?.favorites ?? [])
  mirror.favoritesComplete = saved?.favoritesComplete ?? false
  mirror.albums = saved?.albums ?? []
  mirror.items = saved?.items ?? {}
  mirror.at = saved?.at
}

async function persist() {
  if (mirror.user === undefined) return
  const snapshot: Snapshot & { key: string } = {
    key: mirrorKey(mirror.user),
    favorites: [...mirror.favorites],
    favoritesComplete: mirror.favoritesComplete,
    albums: mirror.albums,
    items: mirror.items,
    at: mirror.at
  }
  await dbPut(stores.mirror, snapshot).catch(() => {
    // Storage can be full or blocked; the in-memory copy still serves this visit.
  })
}

export async function clearAccountMirror(user?: number) {
  const target = user ?? mirror.user
  if (target !== undefined) await dbDelete(stores.mirror, mirrorKey(target)).catch(() => {})
  await clearPostCache()
  mirror.user = undefined
  mirror.favorites = new Set()
  mirror.favoritesComplete = false
  mirror.albums = []
  mirror.items = {}
  mirror.at = undefined
}

/** True or false when known; undefined when the full list was never read. */
export function isFavorite(board: string, postId: number): boolean | undefined {
  const key = favoriteKey(board, postId)
  if (mirror.favorites.has(key)) return true
  return mirror.favoritesComplete ? false : undefined
}

export function setFavoriteLocal(board: string, postId: number, wanted: boolean) {
  const key = favoriteKey(board, postId)
  if (wanted && !mirror.favorites.has(key)) mirror.favorites = new Set([key, ...mirror.favorites])
  else if (!wanted) mirror.favorites.delete(key)
  void persist()
}

export function localAlbumId() {
  // Negative ids cannot collide with server ids; the outbox swaps them on sync.
  return -(Math.floor(Math.random() * 1e9) + 1)
}

export function isLocalAlbum(id: number) {
  return id < 0
}

export function albumList() {
  return mirror.albums
}

export function albumItems(id: number): AlbumItem[] | undefined {
  return mirror.items[String(id)]
}

export function albumContains(id: number, board: string, postId: number) {
  return (mirror.items[String(id)] ?? []).some((item) => item.board === board && item.postId === postId)
}

export function addAlbumLocal(title: string, ownerName = ''): Album {
  const album: Album = {
    id: localAlbumId(),
    title,
    shareToken: null,
    role: 'owner',
    ownerId: mirror.user ?? 0,
    ownerName,
    memberCount: 0,
    covers: []
  }
  mirror.albums = [album, ...mirror.albums]
  mirror.items = { ...mirror.items, [String(album.id)]: [] }
  void persist()
  return album
}

export function updateAlbumLocal(updated: Partial<Album> & { id: number }) {
  mirror.albums = mirror.albums.map((album) => album.id === updated.id ? { ...album, ...updated } : album)
  void persist()
}

export function setAlbumItemLocal(id: number, item: AlbumItem, present: boolean) {
  const current = mirror.items[String(id)] ?? []
  const others = current.filter((row) => !(row.board === item.board && row.postId === item.postId))
  mirror.items = { ...mirror.items, [String(id)]: present ? [item, ...others] : others }
  void persist()
}

/** Moves a local album to the id the server gave it. */
export function replaceAlbumId(localId: number, serverId: number) {
  mirror.albums = mirror.albums.map((album) => album.id === localId ? { ...album, id: serverId } : album)
  const { [String(localId)]: moved, ...rest } = mirror.items
  mirror.items = moved ? { ...rest, [String(serverId)]: moved } : rest
  void persist()
}

export function removeAlbumLocal(id: number) {
  mirror.albums = mirror.albums.filter((album) => album.id !== id)
  const { [String(id)]: _removed, ...rest } = mirror.items
  mirror.items = rest
  void persist()
}

/**
 * Reads everything from the server into the mirror. Callers skip this while
 * writes are waiting, so server state never overwrites a local change.
 */
export async function refreshAccountMirror(user: number) {
  const [favorites, albums] = await Promise.all([
    tanakaRequest<{ board: string; postId: number }[]>('/profile/favorites'),
    tanakaRequest<Album[]>(albumsApi)
  ])
  for (const album of albums) rememberAlbumBoards(album.boards)
  const items: Record<string, AlbumItem[]> = {}
  await Promise.all(albums.slice(0, maxAlbumsRefreshed).map(async (album) => {
    const detail = await tanakaRequest<AlbumDetail>(`${albumsApi}/${album.id}`)
    rememberAlbumBoards(detail.boards)
    items[String(album.id)] = detail.items ?? []
  }))
  if (mirror.user !== user) return
  mirror.favorites = new Set(favorites.map((row) => favoriteKey(row.board, row.postId)))
  mirror.favoritesComplete = true
  mirror.albums = albums
  mirror.items = items
  mirror.at = Date.now()
  await persist()
}

/** Newest first, including recent saves waiting to sync. */
export function favoritesList(): { board: string; postId: number }[] {
  return [...mirror.favorites].map((key) => {
    const [board, id] = key.split('|')
    return { board, postId: Number(id) }
  })
}

/** Replaces the album list from a server read, keeping the items already known. */
export function setAlbumList(albums: Album[]) {
  mirror.albums = albums
  void persist()
}

/** Returns the cached album detail from the local mirror if available, without waiting on the network. */
export function cachedAlbumDetail(id: number): AlbumDetail | undefined {
  const album = mirror.albums.find((row) => row.id === id)
  if (!album) return undefined
  rememberAlbumBoards(album.boards)
  return { ...album, shareToken: album.shareToken ?? null, items: mirror.items[String(id)] ?? [] }
}

/**
 * An album's detail: from the server when it is reachable and nothing is
 * waiting to be sent, otherwise from the mirror. Local albums always come from
 * the mirror, as the server does not know their ids yet.
 */
export async function albumDetail(id: number): Promise<AlbumDetail> {
  if (!isLocalAlbum(id) && offlineStatus.online && offlineStatus.pending === 0) {
    try {
      const detail = await tanakaRequest<AlbumDetail>(`${albumsApi}/${id}`)
      rememberAlbumBoards(detail.boards)
      return detail
    } catch (reason) {
      if (!isNetworkFailure(reason)) throw reason
    }
  }
  const cached = cachedAlbumDetail(id)
  if (!cached) throw new Error(offlineStatus.online ? 'Could not find this album.' : 'This album is not saved on this device.')
  return cached
}

/** The album list: from the server when reachable and nothing is waiting, else from the mirror. */
export async function readAlbums(): Promise<Album[]> {
  if (offlineStatus.online && offlineStatus.pending === 0) {
    try {
      const list = await tanakaRequest<Album[]>(albumsApi)
      for (const album of list) rememberAlbumBoards(album.boards)
      setAlbumList(list)
      return list
    } catch (reason) {
      if (!isNetworkFailure(reason)) throw reason
    }
  }
  for (const album of mirror.albums) rememberAlbumBoards(album.boards)
  return mirror.albums
}
