import { reduceMotion } from '@/modules/interfaceSettings'
import { nextTick, ref, toValue, type Ref } from 'vue'
import { useResizeObserver } from '@vueuse/core'

// A text that shows its first few lines and opens to the rest, as the artist's
// commentary and the comments do. The clamp itself is the caller's class
// (max-height in lines); this keeps track of whether the text is longer than
// that and glides the height open and closed on the facts card's timing
// (--dur-glide, --ease-out-soft), holding max-height and overflow by hand while
// it runs. Reduced motion skips the glide. A text that is only one line
// longer than the clamp shows whole: opening it would reveal a single line,
// which is not worth a tap. The caller applies its clamp class only while
// `overflows` is true and the text is not expanded.
//
// The measurement reads scrollHeight, which is the whole text whether the
// clamp is on or not, so turning the clamp off cannot change the answer. Any
// spacing that differs between the open and closed text (paragraph gaps)
// must follow `expanded`, not the clamp class, for the same reason.

const glide = { duration: 280, easing: 'cubic-bezier(0.2, 0.75, 0.22, 1)' }

export function useClamp(body: Ref<HTMLElement | undefined>, lines: number | (() => number), lineHeight: number) {
  const expanded = ref(false)
  const overflows = ref(false)
  let motion: Animation | undefined
  // Set by reset(true): the first measurement of the new text opens it if it overflows.
  let openWhenMeasured = false

  // An open box keeps the last answer, so "Show less" stays available.
  function measure() {
    const element = body.value
    if (!element || expanded.value || motion) return
    const line = lineHeight * parseFloat(getComputedStyle(element).fontSize)
    overflows.value = element.scrollHeight > (toValue(lines) + 1) * line + 1
    if (openWhenMeasured) {
      openWhenMeasured = false
      if (overflows.value) expanded.value = true
    }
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
    if (reduceMotion()) return
    element.style.maxHeight = 'none'
    element.style.overflow = 'hidden'
    const to = open
      ? element.getBoundingClientRect().height
      : toValue(lines) * lineHeight * parseFloat(getComputedStyle(element).fontSize)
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

  /**
   * Closes at once, for a new text in the same box. With `open` a text that
   * overflows is opened at once, with no glide, as soon as it has been
   * measured (it is measured closed first, since an open box keeps its last
   * answer; that may be after the box is drawn).
   */
  function reset(open = false) {
    motion?.cancel()
    expanded.value = false
    openWhenMeasured = open
    nextTick(measure)
  }

  return { expanded, overflows, setOpen, reset }
}
