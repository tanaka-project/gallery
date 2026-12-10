import { computed, reactive } from 'vue'

// What the header icon reports. The icon shows only while `attention` is true,
// so a healthy app shows nothing.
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

export const attention = computed(() => {
  const s = offlineStatus
  return !s.online || !s.apiReachable || s.sessionCached || s.pending > 0 || s.failed.length > 0 ||
    s.waitingUnlock > 0 || s.updateReady
})

export function markApi(reachable: boolean) {
  offlineStatus.apiReachable = reachable
}
