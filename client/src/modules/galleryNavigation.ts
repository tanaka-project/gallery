import { reduceMotion } from '@/modules/interfaceSettings'
import { useLocalStorage } from '@vueuse/core'
import { nextTick, ref, shallowRef } from 'vue'
import type { RouteLocationNormalizedLoaded, RouteLocationRaw, Router } from 'vue-router'
import type { Post } from '@/modules/safebooru'

/** Last gallery view visited on this device: board search ('posts') or merged pins ('feed'). */
export const lastGalleryMode = useLocalStorage<'posts' | 'feed'>('tanaka-gallery-mode', 'posts')

export const galleryHandoff = shallowRef<{
  post: Post; board: string; tileKey: string; returnTo: string; fromKeyboard: boolean; scrollTop: number
}>()
export const activePostTransition = shallowRef<number>()

/** Set by a search sent with ctrl/⌘+Enter: the grid focuses its first post when it arrives. */
export const focusResults = ref(false)

/**
 * The posts of the grid a post was opened from, in reading order, so the
 * post view can step to its neighbours. The grid stays alive while the post
 * is open and keeps this current; `more` asks it to load the next page.
 */
export interface GallerySequence {
  /** Absolute position for display. Swipe indexes stay local to the loaded window. */
  position?: (board: string, id: number) => { number: number; count: number } | undefined
  pool?: { id: number; title: string }
  returnTo: string
  posts: () => { post: Post; board: string; key: string; location: RouteLocationRaw }[]
  more: () => boolean
  /** Whether the grid has a next page to load, without asking for it. */
  hasMore: () => boolean
  /** Where the grid should scroll to show a tile when the post view returns. */
  scrollTopFor: (key: string) => number | undefined
}
export const gallerySequence = shallowRef<GallerySequence>()
let transitionNumber = 0
let transitionRunning = 0

export function plainClick(event: MouseEvent) {
  return event.button === 0 && !event.defaultPrevented && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey
}

export async function transitionPost(update: () => void | Promise<unknown>) {
  const ticket = ++transitionNumber
  transitionRunning++
  try {
    if (!document.startViewTransition || reduceMotion()) {
      await update()
      return
    }
    const transition = document.startViewTransition(async () => {
      await update()
      await nextTick()
    })
    // Resizing or interrupting the transition still commits the route update.
    void transition.ready.catch(() => {})
    void transition.updateCallbackDone.catch(() => {})
    await transition.finished
  } finally {
    transitionRunning--
    if (ticket === transitionNumber) activePostTransition.value = undefined
  }
}

/**
 * The browser's back and forward buttons morph between a gallery tile and its
 * post like Tanaka's own back button does. It applies when the post is the
 * one last opened from a grid and the other page is that grid, so the tile it
 * morphs to is known.
 */
export function installHistoryTransitions(router: Router) {
  let fromHistory = false
  // The router's history reports each back or forward step synchronously,
  // before the navigation's guards run. A popstate listener of our own ran
  // after the router's and lost the race when its guards resolved first.
  router.options.history.listen(() => { fromHistory = true })
  router.beforeResolve(async (to, from) => {
    const popped = fromHistory
    fromHistory = false
    const handoff = galleryHandoff.value
    const toPost = to.name === 'post' && from.fullPath === handoff?.returnTo
    const toGallery = from.name === 'post' && to.fullPath === handoff?.returnTo
    if (!popped || transitionRunning || (!toPost && !toGallery) || !document.startViewTransition || reduceMotion()) return
    const target = toPost ? to : from
    const postId = Number(target.params.id)
    if (!handoff || handoff.post.id !== postId || handoff.board !== target.params.board) return

    const ticket = ++transitionNumber
    transitionRunning++
    activePostTransition.value = postId
    await nextTick()
    await new Promise<void>((proceed) => {
      const transition = document.startViewTransition(() => new Promise<void>((updated) => {
        const stop = router.afterEach(async () => {
          stop()
          await nextTick()
          if (toGallery) {
            window.scrollTo(0, handoff.scrollTop)
            window.dispatchEvent(new Event('tanaka-gallery-restored'))
          } else {
            window.scrollTo(0, 0)
          }
          updated()
        })
        proceed()
      }))
      void transition.ready.catch(() => {})
      void transition.updateCallbackDone.catch(() => {})
      void transition.finished.catch(() => {}).finally(() => {
        transitionRunning--
        if (ticket === transitionNumber) activePostTransition.value = undefined
      })
    })
  })
}

export async function galleryBack(router: Router, fallback: RouteLocationRaw) {
  const handoff = galleryHandoff.value
  if (handoff && window.history.state?.back === handoff.returnTo) {
    await new Promise<void>((resolve) => {
      const stop = router.afterEach(() => {
        stop()
        resolve()
      })
      router.back()
    })
    await nextTick()
    window.scrollTo(0, handoff.scrollTop)
    window.dispatchEvent(new Event('tanaka-gallery-restored'))
    return
  }
  return router.push(fallback)
}

/** Leaves a post for its gallery, morphing back into the tile it opened from. */
export async function returnToGallery(router: Router, route: RouteLocationNormalizedLoaded) {
  const handoff = galleryHandoff.value
  const fallback = { name: 'posts', query: route.query }
  activePostTransition.value = handoff?.post.id === Number(route.params.id) && handoff?.board === route.params.board
    ? handoff.post.id : undefined
  await nextTick()
  void transitionPost(() => galleryBack(router, fallback)).catch(() => {})
}
