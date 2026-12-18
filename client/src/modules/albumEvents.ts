import { onActivated, onDeactivated, onUnmounted, ref, watch, type Ref } from 'vue'
import { isLocalAlbum } from '@/modules/accountMirror'
import { offlineStatus } from '@/modules/offlineStatus'
import { albumsApi } from '@/modules/albums'

export type AlbumEventKind = 'items' | 'pending' | 'settings' | 'members' | 'deleted' | 'removed'

export interface AlbumEvent {
  albumId: number
  kind: AlbumEventKind
}

/**
 * Keeps a live EventSource open for the currently visible album and invokes
 * callbacks when another member or device changes it. Pauses automatically
 * while the tab is hidden or the album page is deactivated in keep-alive.
 */
export function useAlbumEvents(
  albumId: Ref<number>,
  handlers: {
    onChanged: (kind: AlbumEventKind | 'reconnect') => void
    onRemoved: (kind: 'deleted' | 'removed') => void
  }
) {
  const active = ref(true)
  const visible = ref(typeof document === 'undefined' || document.visibilityState === 'visible')
  let source: EventSource | undefined
  let debounceTimer: ReturnType<typeof setTimeout> | undefined
  let pendingKind: AlbumEventKind | 'reconnect' | undefined
  let closedByRemoval = false

  function close() {
    clearTimeout(debounceTimer)
    debounceTimer = undefined
    pendingKind = undefined
    if (source) {
      source.close()
      source = undefined
    }
  }

  function scheduleChange(kind: AlbumEventKind | 'reconnect') {
    pendingKind = kind
    clearTimeout(debounceTimer)
    debounceTimer = setTimeout(() => {
      const next = pendingKind
      pendingKind = undefined
      if (next) handlers.onChanged(next)
    }, 220)
  }

  function connect() {
    close()
    closedByRemoval = false
    const id = albumId.value
    if (!active.value || !visible.value || !offlineStatus.online || !Number.isFinite(id) || id < 1 || isLocalAlbum(id)) {
      return
    }
    if (typeof EventSource === 'undefined') return
    const url = `/tanaka-api${albumsApi}/${encodeURIComponent(String(id))}/access/events`
    const stream = new EventSource(url)
    source = stream
    stream.addEventListener('album', (message) => {
      try {
        const event = JSON.parse((message as MessageEvent).data) as AlbumEvent
        if (event.albumId !== albumId.value) return
        if (event.kind === 'deleted' || event.kind === 'removed') {
          closedByRemoval = true
          close()
          handlers.onRemoved(event.kind)
          return
        }
        scheduleChange(event.kind)
      } catch {
        // Ignore malformed event payloads.
      }
    })
  }

  function onVisibility() {
    const next = document.visibilityState === 'visible'
    if (next === visible.value) return
    visible.value = next
    if (next) {
      connect()
      if (active.value && !closedByRemoval) scheduleChange('reconnect')
    } else {
      close()
    }
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisibility)
  }

  watch([albumId, active, () => offlineStatus.online], () => {
    if (active.value && visible.value && offlineStatus.online) connect()
    else close()
  }, { immediate: true })

  onActivated(() => { active.value = true })
  onDeactivated(() => {
    active.value = false
    close()
  })
  onUnmounted(() => {
    close()
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', onVisibility)
    }
  })
}
