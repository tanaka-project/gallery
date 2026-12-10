import { nextTick, ref, type Ref } from 'vue'
import { useResizeObserver } from '@vueuse/core'

// A text that shows its first few lines and opens to the rest, as the artist's
// commentary and the comments do. The clamp itself is the caller's class
// (max-height in lines); this keeps track of whether the text is longer than
// that and glides the height open and closed on the facts card's timing
// (--dur-glide, --ease-out-soft), holding max-height and overflow by hand while
// it runs. Reduced motion skips the glide.

const glide = { duration: 280, easing: 'cubic-bezier(0.2, 0.75, 0.22, 1)' }

export function useClamp(body: Ref<HTMLElement | undefined>, lines: number, lineHeight: number) {
  const expanded = ref(false)
  const overflows = ref(false)
  let motion: Animation | undefined

  // Only a collapsed box can tell whether the text is longer than it shows; an
  // open one keeps the last answer, so "Show less" stays available.
  function measure() {
    const element = body.value
    if (element && !expanded.value && !motion) overflows.value = element.scrollHeight - element.clientHeight > 1
  }
  useResizeObserver(body, measure)

  async function setOpen(open: boolean) {
    const element = body.value
    if (!element || expanded.value === open) return
    const from = element.getBoundingClientRect().height
    motion?.cancel()
    motion = undefined
    expanded.value = open
    await nextTick()
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    element.style.maxHeight = 'none'
    element.style.overflow = 'hidden'
    const to = open
      ? element.getBoundingClientRect().height
      : lines * lineHeight * parseFloat(getComputedStyle(element).fontSize)
    const own = element.animate({ height: [`${from}px`, `${to}px`] }, glide)
    motion = own
    const settle = () => {
      if (motion !== own) return
      motion = undefined
      element.style.maxHeight = ''
      element.style.overflow = ''
      measure()
    }
    own.finished.then(settle, settle)
  }

  /** Closes at once, for a new text in the same box. */
  function reset() {
    motion?.cancel()
    expanded.value = false
    nextTick(measure)
  }

  return { expanded, overflows, setOpen, reset }
}
