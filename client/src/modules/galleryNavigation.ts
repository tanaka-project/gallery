import { nextTick, shallowRef } from 'vue'
import type { RouteLocationRaw, Router } from 'vue-router'
import type { Post } from '@/modules/safebooru'

export const galleryHandoff = shallowRef<{
  post: Post; board: unknown; tileKey: string; returnTo: string; fromKeyboard: boolean; scrollTop: number
}>()
export const activePostTransition = shallowRef<number>()
let transitionNumber = 0

export function plainClick(event: MouseEvent) {
  return event.button === 0 && !event.defaultPrevented && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey
}

export async function transitionPost(update: () => void | Promise<unknown>) {
  const ticket = ++transitionNumber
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
    if (ticket === transitionNumber) activePostTransition.value = undefined
  }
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
