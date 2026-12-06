import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { watchBoardProfile } from '@/modules/boards'
import { router } from '@/router'
import { installHistoryTransitions } from '@/modules/galleryNavigation'

import App from './App.vue'

import '@/styles/main.css'

const app = createApp(App)
const pinia = createPinia()

app.use(pinia)
watchBoardProfile()
installHistoryTransitions(router)
app.use(router)
app.mount('#app')

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.register('/service-worker.js').catch(() => {
    // The gallery remains available online when offline support is unavailable.
  })
}
