import { shallowRef } from 'vue'
import { currentVersion, type ChangelogRelease } from 'virtual:changelog'
import { offlineStatus } from '@/modules/offlineStatus'

// A new build waits until the user asks for it. Reloading under an open
// session would drop unsent text and the place in a gallery.

let registration: ServiceWorkerRegistration | undefined
let applying = false
export const updateReleases = shallowRef<readonly ChangelogRelease[]>([])

export function applyUpdate() {
  // Another tab may already have activated the update.
  if (!registration?.waiting) return window.location.reload()
  applying = true
  registration.waiting.postMessage('skip-waiting')
}

/** Registers the worker and reports when a new build is waiting. Production only. */
export function connectServiceWorker() {
  if (!('serviceWorker' in navigator)) return
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (applying) window.location.reload()
  })
  navigator.serviceWorker.register('/service-worker.js').then((reg) => {
    registration = reg
    // Network-first navigation can load the new app before its worker
    // activates. Let a matching worker take over naturally when tabs close.
    navigator.serviceWorker.addEventListener('message', ({ source, data }) => {
      if (source !== reg.waiting || data?.type !== 'worker-releases') return
      const releases: ChangelogRelease[] = data.releases
      if (!releases?.[0]?.version) return
      offlineStatus.updateReady = releases[0].version !== currentVersion
      updateReleases.value = offlineStatus.updateReady ? releases : []
    })
    const report = () => {
      if (reg.waiting && navigator.serviceWorker.controller) {
        reg.waiting.postMessage('get-releases')
      }
    }
    const watchInstall = () => {
      const worker = reg.installing
      worker?.addEventListener('statechange', () => {
        if (worker.state === 'installed') report()
      })
    }
    reg.addEventListener('updatefound', watchInstall)
    watchInstall()
    report()
    // An installed PWA is resumed from the background without navigating, and
    // the browser only checks for a new worker on navigation. Check on return
    // to the foreground, on reconnect and hourly while the app stays open.
    let lastCheck = Date.now()
    const check = () => {
      lastCheck = Date.now()
      void reg.update().catch(() => {})
    }
    window.addEventListener('online', check)
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && Date.now() - lastCheck > 60_000) check()
    })
    window.setInterval(() => {
      if (document.visibilityState === 'visible') check()
    }, 60 * 60_000)
  }).catch(() => {
    // Offline support is unavailable here; the gallery still works online.
  })
}

export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  const units = ['KB', 'MB', 'GB', 'TB']
  let value = bytes / 1024
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit++
  }
  return `${value >= 10 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`
}
