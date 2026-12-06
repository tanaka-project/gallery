import { nextTick, shallowRef } from 'vue'
import type { RouteLocationRaw, Router } from 'vue-router'
import type { Post } from '@/modules/safebooru'

export const galleryHandoff = shallowRef<{
  post: Post; board: string; tileKey: string; returnTo: string; fromKeyboard: boolean; scrollTop: number
}>()
export const activePostTransition = shallowRef<number>()
let transitionNumber = 0
let transitionRunning = 0

export function plainClick(event: MouseEvent) {
  return event.button === 0 && !event.defaultPrevented && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey
}

export async function transitionPost(update: () => void | Promise<unknown>) {
  const ticket = ++transitionNumber
  transitionRunning++
  try {
    if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) {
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

function reducedMotion() {
  return matchMedia('(prefers-reduced-motion: reduce)').matches
}

/**
 * The browser's back and forward buttons morph between a gallery tile and its
 * post like Tanaka's own back button does. It applies when the post is the
 * one last opened from the gallery, so the tile it morphs to is known.
 */
export function installHistoryTransitions(router: Router) {
  let fromHistory = false
  window.addEventListener('popstate', () => { fromHistory = true })
  router.beforeResolve(async (to, from) => {
    const popped = fromHistory
    fromHistory = false
    const toPost = to.name === 'post' && from.name === 'posts'
    const toGallery = to.name === 'posts' && from.name === 'post'
    if (!popped || transitionRunning || (!toPost && !toGallery) || !document.startViewTransition || reducedMotion()) return
    const target = toPost ? to : from
    const handoff = galleryHandoff.value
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
