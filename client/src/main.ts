import { createApp } from 'vue'
import { createHead } from '@vueuse/head'
import { createRouter, createWebHistory } from 'vue-router'

import App from './App.vue'
import routes from '~pages'
import useFramework from '@/modules/framework'

import 'normalize.css'
import '@/styles/main.css'
import 'virtual:svg-icons-register'

const app = createApp(App)
const head = createHead()
const router = createRouter({
  history: createWebHistory(),
  routes
})

useFramework(app)
app.use(head)
app.use(router)
app.mount('#app')
