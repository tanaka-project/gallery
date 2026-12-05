import { createApp } from 'vue'
import { createHead } from '@vueuse/head'
import { createPinia } from 'pinia'
import { watchBoardProfile } from '@/modules/boards'
import { router } from '@/router'

import App from './App.vue'

import useFramework from '@/modules/framework'

import 'normalize.css'
import '@/styles/main.css'
import 'virtual:svg-icons-register'

const app = createApp(App)
const pinia = createPinia()
const head = createHead()

useFramework(app)
app.use(head)
app.use(pinia)
watchBoardProfile()
app.use(router)
app.mount('#app')

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.register('/service-worker.js').catch(() => {
    // The gallery remains available online when offline support is unavailable.
  })
}
