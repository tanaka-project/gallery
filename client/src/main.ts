import { bindBrowsingAccount } from '@/modules/browsing'
import { installVisitTracking } from '@/modules/activity'
import { trackVisits } from '@/modules/favoriteMotion/reunion'
import { applyInterfaceSettings } from '@/modules/interfaceSettings'
import { createApp } from 'vue'
import * as Sentry from '@sentry/vue'
import { createPinia } from 'pinia'
import { watchBoardProfile } from '@/modules/boards'
import { router } from '@/router'
import { installHistoryTransitions } from '@/modules/galleryNavigation'
import { installSpotlight } from '@/modules/spotlight'
import { installPointerAway } from '@/modules/pointerAway'
import { installGlassLight } from '@/modules/glassLight'
import { installNoPageZoom } from '@/modules/pageZoom'
import { installSelectTouch } from '@/modules/selectTouch'
import { installDevMode } from '@/modules/devMode'
import { vThumb } from '@/directives/thumb'
import { vGlideSize } from '@/directives/glideSize'
import { startOutboxSync } from '@/modules/outbox'
import { startMediaCache } from '@/modules/mediaCache'
import { startTagIndex } from '@/modules/favoriteSearch'
import { connectServiceWorker } from '@/modules/updates'
import { currentVersion } from 'virtual:changelog'

import App from './App.vue'

import '@/styles/main.css'

applyInterfaceSettings()
trackVisits()
const app = createApp(App)
const sentryDsn = import.meta.env.VITE_SENTRY_DSN
if (sentryDsn) {
  Sentry.init({
    app,
    dsn: sentryDsn,
    release: `tanaka@${currentVersion}`,
    environment: import.meta.env.MODE,
    tracesSampleRate: 0,
  })
}
const pinia = createPinia()

app.use(pinia)
bindBrowsingAccount()
watchBoardProfile()
installHistoryTransitions(router)
installVisitTracking(router)
app.use(router)
app.directive('thumb', vThumb)
app.directive('glide-size', vGlideSize)
app.mount('#app')
installPointerAway()
installSpotlight()
installGlassLight()
installNoPageZoom()
installSelectTouch()
installDevMode()

startOutboxSync()
startTagIndex()
void startMediaCache()
if (import.meta.env.PROD) connectServiceWorker()
