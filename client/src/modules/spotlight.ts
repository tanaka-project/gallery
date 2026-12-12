import { reduceMotion, lightingEnabled } from '@/modules/interfaceSettings'
// The header's spotlight, for every control. Each control in the hovered
// group, and in every group around it, receives the pointer position relative
// to itself, so the light (a radial ::after in base.css) spills onto
// neighbours. A group is the parent of a control, or any [data-spotlight]
// element, whose descendant controls all share the light (navigation lists
// wrap each link in an <li>). Touch has no hover: a tap starts a short ripple
// instead.

export const CONTROL = '.button, .segmented > :not(.seg-thumb), .chip, .tile-action, .trigger, .nav-link, .list-row'

function controlsAround(target: Element): Set<HTMLElement> {
  const controls = new Set<HTMLElement>()
  const addChildren = (group: Element) => {
    for (const child of Array.from(group.children)) {
      if (child instanceof HTMLElement && child.matches(CONTROL)) controls.add(child)
    }
  }
  for (let el: Element | null = target; el && el !== document.body; el = el.parentElement) {
    if (el.hasAttribute('data-spotlight')) {
      el.querySelectorAll<HTMLElement>(CONTROL).forEach((control) => controls.add(control))
    } else if (el.matches(CONTROL) && el.parentElement) {
      addChildren(el.parentElement)
    } else {
      addChildren(el)
    }
  }
  return controls
}

function aim(el: HTMLElement, x: number, y: number) {
  const rect = el.getBoundingClientRect()
  el.style.setProperty('--mx', `${Math.round(x - rect.left)}px`)
  el.style.setProperty('--my', `${Math.round(y - rect.top)}px`)
}

export function installSpotlight() {
  let frame = 0
  let last: PointerEvent | null = null

  document.addEventListener('pointermove', (event) => {
    if (!lightingEnabled() || event.pointerType !== 'mouse') return
    last = event
    if (frame) return
    frame = requestAnimationFrame(() => {
      frame = 0
      if (!last || !(last.target instanceof Element)) return
      const { clientX, clientY } = last
      for (const control of controlsAround(last.target)) aim(control, clientX, clientY)
    })
  }, { passive: true })

  document.addEventListener('pointerdown', (event) => {
    if (!lightingEnabled() || reduceMotion() || event.pointerType === 'mouse' || !(event.target instanceof Element)) return
    const control = event.target.closest<HTMLElement>(CONTROL)
    if (!control || control.matches(':disabled')) return
    // A select's wrapper gets no ripple: the forced reflow on a tap keeps iOS
    // from reopening the picker of a select that is still focused.
    if (control.classList.contains('select')) return
    aim(control, event.clientX, event.clientY)
    control.classList.remove('is-ripple')
    void control.offsetWidth
    control.classList.add('is-ripple')
  }, { passive: true })

  document.addEventListener('animationend', (event) => {
    if (event.animationName === 'control-ripple' && event.target instanceof Element) {
      event.target.classList.remove('is-ripple')
    }
  })
}
