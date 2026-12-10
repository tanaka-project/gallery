// The loader's failure state: the stem stays, and the nine row segments fall,
// tumble onto a heap at the bottom of the viewBox, and blink through palette
// colours. Only the parameters below are shipped. The keyframes are built at
// play time with the Web Animations API, so there is no per-frame data and no
// physics engine. Lazy-load this module from the page that shows a failure.

// Where each row segment ends, in loader viewBox units (150 x 150). Index
// matches the order of .loader-segment in loader.vue, bottom row first:
//   x, y  final translate, y grows downward
//   r     final tilt in degrees
//   t     start delay in ms, so the bottom rows land first
//   c     palette index the segment starts blinking from
export const FAIL_REST = [
  { x: 18, y: 2, r: 0, t: 0, c: 0 }, // row 0 <- failer bottom-middle piece
  { x: -22.3, y: 13.4, r: -13.6, t: 70, c: 1 },
  { x: 11.3, y: 29.8, r: 31.9, t: 140, c: 2 },
  { x: -13.8, y: 31.3, r: 5.3, t: 200, c: 0 },
  { x: 33.6, y: 71.6, r: 19.8, t: 260, c: 1 },
  { x: -57.5, y: 95.8, r: 0, t: 320, c: 2 }, // row 5 left
  { x: 78.6, y: 90.2, r: 11.3, t: 340, c: 0 }, // row 5 right
  { x: 9.9, y: 31.3, r: -57.9, t: 400, c: 1 }, // row 6 left, the leaning piece
  { x: 24.5, y: 90.1, r: 30.2, t: 430, c: 2 } // row 6 right
] as const

// Palette tokens from styles/color.css, read at play time so a theme change
// carries through.
export const FAIL_PALETTE = ['--primary-dark', '--primary-light', '--accent', '--neutral-light'] as const

// The darkest palette token. Every segment drops to it the moment the failure
// starts.
const SHOCK_TOKEN = '--accent'

const DURATION = 1000

const reduced = () =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

// Plays the failure on the loader's <svg>. Returns a function that cancels the
// animations and restores the mark. Under reduced motion it plays nothing.
export function playLoaderFailure(svg: SVGSVGElement): () => void {
  if (reduced()) return () => {}

  const segments = [...svg.querySelectorAll<SVGPathElement>('.loader-segment')]
  const root = getComputedStyle(document.documentElement)
  const colours = FAIL_PALETTE.map((token) => `hsl(${root.getPropertyValue(token).trim()})`)
  const animations: Animation[] = []
  // SVG elements default to a transform origin of the viewBox origin, which
  // swings each piece around (0, 0) and flings it. Pivot each piece on its own
  // centre instead, and stop the idle opacity wave while the mark is failing.
  // The fade mask is a 150 x 150 rect, so it would hide any piece that lands
  // outside the box. Drop it for the failure and let the heap spill past the
  // square box, which stays square.
  const masked = [...svg.querySelectorAll<SVGGElement>('g[mask]')]
  for (const g of masked) g.style.setProperty('mask', 'none')
  const saved = segments.map((el) => [el.style.transformBox, el.style.transformOrigin, el.style.animation, el.style.fill])
  // The shock: every segment drops to the darkest palette colour in the same
  // frame the mask goes, before any flicker or fall starts.
  const shock = `hsl(${root.getPropertyValue(SHOCK_TOKEN).trim()})`
  segments.forEach((el) => {
    el.style.transformBox = 'fill-box'
    el.style.transformOrigin = '50% 50%'
    el.style.animation = 'none'
    el.style.fill = shock
  })

  segments.forEach((el, i) => {
    const p = FAIL_REST[i]
    if (!p) return
    const at = (dx: number, dy: number, rot: number) => `translate(${dx}px, ${dy}px) rotate(${rot}deg)`

    // Fall with gravity, land, bounce a little, settle.
    animations.push(el.animate([
      { transform: at(0, 0, 0), easing: 'cubic-bezier(0.55, 0, 1, 0.45)' },
      { transform: at(p.x, p.y, p.r), offset: 0.62, easing: 'cubic-bezier(0, 0.55, 0.45, 1)' },
      { transform: at(p.x, p.y - 3, p.r * 0.8), offset: 0.76, easing: 'ease-in-out' },
      { transform: at(p.x, p.y, p.r), offset: 0.88 },
      { transform: at(p.x, p.y, p.r) }
    ], { duration: DURATION, delay: p.t, fill: 'forwards' }))

    // Glitch: flash through palette colours in hard steps, then back to the
    // mark's own colour.
    const seq = [p.c, (p.c + 1) % colours.length, p.c, (p.c + 2) % colours.length, p.c, (p.c + 1) % colours.length]
    const frames = seq.map((c, n) => ({ fill: colours[c], offset: n / seq.length, easing: 'step-end' }))
    animations.push(el.animate(frames, { duration: DURATION, delay: p.t, fill: 'none' }))
  })

  return () => {
    for (const a of animations) a.cancel()
    for (const g of masked) g.style.removeProperty('mask')
    segments.forEach((el, i) => {
      const [box, origin, animation, fill] = saved[i]
      el.style.transformBox = box
      el.style.transformOrigin = origin
      el.style.animation = animation
      el.style.fill = fill
    })
  }
}
