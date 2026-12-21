import { tanakaRequest } from '@/modules/tanakaApi'
import type { Preview } from '@/modules/nakata'

// Header, account menu and mobile pill share the same request. The avatar URL
// changes on every save. Keep one result in memory and retry transient failures.
let pending: { url: string; value: Promise<Preview | undefined> } | undefined

export function avatarFit(url: string, csrf: string) {
  if (pending?.url === url) return pending.value
  const value = tanakaRequest<Preview>('/account/avatar/fit', 'POST', { url }, csrf)
    .then(result => result.eyes ? result : undefined)
    .catch(() => undefined)
  pending = { url, value }
  void value.then(result => {
    if (!result && pending?.value === value) pending = undefined
  })
  return value
}
