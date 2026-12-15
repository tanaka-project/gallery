import { offlineStatus } from '@/modules/offlineStatus'

// A new build waits until the user asks for it. Reloading under an open
// session would drop unsent text and the place in a gallery.

let registration: ServiceWorkerRegistration | undefined
let applying = false

export function applyUpdate() {
  if (!registration?.waiting) return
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
    const report = () => {
      if (reg.waiting && navigator.serviceWorker.controller) offlineStatus.updateReady = true
    }
    report()
    reg.addEventListener('updatefound', () => {
      const worker = reg.installing
      worker?.addEventListener('statechange', () => {
        if (worker.state === 'installed') report()
      })
    })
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
