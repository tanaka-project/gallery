import { useAuthStore } from '@/stores/auth'
import { createRouter, createWebHistory } from 'vue-router'
import routes from '~pages'

export const router = createRouter({
  history: createWebHistory(),
  routes
})

router.afterEach((to) => {
  const routeTitle = to.meta.title
  const appName = import.meta.env.VITE_APP_NAME
  document.title = routeTitle ? `${routeTitle} – ${appName}` : appName
})

router.beforeEach((to, _, next) => {
  const authStore = useAuthStore()
  if (to.matched.some((record) => record.meta.requiresAuth)) {
    if (authStore.isLoggedIn) {
      if (authStore.validateToken()) {
        next()
      } else {
        authStore.refreshTokens()
      }
    } else {
      next({
        path: '/signin'
        // query: { redirect: to.fullPath } TODO LOL
      })
    }
  } else {
    next()
  }
})
