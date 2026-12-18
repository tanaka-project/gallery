import { hoverDelay } from '@/modules/controls'
import { pointerAway } from '@/modules/pointerAway'
import { onUnmounted, shallowRef, watch } from 'vue'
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

/** A card to open, perhaps for a post known only by its number: a link in
 *  text. `load` reads it, and the card opens once it is here. */
export type PeekRequest = Omit<PeekTarget, 'post'> & { post?: Post; load?: () => Promise<Post | undefined> }

// A link's post is read a moment after the pointer arrives, not at once, so
// moving across a page of links does not read every post on the way.
const loadDelay = 150

// The card waits for the pointer to rest, so sweeping across the grid shows
// nothing. Once one is open, the next tile's card follows quickly, and for a
// moment after it closes, so reading along a row does not wait every time.
// Everything the card shows is already in the grid's post data: it makes no
// request, so the wait is about calm, not about traffic.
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
  let hovered: PeekRequest | undefined
  let quiet = false
  let pending: PeekRequest | undefined
  let loadTimer = 0

  /** Opens the card once its post is here, unless something else was wanted meanwhile. */
  function open(next: PeekRequest) {
    const settle = (post: Post | undefined) => {
      if (pending !== next) return
      pending = undefined
      // The page can replace the link or tile under a still pointer (a new
      // post, the grid drawn again); a card for it would have nothing to sit by.
      if (post && next.element.isConnected) target.value = { ...next, post }
    }
    // A grid tile has its post, and its card opens in the same step.
    if (next.post) return settle(next.post)
    void (next.load?.() ?? Promise.resolve(undefined)).catch(() => undefined).then(settle)
  }

  function want(next: PeekRequest) {
    if (next.source === 'pointer') hovered = next
    if (!postPeekEnabled.value || (next.source === 'pointer' && quiet)) return
    clearTimeout(closeTimer)
    clearTimeout(openTimer)
    clearTimeout(loadTimer)
    const current = target.value
    if (current?.key === next.key) {
      if (current.element !== next.element || current.source !== next.source) target.value = { ...next, post: next.post ?? current.post }
      return
    }
    const delay = current || performance.now() < warmUntil ? switchDelay : hoverDelay.value
    pending = next
    if (!next.post && next.load) loadTimer = window.setTimeout(() => { if (pending === next) void next.load?.() }, Math.min(loadDelay, delay))
    openTimer = window.setTimeout(() => open(next), delay)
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
    clearTimeout(loadTimer)
    clearTimeout(openTimer)
    clearTimeout(closeTimer)
    if (target.value) warmUntil = performance.now() + warmFor
    target.value = undefined
  }

  /** Opens at once, for a long press: the hold was the wait. */
  function show(next: PeekRequest) {
    // Touch previews have their own switch, independent of Details on hover.
    if (!postPeekEnabled.value && next.source !== 'touch') return
    clearTimeout(openTimer)
    clearTimeout(closeTimer)
    pending = next
    open(next)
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
  // The pointer left the page or the window lost it: no tile is under it now.
  watch(pointerAway, (away) => {
    if (!away) return
    hovered = undefined
    dismiss()
  })

  // An element taken out of the page sends no pointerleave or blur, so an open
  // card checks each frame that its anchor is still there and goes with it.
  // Before, such a card was placed against an empty box and stayed in the
  // top left corner until the next press.
  let watching = 0
  watch(target, (open) => {
    cancelAnimationFrame(watching)
    watching = 0
    if (!open) return
    const check = () => {
      const current = target.value
      if (!current) return
      if (!current.element.isConnected) return dismiss()
      watching = requestAnimationFrame(check)
    }
    watching = requestAnimationFrame(check)
  })

  onUnmounted(() => {
    cancelAnimationFrame(watching)
    clearTimeout(loadTimer)
    clearTimeout(openTimer)
    clearTimeout(closeTimer)
  })

  return { target, want, show, release, dismiss }
}
