import { lightingEnabled, reduceMotion } from '@/modules/interfaceSettings'
import { ignite } from '@/modules/ignite'

export const variants = ['Classic', 'Twinkle', 'Orbit', 'Draw', 'Bloom', 'Shooting star', 'Imagination', 'Reunion'] as const
const pink = '#ff74af'
const mint = '#48daca'
const lights = [pink, mint, '#ffcb47', '#b795ff', '#67afff']
const center = '14px 10.82px'

function pose(x: number, y: number, scale: number, angle = 0) {
  return `translate(${x}px, ${y}px) rotate(${angle}deg) scale(${scale})`
}

function trace(frame: (t: number) => Keyframe) {
  return Array.from({ length: 49 }, (_, i) => frame(i / 48))
}

export function activate(button: HTMLElement, name: typeof variants[number]) {
  if (name === 'Classic') return ignite(button, true)
  const svg = button.querySelector('svg.favorite-star')!
  svg.getAnimations({ subtree: true }).forEach(a => {
    if (!(a instanceof CSSTransition)) a.cancel()
  })
  if (reduceMotion()) return

  const fill = svg.querySelector('.star-fill')!
  const outline = svg.querySelector(':scope > .star-turn')!
  const sparks = svg.querySelectorAll('.star-spark')
  const light = lightingEnabled()
  const ease = 'ease-in-out'
  function reveal(delay: number, duration: number, scale: number) {
    // The pressed state starts immediately, even when the accent lands much later.
    fill.animate([
      { opacity: 0 },
      { opacity: .58, offset: .36 },
      { opacity: 1 }
    ], Math.min(650, delay + duration))
    svg.querySelectorAll('.star-turn').forEach(el => el.animate([
      { transform: pose(0, 0, scale) },
      { transform: pose(0, 0, 1.12), offset: .7 },
      { transform: pose(0, 0, 1) }
    ], { delay, duration, easing: ease, fill: 'backwards' }))
  }

  // Temporary silhouettes share the actual icon path and disappear even on interruption.
  function accent(color: string, frames: Keyframe[], duration: number) {
    const star = document.createElementNS('http://www.w3.org/2000/svg', 'use')
    star.setAttribute('href', '#favorite-shape')
    star.setAttribute('fill', color)
    star.style.transformOrigin = center
    svg.append(star)
    const animation = star.animate(frames, duration)
    animation.finished.then(() => star.remove(), () => star.remove())
  }

  switch (name) {
    case 'Twinkle':
      reveal(0, 520, .93)
      if (light) Array.from(sparks).slice(0, 5).forEach((spark, i) => {
        const ray = (r: number, size: number) => `rotate(${i * 72}deg) translateY(-${r}px) scale(${size})`
        spark.animate([
          { transform: ray(8, .2), opacity: 0 },
          { transform: ray(11, 1), opacity: 1, offset: .4 },
          { transform: ray(14, .2), opacity: 0 }
        ], { delay: 160 + i * 95, duration: 370, easing: 'ease-out' })
      })
      break
    case 'Orbit':
      reveal(470, 370, 1)
      sparks[0].animate(trace(t => {
        const a = t * Math.PI * 2.4 - 1
        const r = 13 * Math.sin(Math.PI * t ** 1.6)
        return { transform: pose(r * Math.cos(a), r * Math.sin(a) * .8, 1.35, 180 * t),
          opacity: Math.min(1, t * 8, (1 - t) * 6) }
      }), 740)
      break
    case 'Draw': {
      const path = document.querySelector<SVGPathElement>('#favorite-shape')!
      const length = path.getTotalLength()
      outline.animate([{ strokeDasharray: `0 ${length}` }, { strokeDasharray: `${length} 0` }],
        { duration: 700, easing: ease })
      if (light) sparks.forEach((spark, i) => {
        spark.animate(trace(t => {
          const p = path.getPointAtLength(length * t)
          return { transform: pose(p.x - 14, p.y - 10.82, 1 - i * .15),
            opacity: (1 - i * .16) * Math.min(1, (1 - t) * 10) }
        }), { duration: 700, easing: ease, delay: 14 * i })
      })
      fill.animate({ opacity: [0, 1] }, { delay: 310, duration: 410, fill: 'backwards' })
      break
    }
    case 'Bloom':
      reveal(320, 470, 1)
      for (let i = 0; i < 5; i++) {
        const petal = document.createElementNS('http://www.w3.org/2000/svg', 'path')
        petal.setAttribute('d', 'M14 10.82 Q8 6 14 2 Q20 6 14 10.82Z')
        petal.setAttribute('fill', 'color-mix(in srgb, currentColor 56%, var(--g-top))')
        petal.style.transformOrigin = center
        svg.append(petal)
        const grow = (s: number, a: number) => pose(0, 0, s, 72 * i + a)
        const animation = petal.animate([
          { transform: grow(0, -40), opacity: 0 },
          { transform: grow(1.38, 0), opacity: .94, offset: .62 },
          { transform: grow(.6, 0), opacity: 0 }
        ], { duration: 640, easing: ease })
        animation.finished.then(() => petal.remove(), () => petal.remove())
      }
      break
    case 'Shooting star': {
      reveal(480, 440, 1)
      const flight = 570
      const arc = 'M-10 5 Q6 -11 14 10.82'
      const track = document.createElementNS('http://www.w3.org/2000/svg', 'path')
      track.setAttribute('d', arc)
      const length = track.getTotalLength()
      const progress = (t: number) => t * (.45 + .55 * t)
      if (light) {
        for (const color of [pink, mint]) {
          const trail = track.cloneNode() as SVGPathElement
          if (color === mint) trail.setAttribute('d', 'M-10 5 Q6 -4 14 10.82')
          trail.setAttribute('stroke', color)
          trail.setAttribute('stroke-linecap', 'round')
          trail.setAttribute('pathLength', '1')
          trail.setAttribute('stroke-dasharray', '1 1')
          svg.append(trail)
          const animation = trail.animate(trace(t => ({
            strokeDashoffset: String(1 - progress(t)),
            opacity: Math.min(1, t * 5, (1 - t) * 4)
          })), flight)
          animation.finished.then(() => trail.remove(), () => trail.remove())
        }
        sparks.forEach((spark, i) => {
          const ray = (r: number, size: number) => `rotate(${i * 60 + 15}deg) translateY(-${r}px) scale(${size})`
          spark.animate([
            { transform: ray(1, .2), opacity: 0 },
            { transform: ray(9, 1), opacity: 1, offset: .38 },
            { transform: ray(15, .1), opacity: 0 }
          ], { duration: 450, delay: flight - 50, easing: 'ease-out' })
        })
      }
      accent('currentColor', trace(t => {
        const point = track.getPointAtLength(length * progress(t))
        return { transform: pose(point.x - 14, point.y - 10.82, .38 + .18 * t, 144 * t),
          opacity: Math.min(1, t * 6, (1 - t) * 10) }
      }), flight)
      break
    }
    case 'Imagination':
      reveal(650, 400, 1)
      lights.forEach((color, i) => {
        accent(color, trace(t => {
          const a = Math.PI * 2 * (i / 5 + t * .85)
          const r = 12 * (1 - t ** 5)
          return { transform: pose(Math.cos(a) * r, Math.sin(a) * r, .27, t * 180),
            opacity: Math.min(1, t * 6, (1 - t) * 6) }
        }), 930)
      })
      break
    case 'Reunion':
      reveal(1160, 520, 1)
      for (const sign of [-1, 1]) {
        accent(sign === 1 ? mint : pink, trace(t => {
          const approach = Math.min(1, t / .42)
          const orbit = Math.max(0, (t - .42) / .58)
          const a = Math.PI * orbit ** 1.6
          const r = sign * (6 + 12 * (1 - approach) ** 2) * (1 - orbit ** 4)
          return { transform: pose(r * Math.cos(a), r * Math.sin(a), .5, sign * 36 * orbit),
            opacity: Math.min(1, t * 5, (1 - t) * 9) }
        }), 1400)
      }
  }
}
