import { reduceMotion, noMotion } from '@/modules/interfaceSettings'
// One motion for everything that pops out: a spring in, a quick ease out.
// Reduced motion keeps only the fade. The curves are the ones Tanaka used with
// anime.js, sampled into CSS linear() easings for the Web Animations API.

type Curve = (t: number) => number

function sampled(curve: Curve, steps = 48) {
  const points = Array.from({ length: steps + 1 }, (_, i) => +curve(i / steps).toFixed(4))
  return `linear(${points.join(', ')})`
}

const outOf = (curveIn: Curve): Curve => (t) => 1 - curveIn(1 - t)
const inOutOf = (curveIn: Curve): Curve => (t) => t < 0.5 ? curveIn(t * 2) / 2 : 1 - curveIn(t * -2 + 2) / 2

const expoIn: Curve = (t) => t ? Math.pow(2, 10 * t - 10) : 0
export const expoOut = outOf(expoIn)
export const easeOutExpo = sampled(expoOut)
// The dock starts at rest, then joins the sheet's exponential glide.
export const dockLift = sampled(t => expoOut(t * (1 - Math.exp(-40 * t))), 96)
export const easeInOutExpo = sampled(inOutOf(expoIn))
export const easeInQuad = 'cubic-bezier(0.11, 0, 0.5, 0)'

// A motion token's curve, for the Web Animations API, which cannot read var().
export function cssEase(name: '--ease-out-soft' | '--ease-spring'): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || 'ease-out'
}

// A duration token in milliseconds, for the Web Animations API.
export function cssDuration(name: '--dur-snap' | '--dur-glide' | '--dur-spring'): number {
  return parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name)) || 0
}

export function easeOutElastic(amplitude = 1, period = 0.5) {
  const a = Math.min(Math.max(amplitude, 1), 10)
  const p = Math.min(Math.max(period, 0.1), 2)
  const elasticIn: Curve = (t) => t === 0 || t === 1 ? t
    : -a * Math.pow(2, 10 * (t - 1)) * Math.sin(((t - 1 - (p / (Math.PI * 2)) * Math.asin(1 / a)) * Math.PI * 2) / p)
  return sampled(outOf(elasticIn), 96)
}

// anime.js spring(mass, stiffness, damping, velocity): the duration is the time
// the spring needs to come to rest, measured the same way anime.js measured it.
export function spring(mass = 1, stiffness = 100, damping = 10, velocity = 0) {
  const w0 = Math.sqrt(stiffness / mass)
  const zeta = damping / (2 * Math.sqrt(stiffness * mass))
  const wd = zeta < 1 ? w0 * Math.sqrt(1 - zeta * zeta) : 0
  const b = zeta < 1 ? (zeta * w0 - velocity) / wd : w0 - velocity
  const position = (seconds: number) => 1 - (zeta < 1
    ? Math.exp(-seconds * zeta * w0) * (Math.cos(wd * seconds) + b * Math.sin(wd * seconds))
    : (1 + b * seconds) * Math.exp(-seconds * w0))
  const frame = 1 / 6
  let elapsed = 0
  for (let rest = 0; rest < 16;) {
    elapsed += frame
    rest = position(elapsed) === 1 ? rest + 1 : 0
  }
  const duration = elapsed * frame * 1000
  return { duration, easing: sampled((t) => t === 0 || t === 1 ? t : position((duration * t) / 1000), 64) }
}

const popSpring = spring(1, 100, 60, 20)
const running = new WeakMap<Element, Animation[]>()

function play(el: Element, animations: Animation[], done: () => void) {
  running.set(el, animations)
  void Promise.all(animations.map((animation) => animation.finished)).then(() => {
    if (running.get(el) === animations) running.delete(el)
    done()
    // done() has removed or hidden (v-show) the element, so a held end state
    // can go now. Kept, it would override the element when it next shows.
    animations.forEach((animation) => animation.cancel())
  }, () => {
    // Cancelled by a newer motion on the same element.
  })
}

// Where the pointer last pressed, so a popout can grow from the spot that
// opened it rather than a fixed corner.
// A key pressed since forgets it: that popout opened from the keyboard.
let lastPress: { x: number; y: number; time: number } | undefined
if (typeof window !== 'undefined') {
  window.addEventListener('pointerdown', (event) => {
    lastPress = { x: event.clientX, y: event.clientY, time: event.timeStamp }
  }, { capture: true, passive: true })
  window.addEventListener('keydown', () => { lastPress = undefined }, { capture: true, passive: true })
}

export function clearLastPress() {
  lastPress = undefined
}

/**
 * Sets a popout's transform origin to the point that opened it: where the
 * pointer just pressed its trigger, or the middle of the trigger when it
 * opened from the keyboard. Returns false when it knows neither, so a
 * caller keeps its own fallback origin. Call it once the popout is laid out.
 */
export function growFrom(el: HTMLElement, trigger?: Element | null) {
  const box = el.getBoundingClientRect()
  // A trigger that is no longer drawn (in a closed menu, say) measures as an
  // empty box at the page's corner: it says nothing about where to grow from.
  const measured = trigger?.getBoundingClientRect()
  const area = measured && measured.width && measured.height ? measured : undefined
  const recent = lastPress && performance.now() - lastPress.time < 800 ? lastPress : undefined
  const onTrigger = recent && (!area || (recent.x >= area.left && recent.x <= area.right && recent.y >= area.top && recent.y <= area.bottom))
  const point = onTrigger ? recent : area ? { x: area.left + area.width / 2, y: area.top + area.height / 2 } : undefined
  if (!point) return false
  el.style.transformOrigin = `${point.x - box.left}px ${point.y - box.top}px`
  return true
}

export function springEnter(el: Element, done: () => void) {
  stopMotion(el)
  if (noMotion()) return done()
  const isDialog = el instanceof HTMLDialogElement
  if (reduceMotion()) {
    const animations = [el.animate({ opacity: [0, 1] }, { duration: 150, easing: 'linear' })]
    if (isDialog) {
      animations.push(el.animate({ opacity: [0, 1] }, { duration: 150, easing: 'linear', pseudoElement: '::backdrop' }))
    }
    play(el, animations, done)
    return
  }
  const animations = [
    el.animate({ opacity: [0, 1] }, { duration: 400, easing: easeOutExpo }),
    el.animate({ scale: [0.5, 1] }, popSpring)
  ]
  if (isDialog) {
    animations.push(el.animate({ opacity: [0, 1] }, { duration: 400, easing: easeOutExpo, pseudoElement: '::backdrop' }))
  }
  play(el, animations, done)
}

export function springLeave(el: Element, done: () => void) {
  // It leaves from wherever an unfinished entry had got to.
  const now = getComputedStyle(el)
  const opacity = +now.opacity
  const scale = now.scale === 'none' ? 1 : parseFloat(now.scale)
  stopMotion(el)
  if (noMotion()) return done()
  const duration = reduceMotion() ? 120 : 200
  const keyframes: PropertyIndexedKeyframes = { opacity: [opacity, 0] }
  if (!reduceMotion()) keyframes.scale = [scale, 0.5]
  const animations = [el.animate(keyframes, { duration, easing: easeInQuad, fill: 'forwards' })]
  if (el instanceof HTMLDialogElement) {
    animations.push(el.animate({ opacity: [opacity, 0] }, { duration, easing: easeInQuad, fill: 'forwards', pseudoElement: '::backdrop' }))
  }
  play(el, animations, done)
}

/**
 * A popover's exit. Call it from beforetoggle when the popover closes. The
 * popover itself hides at once; an inert copy of it, shown in the top layer
 * where it was, plays springLeave's motion from wherever the entry had got
 * to, and is removed. CSS cannot draw this exit everywhere: without the
 * overlay property (Safari, Firefox) a closing popover leaves the top layer
 * at once and paints under the page while it fades. `to` replaces the
 * shrink, as a sheet from the bottom edge slides down instead.
 */
export function popoverLeave(el: HTMLElement, to?: Keyframe) {
  if (noMotion()) return stopMotion(el)
  const now = getComputedStyle(el)
  const from: Keyframe = { opacity: now.opacity, scale: now.scale, translate: now.translate }
  stopMotion(el)
  const box = el.getBoundingClientRect()
  const ghost = el.cloneNode(true) as HTMLElement
  ghost.removeAttribute('id')
  ghost.querySelectorAll('[id]').forEach((node) => node.removeAttribute('id'))
  ghost.setAttribute('popover', 'manual')
  ghost.setAttribute('aria-hidden', 'true')
  ghost.inert = true
  Object.assign(ghost.style, {
    inset: 'auto', margin: '0', boxSizing: 'border-box', top: `${box.top}px`, left: `${box.left}px`,
    width: `${box.width}px`, height: `${box.height}px`, positionArea: 'none', transition: 'none'
  })
  const scrolled = el.scrollTop
  el.after(ghost)
  // No popover may show while another hides, so the copy shows in the next
  // frame's callbacks: still before that frame paints without the popover.
  requestAnimationFrame(() => {
    if (!ghost.isConnected) return
    ghost.showPopover()
    ghost.scrollTop = scrolled
    const end = to ?? (reduceMotion() ? { opacity: 0 } : { opacity: 0, scale: 0.5 })
    const start = Object.fromEntries(Object.keys(end).map((key) => [key, from[key]]))
    play(ghost, [ghost.animate([start, end], { duration: reduceMotion() && !to ? 120 : 200, easing: easeInQuad, fill: 'forwards' })], () => ghost.remove())
  })
}

export function stopMotion(el: Element) {
  running.get(el)?.forEach((animation) => animation.cancel())
  running.delete(el)
}
