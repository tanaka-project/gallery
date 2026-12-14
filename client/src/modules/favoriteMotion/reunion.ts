// Device-local only. Remember a return across reloads until the first favorite.
const lastVisit = 'tanaka-last-visit'
const pending = 'tanaka-reunion'
const absence = 30 * 24 * 60 * 60 * 1000

export function trackVisits() {
  function record() {
    try {
      const now = Date.now()
      const previous = Number(localStorage.getItem(lastVisit))
      if (previous > 0 && now - previous >= absence) localStorage.setItem(pending, '1')
      localStorage.setItem(lastVisit, String(now))
    } catch { /* Optional effect when storage is available. */ }
  }
  if (!document.hidden) record()
  document.addEventListener('visibilitychange', record)
}

export function takeReunion() {
  try {
    if (localStorage.getItem(pending) !== '1') return false
    localStorage.removeItem(pending)
    return true
  } catch {
    return false
  }
}
