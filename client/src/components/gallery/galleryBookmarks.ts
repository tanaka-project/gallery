import { computed, shallowRef, watch } from 'vue'
import { showBookmarks } from './galleryAppearance'
import { privateSession } from '@/modules/browsing'
import type { GalleryPosition } from '@/modules/galleryLayout'
import { offlineStatus } from '@/modules/offlineStatus'
import { tanakaRequest } from '@/modules/tanakaApi'
import { useAuthStore } from '@/stores/auth'

export interface Bookmark extends GalleryPosition {
  key: string
  board: string
  time: number | null
  within: number
}

// The parent keys the component by search signature. A scope change must
// immediately drop the previous account's marks, even with a read in flight.
export function useGalleryBookmarks(query: string, report: (text: string) => void) {
  const auth = useAuthStore()
  const marks = shallowRef<Bookmark[]>([])
  const scope = computed(() => !auth.loaded ? undefined : privateSession.value ? 'private' : auth.user?.id ?? 'guest')
  const storageKey = 'tanaka-gallery-marks-v1:' + query
  let generation = 0
  let queue = Promise.resolve()

  function update(method: 'POST' | 'PUT' | 'DELETE', mark?: Bookmark, saved?: () => void) {
    const owner = scope.value
    if (owner === undefined) return report('Waiting for your account.')
    if (typeof owner === 'number' && (!offlineStatus.online || offlineStatus.sessionCached)) {
      if (method !== 'POST') report('Reconnect to change bookmarks.')
      return
    }
    const ticket = generation
    const token = auth.csrfToken
    queue = queue.then(async () => {
      if (ticket !== generation) return
      let next: Bookmark[]
      if (typeof owner === 'number') {
        const response = await tanakaRequest<{ marks: Bookmark[] }>('/activity/bookmarks', method,
          { owner, query, mark }, token)
        next = response.marks
      } else {
        const stored = owner === 'guest' ? JSON.parse(localStorage.getItem(storageKey) ?? '[]') : marks.value
        if (!Array.isArray(stored)) throw new Error()
        next = !mark ? stored : method === 'DELETE' ? stored.filter(m => m.key !== mark.key) : [...stored, mark]
        if (owner === 'guest' && mark) {
          if (next.length) localStorage.setItem(storageKey, JSON.stringify(next))
          else localStorage.removeItem(storageKey)
        }
      }
      if (ticket === generation) {
        marks.value = next
        saved?.()
      }
    }).catch(() => {
      if (ticket === generation) report(method === 'POST' ? 'Couldn’t load bookmarks.' : 'Couldn’t update bookmarks.')
    })
  }
  watch(scope, () => {
    generation++
    queue = Promise.resolve()
    marks.value = []
    if (showBookmarks.value && scope.value !== undefined) update('POST')
  }, { immediate: true, flush: 'sync' })
  watch(() => offlineStatus.online && !offlineStatus.sessionCached, ready => {
    if (ready && showBookmarks.value && typeof scope.value === 'number') update('POST')
  })
  // Hiding the margin must not clear private marks or cancel pending writes.
  watch(showBookmarks, enabled => {
    if (enabled && scope.value !== undefined && scope.value !== 'private') update('POST')
  })
  return { marks, update, scope }
}
