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
export const easeOutExpo = sampled(outOf(expoIn))
export const easeInOutExpo = sampled(inOutOf(expoIn))
export const easeInQuad = 'cubic-bezier(0.11, 0, 0.5, 0)'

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

/**
 * A critically damped spring from 0 to 1 that starts with the given speed
 * (distances per second, 1 being the whole way), as the carousel's settling
 * after a finger lets go: the picture keeps the finger's speed instead of
 * starting from rest. It runs until it is within 0.2 % of its end, which is
 * what the duration is, kept between 140 and 600 ms.
 */
export function settle(velocity = 0, stiffness = 420) {
  const w0 = Math.sqrt(stiffness)
  const b = w0 - Math.max(0, velocity)
  const position = (seconds: number) => 1 - (1 + b * seconds) * Math.exp(-w0 * seconds)
  let last = 0
  for (let t = 0; t <= 1; t += 1 / 240) if (Math.abs(1 - position(t)) > 0.002) last = t
  const duration = Math.min(600, Math.max(140, (last + 1 / 240) * 1000))
  return { duration, easing: sampled((t) => t === 0 || t === 1 ? t : position((duration * t) / 1000), 64) }
}

const popSpring = spring(1, 100, 60, 20)
const running = new WeakMap<Element, Animation[]>()
const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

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

export function springEnter(el: Element, done: () => void) {
  stopMotion(el)
  if (reduced()) {
    play(el, [el.animate({ opacity: [0, 1] }, { duration: 150, easing: 'linear' })], done)
    return
  }
  play(el, [
    el.animate({ opacity: [0, 1] }, { duration: 400, easing: easeOutExpo }),
    el.animate({ scale: [0.5, 1] }, popSpring)
  ], done)
}

export function springLeave(el: Element, done: () => void) {
  stopMotion(el)
  const keyframes: PropertyIndexedKeyframes = { opacity: [1, 0] }
  if (!reduced()) keyframes.scale = [1, 0.5]
  play(el, [el.animate(keyframes, { duration: reduced() ? 120 : 200, easing: easeInQuad, fill: 'forwards' })], done)
}

export function stopMotion(el: Element) {
  running.get(el)?.forEach((animation) => animation.cancel())
  running.delete(el)
}
