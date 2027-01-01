import { computed, ref, watch } from 'vue'
import {
  loadActivity, savePinOrder, searchBaseKey, searchKey, searchLabel, setPinInFeed, setPinned,
  type PinnedSearch, type SavedSearch
} from '@/modules/activity'
import { isFeedEligible } from '@/modules/feedEligibility'
import { clearFeedMutes } from '@/modules/feed'
import { settle } from '@/modules/ignite'
import { announce } from '@/modules/shortcuts'
import { useAuthStore } from '@/stores/auth'

/**
 * The signed-in user's pinned searches, ordered as saved on the server and
 * shared across the Pins panel, SearchPanel, and Feed.
 */
const list = ref<PinnedSearch[]>([])
const loaded = ref(false)
const busy = ref(false)
let watching = false
let generation = 0
let inFlight: Promise<PinnedSearch[]> | undefined

const pinnedByKey = computed(() => {
  const map = new Map<string, SavedSearch[]>()
  for (const { id: _id, seenAt: _seen, pinnedAt: _pinned, inFeed: _inFeed, position: _pos, ...search } of list.value) {
    const key = searchKey(search)
    map.set(key, [...(map.get(key) ?? []), search])
  }
  return map
})

const pinnedByBaseKey = computed(() => {
  const set = new Set<string>()
  for (const pin of list.value) set.add(searchBaseKey(pin))
  return set
})

async function refresh(force = false): Promise<PinnedSearch[]> {
  const auth = useAuthStore()
  const owner = auth.user?.id
  if (owner === undefined) {
    list.value = []
    loaded.value = true
    return []
  }
  if (inFlight && !force) return inFlight
  const ticket = ++generation
  let run: Promise<PinnedSearch[]> | undefined
  run = (async () => {
    try {
      const activity = await loadActivity()
      if (ticket !== generation || auth.user?.id !== owner) return list.value
      list.value = activity.pinned
      loaded.value = true
      return list.value
    } catch {
      return list.value
    } finally {
      if (inFlight === run) inFlight = undefined
    }
  })()
  inFlight = run
  return run
}

function follow() {
  if (watching) return
  watching = true
  const auth = useAuthStore()
  watch(() => auth.user?.id, (id) => {
    generation++
    inFlight = undefined
    list.value = []
    clearFeedMutes()
    loaded.value = id === undefined
    if (id !== undefined) void refresh(true)
  }, { immediate: true })
}

/** Shared access to pinned searches: membership, feed flags, ordering and pinning. */
export function usePinnedSearch() {
  follow()
  const auth = useAuthStore()

  function isPinned(search: SavedSearch | undefined) {
    return Boolean(search && pinnedByKey.value.has(searchKey(search)))
  }

  function hasSameTagsPin(search: SavedSearch | undefined) {
    return Boolean(search && !isPinned(search) && pinnedByBaseKey.value.has(searchBaseKey(search)))
  }

  /** Pins or unpins; settles `button` on a pin and announces the outcome. */
  async function toggle(search: SavedSearch, button?: HTMLElement) {
    if (busy.value) return
    if (!auth.isLoggedIn) return announce('Sign in to pin searches.')
    const user = auth.user?.id
    const key = searchKey(search)
    const records = pinnedByKey.value.get(key)
    busy.value = true
    try {
      let updated = false
      if (records) {
        for (const record of records) await setPinned(record, false, auth.csrfToken)
      } else {
        const res = await setPinned(search, true, auth.csrfToken, isFeedEligible(search))
        updated = Boolean(res.updated)
      }
      if (auth.user?.id !== user) return
      if (records) {
        list.value = list.value.filter((item) => searchKey(item) !== key)
      } else {
        settle(button)
        await refresh(true)
      }
      announce(records ? 'Search unpinned' : updated ? 'Pinned search updated' : 'Search pinned to Home')
    } catch (reason) {
      announce(reason instanceof Error ? reason.message : 'Could not update the pinned search.')
    } finally {
      busy.value = false
    }
  }

  async function remove(pin: PinnedSearch) {
    if (!auth.isLoggedIn) return false
    const { id: _id, seenAt: _seen, pinnedAt: _pinned, inFeed: _inFeed, position: _pos, ...search } = pin
    try {
      await setPinned(search, false, auth.csrfToken)
      list.value = list.value.filter((item) => item.id !== pin.id)
      announce(`Unpinned ${searchLabel(pin)}`)
      return true
    } catch (reason) {
      announce(reason instanceof Error ? reason.message : 'Could not unpin the search.')
      return false
    }
  }

  async function toggleInFeed(pin: PinnedSearch) {
    if (!auth.isLoggedIn || !isFeedEligible(pin)) return
    const next = pin.inFeed === false
    const previous = pin.inFeed
    list.value = list.value.map((item) => item.id === pin.id ? { ...item, inFeed: next } : item)
    try {
      await setPinInFeed(pin.id, next, auth.csrfToken)
      announce(next ? `${searchLabel(pin)} added to Feed` : `${searchLabel(pin)} removed from Feed`)
    } catch (reason) {
      list.value = list.value.map((item) => item.id === pin.id ? { ...item, inFeed: previous } : item)
      announce(reason instanceof Error ? reason.message : 'Could not update Feed setting.')
    }
  }

  async function reorder(from: number, to: number) {
    if (!auth.isLoggedIn || from === to || from < 0 || to < 0 || from >= list.value.length || to >= list.value.length) return
    const previous = list.value
    const next = [...list.value]
    const [moved] = next.splice(from, 1)
    if (!moved) return
    next.splice(to, 0, moved)
    list.value = next.map((item, index) => ({ ...item, position: index }))
    try {
      await savePinOrder(next.map((item) => item.id), auth.csrfToken)
    } catch (reason) {
      list.value = previous
      announce(reason instanceof Error ? reason.message : 'Could not save pin order.')
    }
  }

  return { list, loaded, busy, refresh, isPinned, hasSameTagsPin, toggle, remove, toggleInFeed, reorder }
}
