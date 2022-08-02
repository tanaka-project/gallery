import { createApp } from 'vue'
import { createHead } from '@vueuse/head'
import { createRouter, createWebHistory } from 'vue-router'
import PrimeVue from 'primevue/config'

import App from './App.vue'
import routes from '~pages'

import 'normalize.css'
import 'primevue/resources/themes/lara-dark-purple/theme.css'
import 'primevue/resources/primevue.min.css'
import 'primeicons/primeicons.css'
import 'virtual:svg-icons-register'

const app = createApp(App)
const head = createHead()
const router = createRouter({
  history: createWebHistory(),
  routes
})

app.use(head)
app.use(router)
app.use(PrimeVue, { inputStyle: 'filled' })
app.mount('#app')
