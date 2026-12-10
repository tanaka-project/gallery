// One IndexedDB database holds everything the offline features keep on this
// device: the outbox of account writes, a per-account mirror of favorites and
// albums, settings, and the metadata of cached media. The service worker opens
// the same database (service-worker.js), so keep the version and stores in step.

export const offlineDbName = 'tanaka-offline'
const version = 1

export const stores = {
  outbox: 'outbox',
  mirror: 'mirror',
  settings: 'settings',
  media: 'media'
} as const

let opened: Promise<IDBDatabase> | undefined

export function openOfflineDb(): Promise<IDBDatabase> {
  opened ??= new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('IndexedDB is unavailable.'))
    const request = indexedDB.open(offlineDbName, version)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(stores.outbox)) db.createObjectStore(stores.outbox, { keyPath: 'id', autoIncrement: true })
      if (!db.objectStoreNames.contains(stores.mirror)) db.createObjectStore(stores.mirror, { keyPath: 'key' })
      if (!db.objectStoreNames.contains(stores.settings)) db.createObjectStore(stores.settings, { keyPath: 'key' })
      if (!db.objectStoreNames.contains(stores.media)) {
        const media = db.createObjectStore(stores.media, { keyPath: 'url' })
        media.createIndex('lastUsed', 'lastUsed')
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('IndexedDB could not open.'))
    request.onblocked = () => reject(new Error('Another Tanaka tab is upgrading the offline store.'))
  }).catch((reason) => {
    opened = undefined
    throw reason
  })
  return opened
}

function done<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

export async function dbGet<T>(store: string, key: IDBValidKey): Promise<T | undefined> {
  const db = await openOfflineDb()
  return done(db.transaction(store, 'readonly').objectStore(store).get(key) as IDBRequest<T | undefined>)
}

export async function dbAll<T>(store: string): Promise<T[]> {
  const db = await openOfflineDb()
  return done(db.transaction(store, 'readonly').objectStore(store).getAll() as IDBRequest<T[]>)
}

export async function dbPut(store: string, value: unknown): Promise<void> {
  const db = await openOfflineDb()
  await done(db.transaction(store, 'readwrite').objectStore(store).put(value))
}

export async function dbDelete(store: string, key: IDBValidKey): Promise<void> {
  const db = await openOfflineDb()
  await done(db.transaction(store, 'readwrite').objectStore(store).delete(key))
}

export async function dbClear(store: string): Promise<void> {
  const db = await openOfflineDb()
  await done(db.transaction(store, 'readwrite').objectStore(store).clear())
}

/** Runs several writes in one transaction, so the outbox stays consistent. */
export async function dbWrite(store: string, work: (objectStore: IDBObjectStore) => Promise<unknown> | void): Promise<void> {
  const db = await openOfflineDb()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite')
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error ?? new Error('The offline store write was aborted.'))
    Promise.resolve(work(tx.objectStore(store))).catch(reject)
  })
}
