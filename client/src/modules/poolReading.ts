import { computed, ref, watch } from 'vue'
import { useEventListener } from '@vueuse/core'
import { useAuthStore } from '@/stores/auth'
import { recording } from './activity'
import { galleryHandoff } from './galleryNavigation'
import { offlineStatus } from './offlineStatus'
import { tanakaRequest } from './tanakaApi'

interface Series {
  board: string
  poolId: number
  path: string
}

// Save the post, not its ordinal: an edited series can gain pages before it.
export function usePoolReading(series: () => Series | undefined, active: () => boolean) {
  const auth = useAuthStore()
  const scope = computed(() => {
    const source = series()
    if (source && recording.value.post && auth.loaded) return { ...source, owner: auth.user?.id }
  })
  const scopeKey = computed(() => {
    const current = scope.value
    return current ? JSON.stringify([current.owner ?? null, current.board, current.poolId, current.path]) : ''
  })
  const connected = computed(() => offlineStatus.online && !offlineStatus.sessionCached)
  const postId = ref<number>()
  const syncError = ref('')
  const endpoint = '/activity/pool-reading'
  let revision = 0
  let pending: number | undefined
  let saving = false

  async function refresh() {
    const current = scope.value
    if (!current || !active()) return
    const { owner, board, poolId } = current
    if (!owner) {
      try {
        const saved = sessionStorage.getItem('tanaka-reading:guest:pool:' + board + ':' + poolId)
        postId.value = saved ? JSON.parse(saved).id : undefined
      } catch { /* Guest storage is optional. */ }
      return
    }
    if (pending) return save()
    if (saving || !connected.value) return
    const ticket = ++revision
    try {
      const result = await tanakaRequest<{ postId: number }>(endpoint, 'POST', { owner, board, poolId }, auth.csrfToken)
      if (ticket !== revision) return
      postId.value = result.postId || undefined
      syncError.value = ''
    } catch {
      if (ticket === revision) syncError.value = 'Couldn’t load your reading position.'
    }
  }

  // Serialise rapid swipes, keeping only the latest waiting page. An old
  // response must never replace a newer local position or another account.
  async function save() {
    const current = scope.value
    const key = scopeKey.value
    if (!current?.owner || saving || !pending || !connected.value) return
    const { owner, board, poolId } = current
    saving = true
    try {
      while (pending && scopeKey.value === key) {
        const id: number = pending
        pending = undefined
        try {
          await tanakaRequest(endpoint, 'PUT', { owner, board, poolId, postId: id }, auth.csrfToken)
          if (scopeKey.value === key) syncError.value = ''
        } catch {
          if (scopeKey.value === key) {
            pending ??= id
            syncError.value = 'Couldn’t sync your reading position.'
          }
          break
        }
      }
    } finally {
      if (scopeKey.value === key) saving = false
    }
  }

  watch(scopeKey, () => {
    revision++
    postId.value = pending = undefined
    syncError.value = ''
    saving = false
    void refresh()
  }, { immediate: true })
  watch([active, connected], ([visible, online]) => {
    if (online && pending) void save()
    else if (visible && online) void refresh()
  })
  useEventListener(document, 'visibilitychange', () => {
    if (!document.hidden) void refresh()
  })
  useEventListener(window, 'pageshow', event => { if (event.persisted) void refresh() })
  watch(galleryHandoff, handoff => {
    const current = scope.value
    if (!current || !handoff || handoff.returnTo !== current.path || handoff.board !== current.board) return
    revision++
    postId.value = handoff.post.id
    if (current.owner) {
      pending = postId.value
      void save()
    } else {
      try {
        sessionStorage.setItem('tanaka-reading:guest:pool:' + current.board + ':' + current.poolId, JSON.stringify({ id: postId.value }))
      } catch { /* The in-memory position still works. */ }
    }
  })
  return { postId, syncError, retry: refresh }
}
