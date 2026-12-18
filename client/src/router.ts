import { loadBoardProfile } from '@/modules/boards'
import { useAuthStore } from '@/stores/auth'
import { openSignIn, signInRedirect } from '@/modules/signInPrompt'
import { createRouter, createWebHistory, type RouteLocation, type RouteRecordRaw } from 'vue-router'
import { routes } from 'vue-router/auto-routes'
import { boardSearch, hasLegacyFilters } from '@/modules/searchQuery'
import { devMode, isDevPath } from '@/modules/devMode'
import { watch } from 'vue'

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

const allRoutes: RouteRecordRaw[] = [
  ...routes,
  { path: '/posts/:id(\\d+)', redirect: legacyPost },
  // Relations of a post at a desktop's width and at a phone's.
  ...(import.meta.env.DEV
    ? [
      { path: '/dev/relations', component: () => import('@/devtools/RelationsMatrix.vue'), meta: { title: 'Relations', requiresAuth: false } }
    ]
    : []),
]
// The developer pages join the router only in dev mode, so without it their
// paths fall through to Page not found.
const devRoutes = allRoutes.filter((route) => isDevPath(route.path))

export const router = createRouter({
  history: createWebHistory(),
  routes: allRoutes.filter((route) => !devRoutes.includes(route)),
  scrollBehavior(to, from, savedPosition) {
    if (to.name === 'posts' && from.name === 'posts' &&
        ['board', 'tags', 'rating'].every((key) => to.query[key] === from.query[key])) {
      return savedPosition ?? false
    }
    if (to.name === 'post' || to.name === 'posts' || to.name === 'pools' || to.name === 'pool') {
      return savedPosition ?? { top: 0 }
    }
  }
})

router.afterEach((to) => {
  const routeTitle = to.meta.title
  const appName = import.meta.env.VITE_APP_NAME
  document.title = routeTitle ? `${routeTitle} – ${appName}` : appName
})

// Gallery links used to name sort, width and height apart; they are metatags
// in the tags now, so the grid, its saved position and pins see one shape.
router.beforeEach((to) => {
  if (to.name !== 'posts' || !hasLegacyFilters(to.query)) return
  const { sort: _sort, width: _width, height: _height, ...query } = to.query
  const tags = boardSearch(to.query).terms.join(' ')
  return { path: to.path, hash: to.hash, query: { ...query, tags: tags || undefined }, replace: true }
})

let removeDevRoutes: (() => void)[] = []
function syncDevRoutes(on: boolean) {
  removeDevRoutes.forEach((remove) => remove())
  removeDevRoutes = on ? devRoutes.map((route) => router.addRoute(route)) : []
}
syncDevRoutes(devMode.value)
// Turning dev mode on opens the developer page in view; turning it off
// leaves for the gallery.
watch(devMode, (on) => {
  syncDevRoutes(on)
  const current = router.currentRoute.value
  if (!isDevPath(current.path)) return
  void router.replace(on ? { path: current.path, query: current.query, hash: current.hash, force: true } : { name: 'posts' })
})

router.beforeEach(async (to, from) => {
  const authStore = useAuthStore()
  // From an open page, sign-in opens over it instead of replacing it.
  const overPage = from.matched.length > 0 && from.name !== 'signin' && from.name !== 'signup'
  if (to.name === 'signin' && overPage) {
    await authStore.ensureSession()
    if (authStore.isLoggedIn) return false
    openSignIn(signInRedirect(to.query.redirect))
    return false
  }
  if (!to.matched.some((record) => record.meta.requiresAuth)) {
    void authStore.ensureSession()
    return
  }
  await authStore.ensureSession()
  if (!authStore.isLoggedIn) {
    if (!overPage) return { name: 'signin', query: { redirect: to.fullPath } }
    openSignIn(to.fullPath)
    return false
  }
  await loadBoardProfile()
})
