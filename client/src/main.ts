import { createApp } from 'vue'
import { createHead } from '@vueuse/head'
import { createPinia } from 'pinia'
import { createRouter, createWebHistory } from 'vue-router'

import App from './App.vue'
import routes from '~pages'
import useFramework from '@/modules/framework'

import 'normalize.css'
import '@/styles/main.css'
import 'virtual:svg-icons-register'

const app = createApp(App)
const pinia = createPinia()
const head = createHead()
export const router = createRouter({
  history: createWebHistory(),
  routes
})

useFramework(app)
app.use(head)
app.use(pinia)
app.use(router)
app.mount('#app')
