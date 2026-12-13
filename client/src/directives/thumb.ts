import type { Directive } from 'vue'

// The sliding selection for segmented controls, the mode pill and navigation.
// One element carries the selected fill and glides to the new choice instead
// of the fill jumping between items. `v-thumb:sun` draws the small glowing
// sun under the current page instead. The value overrides which child counts
// as selected; navigation passes '.router-link-active'.

const SELECTED = '[aria-checked="true"], [role="tab"][aria-selected="true"], [aria-current]:not([aria-current="false"])'

interface ThumbState {
  thumb: HTMLSpanElement
  selector: string
  placed: boolean
  mutations: MutationObserver
  resize: ResizeObserver
  frame: number
}

const states = new WeakMap<HTMLElement, ThumbState>()

function place(host: HTMLElement, state: ThumbState) {
  const { thumb } = state
  const target = Array.from(host.children).find(
    (child): child is HTMLElement => child !== thumb && child instanceof HTMLElement && child.matches(state.selector)
  )
  if (!target || !target.offsetWidth) {
    thumb.classList.remove('is-placed')
    host.classList.remove('has-thumb')
    state.placed = false
    return
  }
  // The first placement, or one after the thumb was hidden, jumps.
  thumb.classList.toggle('no-motion', !state.placed)
  if (thumb.classList.contains('is-sun-start')) {
    // A vertical list: the sun sits at the start of the row, centred in the
    // row's padding before its content.
    const link = target.matches('a, button') ? target : target.querySelector<HTMLElement>('a, button') ?? target
    const pad = parseFloat(getComputedStyle(link).paddingInlineStart) || 0
    const x = target.offsetLeft + (pad - thumb.offsetWidth) / 2
    const y = target.offsetTop + target.offsetHeight / 2 - thumb.offsetHeight / 2
    thumb.style.transform = `translate(${x}px, ${y}px)`
  } else if (thumb.classList.contains('is-sun')) {
    // --sun-lift (px) raises the sun into the item, for tiles stacked in rows
    // where a sun on the edge could belong to the row below.
    const lift = parseFloat(getComputedStyle(host).getPropertyValue('--sun-lift')) || 0
    const x = target.offsetLeft + target.offsetWidth / 2 - thumb.offsetWidth / 2
    const y = target.offsetTop + target.offsetHeight - lift - thumb.offsetHeight / 2
    thumb.style.transform = `translate(${x}px, ${y}px)`
  } else {
    thumb.style.width = `${target.offsetWidth}px`
    thumb.style.height = `${target.offsetHeight}px`
    thumb.style.transform = `translate(${target.offsetLeft}px, ${target.offsetTop}px)`
    host.classList.add('has-thumb')
  }
  thumb.classList.add('is-placed')
  if (!state.placed) {
    void thumb.offsetWidth
    thumb.classList.remove('no-motion')
  }
  state.placed = true
}

function schedule(host: HTMLElement, state: ThumbState) {
  cancelAnimationFrame(state.frame)
  state.frame = requestAnimationFrame(() => place(host, state))
}

export const vThumb: Directive<HTMLElement, string | undefined, 'sun' | 'sun-start'> = {
  mounted(host, binding) {
    const thumb = document.createElement('span')
    thumb.className = binding.arg === 'sun' ? 'seg-thumb is-sun'
      : binding.arg === 'sun-start' ? 'seg-thumb is-sun is-sun-start'
      : 'seg-thumb'
    thumb.setAttribute('aria-hidden', 'true')
    host.prepend(thumb)
    const state: ThumbState = {
      thumb,
      selector: binding.value ?? SELECTED,
      placed: false,
      mutations: new MutationObserver(() => schedule(host, state)),
      resize: new ResizeObserver(() => {
        // Resizing should not animate the thumb across the control.
        state.placed = false
        schedule(host, state)
      }),
      frame: 0,
    }
    state.mutations.observe(host, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['aria-checked', 'aria-selected', 'aria-current', 'class'],
    })
    state.resize.observe(host)
    states.set(host, state)
    schedule(host, state)
  },
  updated(host, binding) {
    const state = states.get(host)
    if (!state) return
    state.selector = binding.value ?? SELECTED
    schedule(host, state)
  },
  unmounted(host) {
    const state = states.get(host)
    if (!state) return
    cancelAnimationFrame(state.frame)
    state.mutations.disconnect()
    state.resize.disconnect()
    state.thumb.remove()
    states.delete(host)
  },
}
