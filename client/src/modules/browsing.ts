import { useLocalStorage, useSessionStorage } from '@vueuse/core'
import { computed, ref, watch } from 'vue'
import { useAuthStore } from '@/stores/auth'

export const dataSaver = useLocalStorage('tanaka-data-saver', false)
export const nearby = useLocalStorage('tanaka-nearby', '2')

// Keep a restored tab private until its cached or server identity is known.
// A guest or a different account must never inherit the previous user's mode.
const privateOwner = useSessionStorage('tanaka-private-session', '', { flush: 'sync' })
const account = ref<string>()
export function bindBrowsingAccount() {
  const auth = useAuthStore()
  watch(() => auth.loaded ? String(auth.user?.id ?? '') : undefined, id => {
    if (id === undefined) return
    // Upgrade the original per-tab boolean on first identity resolution.
    if (privateOwner.value === 'true') privateOwner.value = id
    if (privateOwner.value !== id) privateOwner.value = ''
    account.value = id
  }, { immediate: true, flush: 'sync' })
}

export const privateSession = computed({
  get: () => Boolean(privateOwner.value && privateOwner.value !== 'false' &&
    (account.value === undefined || privateOwner.value === account.value)),
  set: (enabled: boolean) => { privateOwner.value = enabled && account.value ? account.value : '' }
})
export const copiesPaused = computed(() => dataSaver.value || privateSession.value)

// The worker serves multiple tabs and may restart between requests.
navigator.serviceWorker?.addEventListener('message', (event) => {
  if (event.data === 'tanaka-can-store') event.ports[0]?.postMessage(!privateSession.value)
})
