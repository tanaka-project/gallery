import { nextTick, onBeforeUnmount, watch, type Ref } from 'vue'
import { useEventListener, useResizeObserver } from '@vueuse/core'

// Drive edge fades from scrollTop rather than CSS scroll-driven animations:
// iOS WebKit mis-evaluates scroll(self block) with length animation-range at
// scrollTop 0, leaving the top fade covering the first heading.
export function syncScrollFade(el: HTMLElement | undefined) {
  if (!el) return
  const rootSize = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
  const size = parseFloat(getComputedStyle(el).getPropertyValue('--fade-size')) * rootSize || 0
  const max = el.scrollHeight - el.clientHeight
  if (max <= 1 || size <= 0) {
    el.style.setProperty('--fade-start', '0px')
    el.style.setProperty('--fade-end', '0px')
    return
  }
  const top = Math.max(0, Math.min(max, el.scrollTop))
  const start = top <= 1 ? 0 : Math.min(size, top)
  const remaining = max - top
  const end = remaining <= 1 ? 0 : Math.min(size, remaining)
  el.style.setProperty('--fade-start', `${start}px`)
  el.style.setProperty('--fade-end', `${end}px`)
}

export function useScrollFade(target: Ref<HTMLElement | undefined>, content?: Ref<HTMLElement | undefined>) {
  let frame = 0
  const schedule = () => {
    if (frame) return
    frame = requestAnimationFrame(() => {
      frame = 0
      syncScrollFade(target.value)
    })
  }
  useEventListener(target, 'scroll', schedule, { passive: true })
  useResizeObserver(target, schedule)
  if (content) useResizeObserver(content, schedule)
  watch(target, () => void nextTick(() => syncScrollFade(target.value)), { immediate: true })
  onBeforeUnmount(() => { if (frame) cancelAnimationFrame(frame) })
}
