import { shallowRef, type ShallowRef } from 'vue'
import { tanakaRequest } from '@/modules/tanakaApi'
import type { Preview } from '@/modules/nakata'

// undefined waits for the fit, null selects the fixed mask. Share the decision
// across the chip, menu and mobile pill, including synchronous cache hits.
type Fit = ShallowRef<Preview | null | undefined>
let cached: { url: string; fit: Fit } | undefined

export function avatarFit(url: string, csrf: string): Fit {
  if (cached?.url === url) return cached.fit
  const fit = shallowRef<Preview | null>()
  cached = { url, fit }

  function settle(result: Preview | null) {
    if (fit.value !== undefined) return
    clearTimeout(timeout)
    fit.value = result
    if (!result && cached?.fit === fit) cached = undefined
  }

  // Allow for the server's 3s inference deadline plus transport. A late
  // response must never replace a mask that has already animated in.
  const timeout = setTimeout(() => settle(null), 4000)
  void tanakaRequest<Preview>('/account/avatar/fit', 'POST', { url }, csrf)
    .then(result => settle(result.eyes && !result.reason ? result : null))
    .catch(() => settle(null))
  return fit
}
