import { onUnmounted, shallowRef } from 'vue'
import { useEventListener, useLocalStorage } from '@vueuse/core'
import type { Post } from '@/modules/safebooru'

/** Whether resting on a grid post shows its details, like Danbooru's post tooltips. */
export const postPeekEnabled = useLocalStorage('tanaka-post-peek', true)

export interface PeekTarget {
  key: string
  post: Post
  /** The board named on the card, for grids that mix boards. */
  board?: string
  /** The tile's link; the card sits beside its picture. */
  element: HTMLElement
  /** What brought the card: the pointer resting on the tile, keyboard focus,
   *  or a long press on a touch screen. */
  source: 'pointer' | 'focus' | 'touch'
}

// The card waits for the pointer to rest, so sweeping across the grid shows
// nothing. Once one is open, the next tile's card follows quickly, and for a
// moment after it closes, so reading along a row does not wait every time.
// Everything the card shows is already in the grid's post data: it makes no
// request, so the wait is about calm, not about traffic.
const showDelay = 520
const switchDelay = 110
const hideDelay = 130
const warmFor = 450

/**
 * Hover and keyboard-focus timing for the post details card of one grid.
 * The grid reports where the pointer and focus are; `target` is the post
 * whose card is open.
 */
export function usePostPeek() {
  const target = shallowRef<PeekTarget>()
  let openTimer = 0
  let closeTimer = 0
  let warmUntil = 0
  // The tile under a resting pointer. After a scroll the pointer has not
  // moved, but the tiles under it have; the card waits for the pointer.
  let hovered: PeekTarget | undefined
  let quiet = false
  let pending: PeekTarget | undefined

  function want(next: PeekTarget) {
    if (next.source === 'pointer') hovered = next
    if (!postPeekEnabled.value || (next.source === 'pointer' && quiet)) return
    clearTimeout(closeTimer)
    clearTimeout(openTimer)
    if (target.value?.key === next.key) {
      if (target.value.element !== next.element || target.value.source !== next.source) target.value = next
      return
    }
    const delay = target.value || performance.now() < warmUntil ? switchDelay : showDelay
    pending = next
    openTimer = window.setTimeout(() => {
      pending = undefined
      target.value = next
    }, delay)
  }

  /** The pointer or focus left a tile. */
  function release(key: string, source: PeekTarget['source']) {
    if (source === 'pointer' && hovered?.key === key) hovered = undefined
    if (pending && (pending.key !== key || pending.source !== source)) return
    clearTimeout(openTimer)
    pending = undefined
    if (!target.value) return
    clearTimeout(closeTimer)
    closeTimer = window.setTimeout(close, hideDelay)
  }

  function close() {
    pending = undefined
    clearTimeout(openTimer)
    clearTimeout(closeTimer)
    if (target.value) warmUntil = performance.now() + warmFor
    target.value = undefined
  }

  /** Opens at once, for a long press: the hold was the wait. */
  function show(next: PeekTarget) {
    if (!postPeekEnabled.value) return
    clearTimeout(openTimer)
    clearTimeout(closeTimer)
    pending = undefined
    target.value = next
  }

  /** Closes at once and starts cold: after a click, Escape or a scroll. */
  function dismiss() {
    close()
    warmUntil = 0
  }

  // A pointer press opens the post or starts a gesture; either way the card
  // goes. A long press opens its card after the finger went down.
  useEventListener(window, 'pointerdown', dismiss, { passive: true, capture: true })
  useEventListener(window, 'keydown', (event: KeyboardEvent) => {
    if (target.value && (event.key === 'Escape' || event.key === 'Enter' || event.key === ' ')) dismiss()
  }, { capture: true })
  // A scroll moves the tiles under a still pointer: its card goes and the
  // next waits for the pointer to move. A focused tile's card stays and
  // follows the tile, since arrows scroll the grid to keep it in view.
  useEventListener(window, 'scroll', () => {
    quiet = true
    if ((pending ?? target.value)?.source !== 'focus') dismiss()
  }, { passive: true })
  useEventListener(window, 'pointermove', (event: PointerEvent) => {
    if (!quiet || event.pointerType === 'touch' || (!event.movementX && !event.movementY)) return
    quiet = false
    if (hovered) want(hovered)
  }, { passive: true })
  useEventListener(window, 'blur', dismiss)

  onUnmounted(() => {
    clearTimeout(openTimer)
    clearTimeout(closeTimer)
  })

  return { target, want, show, release, dismiss }
}
