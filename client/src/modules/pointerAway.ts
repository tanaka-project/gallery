import { readonly, ref } from 'vue'

/**
 * Whether the mouse has left the page without the page being told. Leaving
 * through the window edge fast, or Cmd+Tab with the pointer still over a tile,
 * often sends no pointerleave to the element underneath, so hover lifts, peek
 * cards and rest timers stay on. The document's mouseleave, the window's blur
 * and a hidden tab are what can be trusted. While away, `html.pointer-away`
 * switches off hit-testing (see base.css), which drops every :hover at once,
 * and components that keep hover state of their own watch `pointerAway`.
 * The first mouse movement, enter or focus brings everything back.
 */
const away = ref(false)
export const pointerAway = readonly(away)

function set(next: boolean) {
  if (away.value === next) return
  away.value = next
  document.documentElement.classList.toggle('pointer-away', next)
}

export function installPointerAway() {
  const hoverable = window.matchMedia('(hover: hover)')
  const leave = () => { if (hoverable.matches) set(true) }

  // A drag that leaves the window keeps its buttons down and its capture.
  document.documentElement.addEventListener('mouseleave', (event) => {
    if (!event.buttons) leave()
  })
  window.addEventListener('blur', leave)
  document.addEventListener('visibilitychange', () => { if (document.hidden) leave() })

  const back = (event: Event) => {
    if (event instanceof PointerEvent && event.pointerType !== 'mouse') return
    set(false)
  }
  document.documentElement.addEventListener('mouseenter', back)
  window.addEventListener('focus', back)
  window.addEventListener('pointermove', back, { passive: true, capture: true })
  window.addEventListener('pointerdown', back, { passive: true, capture: true })
}
