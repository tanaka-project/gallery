import { shallowRef, type Directive } from 'vue'
import { ensureBoard } from '@/modules/boards'
import { controls, holdDelay } from '@/modules/controls'
import type { usePostPeek } from '@/modules/postPeek'
import type { Post } from '@/modules/safebooru'

// The post details card for post links outside the grids: "post #123" in
// wiki pages, the artist's commentary and comments, example pictures, the
// related posts diagram and pins. One card serves them all
// (components/loosePostPeek.vue in the app); `v-post-peek` on a link reports
// where the pointer, focus and a long press are, with the grid's timing.
// A link that knows only the number reads the post first, once per session.

export const loosePeek = shallowRef<ReturnType<typeof usePostPeek>>()

const posts = new Map<string, Promise<Post | undefined>>()
const postLimit = 200

function loadPost(board: string, id: number) {
  const key = `${board}/${id}`
  let request = posts.get(key)
  if (!request) {
    request = ensureBoard(board)
      .then((found) => found && !found.aggregate ? found.post(id) : undefined)
      .catch(() => {
        posts.delete(key)
        return undefined
      })
    posts.set(key, request)
    if (posts.size > postLimit) posts.delete(posts.keys().next().value!)
  }
  return request
}

export interface PostPeekLink {
  board: string
  id: number
  /** The post when the link already has it; otherwise it is read. */
  post?: Post
  /** Name the board on the card, where links from several boards sit together. */
  labelBoard?: boolean
}

// The same hold slop as a grid tile: 10 px of finger movement cancels the hold.
const holdSlop = 10
const swallowFor = 600

interface LinkState {
  value: PostPeekLink
  hold: number
  holding: boolean
  heldMode?: 'preview' | 'context menu'
  start?: { x: number; y: number }
  swallowUntil: number
  off: () => void
}

const states = new WeakMap<HTMLElement, LinkState>()

function request(element: HTMLElement, state: LinkState, source: 'pointer' | 'focus' | 'touch') {
  const { board, id, post, labelBoard } = state.value
  return { key: `${board}/${id}`, post, boardKey: board, board: labelBoard ? board : undefined, element, source, load: () => loadPost(board, id) }
}

export const vPostPeek: Directive<HTMLElement, PostPeekLink> = {
  mounted(element, binding) {
    const state: LinkState = { value: binding.value, hold: 0, holding: false, swallowUntil: 0, off: () => {} }
    states.set(element, state)
    const key = () => `${state.value.board}/${state.value.id}`
    const endHold = () => {
      clearTimeout(state.hold)
      state.start = undefined
      if (!state.holding) return
      const mode = state.heldMode
      state.holding = false
      state.heldMode = undefined
      state.swallowUntil = performance.now() + swallowFor
      if (mode !== 'context menu') loosePeek.value?.dismiss()
    }
    const listeners: [string, EventListener, AddEventListenerOptions?][] = [
      ['pointerenter', ((event: PointerEvent) => {
        if (event.pointerType !== 'touch') loosePeek.value?.want(request(element, state, 'pointer'))
      }) as EventListener],
      ['pointerleave', ((event: PointerEvent) => {
        if (event.pointerType !== 'touch') loosePeek.value?.release(key(), 'pointer')
      }) as EventListener],
      ['focusin', (event) => {
        // Only keyboard focus: a click focuses the link too, and opens it.
        if ((event.target as HTMLElement).matches(':focus-visible')) loosePeek.value?.want(request(element, state, 'focus'))
      }],
      ['focusout', () => loosePeek.value?.release(key(), 'focus')],
      ['pointerdown', ((event: PointerEvent) => {
        if (event.pointerType !== 'touch' || !event.isPrimary) return
        const mode = controls.value.hold
        if (mode !== 'preview' && mode !== 'context menu') return
        state.start = { x: event.clientX, y: event.clientY }
        clearTimeout(state.hold)
        state.hold = window.setTimeout(() => {
          state.holding = true
          state.heldMode = mode
          navigator.vibrate?.(8)
          if (mode === 'context menu') {
            loosePeek.value?.openMenu(request(element, state, 'touch'), { x: state.start?.x ?? event.clientX, y: state.start?.y ?? event.clientY, touch: true })
          } else {
            loosePeek.value?.show(request(element, state, 'touch'))
          }
        }, holdDelay.value)
      }) as EventListener, { passive: true }],
      ['pointermove', ((event: PointerEvent) => {
        if (!state.start || state.holding) return
        if (Math.hypot(event.clientX - state.start.x, event.clientY - state.start.y) > holdSlop) endHold()
      }) as EventListener, { passive: true }],
      ['pointerup', endHold],
      ['pointercancel', endHold],
      ['contextmenu', ((event: MouseEvent) => {
        if (state.start || state.holding) {
          event.preventDefault()
          return
        }
        if (event.shiftKey) return
        event.preventDefault()
        loosePeek.value?.openMenu(request(element, state, 'pointer'), { x: event.clientX, y: event.clientY })
      }) as EventListener],
      // Lifting the finger after a hold does not open the post.
      ['click', (event) => {
        if (performance.now() >= state.swallowUntil) return
        event.preventDefault()
        event.stopImmediatePropagation()
      }, { capture: true }]
    ]
    for (const [name, listener, options] of listeners) element.addEventListener(name, listener, options)
    state.off = () => {
      clearTimeout(state.hold)
      for (const [name, listener, options] of listeners) element.removeEventListener(name, listener, options)
    }
    element.style.setProperty('-webkit-touch-callout', 'none')
  },
  updated(element, binding) {
    const state = states.get(element)
    if (state) state.value = binding.value
  },
  beforeUnmount(element) {
    const state = states.get(element)
    if (!state) return
    state.off()
    // The card goes with its link, as when the page changes under it.
    if (loosePeek.value?.target.value?.element === element) loosePeek.value.dismiss()
    states.delete(element)
  }
}
