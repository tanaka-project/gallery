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
  { x: -6, y: 4.7, r: 14, t: 0, c: 0 },
  { x: 9, y: 13.4, r: -22, t: 70, c: 1 },
  { x: -12, y: 22, r: 28, t: 140, c: 2 },
  { x: 6, y: 31, r: -12, t: 200, c: 0 },
  { x: -3, y: 39.7, r: 36, t: 260, c: 1 },
  { x: 14, y: 48.4, r: -42, t: 320, c: 2 },
  { x: -16, y: 50, r: 20, t: 340, c: 0 },
  { x: 4, y: 59.2, r: -18, t: 400, c: 1 },
  { x: -8, y: 55, r: 50, t: 430, c: 2 }
] as const

// Palette tokens from styles/color.css, read at play time so a theme change
// carries through.
export const FAIL_PALETTE = ['--primary-dark', '--primary-light', '--accent', '--neutral-light'] as const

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
  }
}
