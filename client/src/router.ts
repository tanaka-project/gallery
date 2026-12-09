import { loadBoardProfile } from '@/modules/boards'
import { useAuthStore } from '@/stores/auth'
import { createRouter, createWebHistory, type RouteLocation } from 'vue-router'
import { routes } from 'vue-router/auto-routes'

// Post links used to be /posts/123?board=danbooru, with Safebooru as default.
const legacyBoards: Record<string, string> = {
  safebooru: 'safebooru.donmai.us',
  danbooru: 'danbooru.donmai.us',
  testbooru: 'testbooru.donmai.us'
}
function legacyPost(to: RouteLocation) {
  const { board, ...query } = to.query
  const key = legacyBoards[typeof board === 'string' ? board : 'safebooru'] ?? 'safebooru.donmai.us'
  return { name: 'post', params: { board: key, id: to.params.id }, query }
}

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    ...routes,
    { path: '/posts/:id(\\d+)', redirect: legacyPost },
    // Every control in every state, for checking the design system while developing.
    ...(import.meta.env.DEV
      ? [
        { path: '/dev/controls', component: () => import('@/devtools/ControlMatrix.vue'), meta: { title: 'Controls', requiresAuth: false } },
        { path: '/dev/relations', component: () => import('@/devtools/RelationsMatrix.vue'), meta: { title: 'Relations', requiresAuth: false } }
      ]
      : []),
  ],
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
  if (!to.matched.some((record) => record.meta.requiresAuth)) {
    void authStore.ensureSession()
    return
  }
  await authStore.ensureSession()
  if (!authStore.isLoggedIn) return { name: 'signin', query: { redirect: to.fullPath } }
  await loadBoardProfile()
})
