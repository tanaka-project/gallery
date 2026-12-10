import { offlineStatus, sendable, type SyncState } from '@/modules/offlineStatus'

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** A short name for a state: the indicator's label and the summary's headings. */
export function syncHeadline(state: SyncState) {
  const s = offlineStatus
  switch (state) {
    case 'offline': return 'Offline'
    case 'unreachable': return 'Cannot reach Tanaka'
    case 'failed': return `${count(s.failed.length, 'change', 'changes')} not saved`
    case 'pending': return s.syncing
      ? `Sending ${count(sendable.value, 'change', 'changes')}…`
      : `${count(sendable.value, 'change', 'changes')} waiting`
    case 'locked': return `${count(s.waitingUnlock, 'favorite', 'favorites')} for your boards`
    case 'connecting': return 'Confirming your account'
    case 'update': return 'Update ready'
    case 'ok': return 'Synced'
  }
}

export function formatTime(time: number) {
  return new Date(time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}
