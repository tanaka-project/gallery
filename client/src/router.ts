import { loadBoardProfile } from '@/modules/boards'
import { useAuthStore } from '@/stores/auth'
import { createRouter, createWebHistory } from 'vue-router'
import routes from '~pages'

export const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior(to, from, savedPosition) {
    if (to.name === 'posts' && from.name === 'posts' &&
        ['board', 'tags', 'sort', 'width', 'height'].every((key) => to.query[key] === from.query[key])) {
      return savedPosition ?? false
    }
    if (to.name === 'post' || to.name === 'posts') {
      return savedPosition ?? { top: 0 }
    }
  }
})

router.afterEach((to) => {
  const routeTitle = to.meta.title
  const appName = import.meta.env.VITE_APP_NAME
  document.title = routeTitle ? `${routeTitle} – ${appName}` : appName
})

router.beforeEach(async (to) => {
  const authStore = useAuthStore()
  const profileBoard = typeof to.query.board === 'string' && to.query.board.startsWith('profile-')
  if (!profileBoard && !to.matched.some((record) => record.meta.requiresAuth)) {
    void authStore.ensureSession()
    return
  }
  await authStore.ensureSession()
  if (!authStore.isLoggedIn) return { name: 'signin', query: { redirect: to.fullPath } }
  await loadBoardProfile()
})
