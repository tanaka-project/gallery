import { computed, reactive, ref, watch } from 'vue'

// The connection and sync state. The header icon shows only while `attention`
// is true, so a healthy app shows nothing there; the account popout always
// carries the full summary.
export const offlineStatus = reactive({
  online: typeof navigator === 'undefined' ? true : navigator.onLine,
  /** False after a request to the Tanaka server failed at the network level. */
  apiReachable: true,
  /** Signed in from the identity kept on this device, not from a live session. */
  sessionCached: false,
  /** Account writes saved here that have not reached the server yet. */
  pending: 0,
  /** Account writes the server refused. They stay listed until dismissed. */
  failed: [] as { id: number; label: string; reason: string }[],
  /** Synced board favorites waiting for the vault to unlock. */
  waitingUnlock: 0,
  syncing: false,
  lastSync: undefined as number | undefined,
  updateReady: false,
  media: {
    mode: 'off' as 'off' | 'recent' | 'favorites',
    budget: undefined as number | undefined,
    used: 0,
    entries: 0
  },
  prefetch: { active: false, done: 0, total: 0 }
})

/**
 * What needs attention, most important first. The header icon draws the first
 * one; the account popout lists them all. Empty while everything is in order.
 *
 *   offline      the browser has no network
 *   unreachable  the network is up, but the Tanaka server did not answer
 *   failed       the server refused a change; it stays listed until dismissed
 *   pending      changes saved here and not yet sent (syncing while they go)
 *   locked       synced board favorites wait for the board accounts to unlock
 *   connecting   signed in from this device; the session is not confirmed yet
 *   update       a new build is ready to load
 */
export type SyncIssue = 'offline' | 'unreachable' | 'failed' | 'pending' | 'locked' | 'connecting' | 'update'
export type SyncState = SyncIssue | 'ok'

/** Changes that can go as soon as the server answers; the locked ones wait for the vault. */
export const sendable = computed(() => Math.max(0, offlineStatus.pending - offlineStatus.waitingUnlock))

export const syncIssues = computed(() => {
  const s = offlineStatus
  const issues: SyncIssue[] = []
  if (!s.online) issues.push('offline')
  else if (!s.apiReachable) issues.push('unreachable')
  if (s.failed.length) issues.push('failed')
  if (sendable.value > 0) issues.push('pending')
  if (s.waitingUnlock > 0) issues.push('locked')
  if (s.sessionCached && s.online && s.apiReachable) issues.push('connecting')
  if (s.updateReady) issues.push('update')
  return issues
})

export const syncState = computed<SyncState>(() => syncIssues.value[0] ?? 'ok')

export const attention = computed(() => syncIssues.value.length > 0)

// Short-lived saves and session checks (pending, connecting) finish in ~100–250 ms
// online; delay surfacing them in ambient chrome by 600 ms so routine writes
// never flash or resize the account pill unless they actually stall.
const transientDelay = 600
const transientStates = new Set<SyncState>(['pending', 'connecting'])
export const visibleSyncState = ref<SyncState>(syncState.value)
let transientTimer: ReturnType<typeof setTimeout> | undefined

watch(syncState, (next) => {
  clearTimeout(transientTimer)
  transientTimer = undefined
  if (next === 'ok' || !transientStates.has(next) || visibleSyncState.value !== 'ok') {
    visibleSyncState.value = next
    return
  }
  transientTimer = setTimeout(() => {
    transientTimer = undefined
    if (syncState.value === next) visibleSyncState.value = next
  }, transientDelay)
})

export const visibleAttention = computed(() => visibleSyncState.value !== 'ok')

export function markApi(reachable: boolean) {
  offlineStatus.apiReachable = reachable
}
