import type { Directive } from 'vue'
import { cssDuration, cssEase } from '@/modules/motion'
import { noMotion, reduceMotion } from '@/modules/interfaceSettings'

interface GlideState {
  animation?: Animation
  lastHeight: number
  closing?: boolean
  observer?: MutationObserver
  resize?: ResizeObserver
  onSummaryClick?: (event: MouseEvent) => void
  summary?: HTMLElement | null
}

const states = new WeakMap<HTMLElement, GlideState>()

function glideTiming(): KeyframeAnimationOptions {
  return {
    duration: cssDuration('--dur-glide') || 280,
    easing: cssEase('--ease-out-soft')
  }
}

function setupDetails(el: HTMLDetailsElement, state: GlideState) {
  const summary = el.querySelector<HTMLElement>(':scope > summary')
  if (!summary) return
  state.summary = summary

  const onSummaryClick = (event: MouseEvent) => {
    if (reduceMotion() || noMotion()) return
    event.preventDefault()

    const cs = getComputedStyle(el)
    const verticalChrome =
      parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom) +
      parseFloat(cs.borderTopWidth) + parseFloat(cs.borderBottomWidth)
    const closedHeight = Math.ceil(summary.offsetHeight + verticalChrome)

    // Opening (or reversing a close in progress)
    if (!el.open || state.closing) {
      const from = state.animation ? el.offsetHeight : closedHeight
      state.animation?.cancel()
      state.closing = false
      el.removeAttribute('data-closing')
      el.open = true
      const to = el.offsetHeight
      if (Math.abs(to - from) <= 1) return

      el.style.overflow = 'hidden'
      const anim = el.animate({ height: [`${from}px`, `${to}px`] }, glideTiming())
      state.animation = anim
      void anim.finished.then(() => {
        if (state.animation === anim) {
          state.animation = undefined
          el.style.overflow = ''
        }
      }, () => {})
      return
    }

    // Closing
    const from = el.offsetHeight
    state.animation?.cancel()
    if (Math.abs(from - closedHeight) <= 1) {
      el.open = false
      return
    }
    state.closing = true
    el.setAttribute('data-closing', '')
    el.style.overflow = 'hidden'
    const anim = el.animate({ height: [`${from}px`, `${closedHeight}px`] }, glideTiming())
    state.animation = anim
    void anim.finished.then(() => {
      if (state.animation === anim) {
        state.animation = undefined
        state.closing = false
        el.removeAttribute('data-closing')
        el.open = false
        el.style.overflow = ''
      }
    }, () => {})
  }

  state.onSummaryClick = onSummaryClick
  summary.addEventListener('click', onSummaryClick)
}

function setupContainer(el: HTMLElement, state: GlideState) {
  const isVisible = () => {
    if (el instanceof HTMLDialogElement && !el.open) return false
    return el.offsetHeight > 0
  }

  let scheduled = false

  const measureAndGlide = () => {
    scheduled = false
    if (!isVisible()) {
      state.lastHeight = 0
      return
    }
    if (reduceMotion() || noMotion()) {
      state.lastHeight = el.offsetHeight
      return
    }
    const prev = state.animation ? el.offsetHeight : state.lastHeight
    if (prev <= 0) {
      state.lastHeight = el.offsetHeight
      return
    }
    state.animation?.cancel()
    state.animation = undefined
    const next = el.offsetHeight
    state.lastHeight = next
    if (Math.abs(next - prev) <= 1) return

    const anim = el.animate({ height: [`${prev}px`, `${next}px`] }, glideTiming())
    state.animation = anim
    void anim.finished.then(() => {
      if (state.animation === anim) {
        state.animation = undefined
        state.lastHeight = el.offsetHeight
      }
    }, () => {})
  }

  // Keep lastHeight fresh when the container is idle (e.g. after dialog opens
  // or window resizes), without animating those initial/viewport changes.
  state.resize = new ResizeObserver(() => {
    if (!isVisible()) {
      state.lastHeight = 0
      return
    }
    if (!state.animation && !scheduled) {
      state.lastHeight = el.offsetHeight
    }
  })
  state.resize.observe(el)

  state.observer = new MutationObserver((records) => {
    // Ignore open/style mutations from a nested v-glide-size <details> which
    // animates its own height smoothly.
    const relevant = records.some((r) => {
      if (r.type === 'attributes') {
        if (r.target === el && r.attributeName === 'open') {
          if (el instanceof HTMLDialogElement && !el.open) state.lastHeight = 0
          return false
        }
        return false
      }
      return true
    })
    if (!relevant || !isVisible() || state.lastHeight <= 0) return
    if (!scheduled) {
      scheduled = true
      queueMicrotask(measureAndGlide)
    }
  })
  state.observer.observe(el, { childList: true, subtree: true, attributes: true, attributeFilter: ['open'] })
}

export const vGlideSize: Directive<HTMLElement> = {
  mounted(el) {
    const state: GlideState = { lastHeight: 0 }
    states.set(el, state)
    if (el instanceof HTMLDetailsElement) {
      setupDetails(el, state)
    } else {
      setupContainer(el, state)
    }
  },
  unmounted(el) {
    const state = states.get(el)
    if (!state) return
    state.animation?.cancel()
    state.observer?.disconnect()
    state.resize?.disconnect()
    if (state.summary && state.onSummaryClick) {
      state.summary.removeEventListener('click', state.onSummaryClick)
    }
    states.delete(el)
  }
}
