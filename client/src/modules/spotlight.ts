import { reduceMotion, lightingEnabled } from '@/modules/interfaceSettings'
// The header's spotlight, for every control. Each control in the hovered
// group, and in every group around it, receives the pointer position relative
// to itself, so the light (a radial ::after in base.css) spills onto
// neighbours. A group is the parent of a control, or any [data-spotlight]
// element, whose descendant controls all share the light (navigation lists
// wrap each link in an <li>). Touch has no hover: a tap starts a short ripple
// instead.

export const CONTROL = '.button, .segmented > :not(.seg-thumb), .chip, .tile-action, .trigger, .nav-link, .list-row'
// Shapes that take the light without being controls themselves
const LIT = `${CONTROL}, .button-group`

function controlsAround(target: Element): Set<HTMLElement> {
  const controls = new Set<HTMLElement>()
  const addChildren = (group: Element) => {
    for (const child of Array.from(group.children)) {
      if (child instanceof HTMLElement && child.matches(LIT)) controls.add(child)
    }
  }
  for (let el: Element | null = target; el && el !== document.body; el = el.parentElement) {
    if (el.hasAttribute('data-spotlight')) {
      el.querySelectorAll<HTMLElement>(LIT).forEach((control) => controls.add(control))
    } else if (el.matches(LIT) && el.parentElement) {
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

// Elements marked [data-near] learn how close the pointer is, as --near from
// 0 (NEAR_REACH away or more) to 1 (on its edge), measured to the round
// descendant the attribute names, or to the element itself. The curve is
// cubic, so most of the rise comes only close in. The search
// button's glow swells by it as the pointer comes.
const NEAR_REACH = 180
let nearFrom: HTMLElement[] = []

function approach(x: number, y: number) {
  for (const el of document.querySelectorAll<HTMLElement>('[data-near]')) {
    const centre = (el.dataset.near && el.querySelector(el.dataset.near)) || el
    const rect = centre.getBoundingClientRect()
    if (!rect.width) continue
    const distance = Math.max(0, Math.hypot(x - (rect.left + rect.width / 2), y - (rect.top + rect.height / 2)) - rect.width / 2)
    const near = Math.max(0, 1 - distance / NEAR_REACH) ** 3
    el.style.setProperty('--near', near.toFixed(3))
    if (!nearFrom.includes(el)) nearFrom.push(el)
  }
  nearFrom = nearFrom.filter((el) => el.isConnected)
}

function leaveAll() {
  for (const el of nearFrom) el.style.setProperty('--near', '0')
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
      approach(clientX, clientY)
    })
  }, { passive: true })

  document.documentElement.addEventListener('pointerleave', leaveAll)

  document.addEventListener('pointerdown', (event) => {
    if (!lightingEnabled() || reduceMotion() || event.pointerType === 'mouse' || !(event.target instanceof Element)) return
    const control = event.target.closest<HTMLElement>(CONTROL)
    if (!control || control.matches(':disabled')) return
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
