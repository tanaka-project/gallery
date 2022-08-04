import { useAuthStore } from '@/stores/auth'
import { createRouter, createWebHistory } from 'vue-router'
import routes from '~pages'

export const router = createRouter({
  history: createWebHistory(),
  routes
})

router.afterEach((to) => {
  document.title = to.meta.title as string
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
