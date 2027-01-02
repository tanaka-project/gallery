import { useAuthStore } from '@/stores/auth'
import { openSignIn, signInRedirect } from '@/modules/signInPrompt'
import { offlineStatus } from '@/modules/offlineStatus'
import { createRouter, createWebHistory, type RouteLocation } from 'vue-router'
import { routes } from 'vue-router/auto-routes'
import { boardSearch, hasLegacyFilters } from '@/modules/searchQuery'
import { resolveScrollPosition } from '@/modules/scrollBehavior'
import { devMode, isKitchenPath } from '@/modules/devMode'
import { lastGalleryMode } from '@/modules/galleryNavigation'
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

// The kitchen joins the router only in dev mode, so without it its paths
// fall through to Page not found.
const kitchen = routes.find((route) => route.path === '/kitchen')

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    ...routes.filter((route) => route !== kitchen),
    { path: '/posts/:id(\\d+)', redirect: legacyPost },
  ],
  scrollBehavior(to, from, savedPosition) {
    return resolveScrollPosition(to, from, savedPosition, {
      scrollY: window.scrollY,
      findAnchor: (id) => document.getElementById(id)
    })
  }
})

router.afterEach((to) => {
  const routeTitle = to.meta.title
  const appName = import.meta.env.DEV ? '[DEV] Tanaka' : 'Tanaka'
  document.title = routeTitle ? `${routeTitle} – ${appName}` : appName
  if (to.name === 'feed') lastGalleryMode.value = 'feed'
  else if (to.name === 'posts') lastGalleryMode.value = 'posts'
})

// Gallery links used to name sort, width and height apart; they are metatags
// in the tags now, so the grid, its saved position and pins see one shape.
router.beforeEach((to) => {
  if (to.name !== 'posts' || !hasLegacyFilters(to.query)) return
  const { sort: _sort, width: _width, height: _height, ...query } = to.query
  const tags = boardSearch(to.query).terms.join(' ')
  return { path: to.path, hash: to.hash, query: { ...query, tags: tags || undefined }, replace: true }
})

let removeKitchen: (() => void) | undefined
function syncKitchen(on: boolean) {
  removeKitchen?.()
  removeKitchen = on && kitchen ? router.addRoute(kitchen) : undefined
}
syncKitchen(devMode.value)
// Turning dev mode on opens the kitchen page in view; turning it off
// leaves for the gallery.
watch(devMode, (on) => {
  syncKitchen(on)
  const current = router.currentRoute.value
  if (!isKitchenPath(current.path)) return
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
  // On a fresh open of the bare root URL, return signed-in users to Feed when that was their last gallery mode.
  if (from.matched.length === 0 && to.path === '/' && !Object.keys(to.query).length && lastGalleryMode.value === 'feed') {
    await authStore.ensureSession()
    if (authStore.isLoggedIn) return { name: 'feed', replace: true }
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
})

// If a background session revalidation discovers the cached session expired
// while on an account-only page, prompt to sign in again.
let watchingExpired = false
router.afterEach(() => {
  if (watchingExpired) return
  watchingExpired = true
  const authStore = useAuthStore()
  watch(
    () => [authStore.isLoggedIn, offlineStatus.sessionCached] as const,
    ([loggedIn, cached], [wasLoggedIn, wasCached]) => {
      if (!wasLoggedIn || !wasCached || loggedIn || cached) return
      const current = router.currentRoute.value
      if (current.matched.some((record) => record.meta.requiresAuth)) {
        void router.replace({ name: 'signin', query: { redirect: current.fullPath } })
      }
    }
  )
})
