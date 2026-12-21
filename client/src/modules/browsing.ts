import { useLocalStorage, useSessionStorage } from '@vueuse/core'
import { computed } from 'vue'

export const dataSaver = useLocalStorage('tanaka-data-saver', false)
export const nearby = useLocalStorage('tanaka-nearby', '2')
export const privateSession = useSessionStorage('tanaka-private-session', false)
export const copiesPaused = computed(() => dataSaver.value || privateSession.value)

// The worker serves multiple tabs and may restart between requests.
navigator.serviceWorker?.addEventListener('message', (event) => {
  if (event.data === 'tanaka-can-store') event.ports[0]?.postMessage(!privateSession.value)
})
