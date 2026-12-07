import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { watchBoardProfile } from '@/modules/boards'
import { router } from '@/router'
import { installHistoryTransitions } from '@/modules/galleryNavigation'
import { installSpotlight } from '@/modules/spotlight'
import { installGlassLight } from '@/modules/glassLight'
import { installNoPageZoom } from '@/modules/pageZoom'
import { vThumb } from '@/directives/thumb'

import App from './App.vue'

import '@/styles/main.css'

const app = createApp(App)
const pinia = createPinia()

app.use(pinia)
watchBoardProfile()
installHistoryTransitions(router)
app.use(router)
app.directive('thumb', vThumb)
app.mount('#app')
installSpotlight()
installGlassLight()
installNoPageZoom()

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.register('/service-worker.js').catch(() => {
    // The gallery remains available online when offline support is unavailable.
  })
}
