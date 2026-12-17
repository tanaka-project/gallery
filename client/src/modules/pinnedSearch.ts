import { ref, watch } from 'vue'
import { loadActivity, searchKey, setPinned, type SavedSearch } from '@/modules/activity'
import { settle } from '@/modules/ignite'
import { announce } from '@/modules/shortcuts'
import { useAuthStore } from '@/stores/auth'

/**
 * The signed-in user's pinned searches, by key, shared by every search panel
 * on the page (the gallery's column, the header's and the phone's sheet).
 * Each key keeps the records the server stores: an older record names sort,
 * width and height apart, and the server unpins only the record it was sent.
 */
const pinned = ref(new Map<string, SavedSearch[]>())
const busy = ref(false)
let watching = false
let generation = 0

function follow() {
  if (watching) return
  watching = true
  const auth = useAuthStore()
  watch(() => auth.user?.id, async (id) => {
    const ticket = ++generation
    pinned.value = new Map()
    if (id === undefined) return
    try {
      const activity = await loadActivity()
      if (ticket !== generation) return
      const next = new Map<string, SavedSearch[]>()
      for (const { id: _id, seenAt: _seen, pinnedAt: _pinned, ...search } of activity.pinned) {
        const key = searchKey(search)
        next.set(key, [...(next.get(key) ?? []), search])
      }
      pinned.value = next
    } catch {
      // Pinning stays available; the state shows once a pin succeeds.
    }
  }, { immediate: true })
}

/** Whether a search is pinned, and pinning or unpinning it. */
export function usePinnedSearch() {
  follow()
  const auth = useAuthStore()

  function isPinned(search: SavedSearch | undefined) {
    return Boolean(search && pinned.value.has(searchKey(search)))
  }

  /** Pins or unpins; settles `button` on a pin and announces the outcome. */
  async function toggle(search: SavedSearch, button?: HTMLElement) {
    if (busy.value) return
    if (!auth.isLoggedIn) return announce('Sign in to pin searches.')
    const user = auth.user?.id
    const key = searchKey(search)
    const records = pinned.value.get(key)
    busy.value = true
    try {
      if (records) {
        for (const record of records) await setPinned(record, false, auth.csrfToken)
      } else {
        await setPinned(search, true, auth.csrfToken)
      }
      if (auth.user?.id !== user) return
      const next = new Map(pinned.value)
      if (records) next.delete(key)
      else next.set(key, [search])
      pinned.value = next
      if (!records) settle(button)
      announce(records ? 'Search unpinned' : 'Search pinned to Home')
    } catch (reason) {
      announce(reason instanceof Error ? reason.message : 'Could not update the pinned search.')
    } finally {
      busy.value = false
    }
  }

  return { isPinned, toggle, busy }
}
