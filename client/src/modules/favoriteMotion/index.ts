import { eizouken } from './eizouken'
import { ready } from './ready'
import { keijo, touchdown } from './keijo'
import { absoluteDestiny } from './absoluteDestiny'
import { haruka } from './haruka'
import { sandevistan } from './sandevistan'
import { zing } from './zing'
import { tanakaDesu, harapeko } from './tanaka'
import { haruhikage } from './haruhikage'
import { bocchi } from './bocchi'
import { moonPrism } from './moonPrism'
import { nullpo } from './nullpo'
import { thirdImpact } from './thirdImpact'
import { donuts } from './donuts'
import { endlessEight } from './endlessEight'
import { seizonSenryaku } from './seizonSenryaku'
import { bladeWorks } from './bladeWorks'
import { itanoCircus } from './itanoCircus'
import { lit, nichijou } from './nichijou'
import { thermoptic } from './thermoptic'
import { timeStop } from './timeStop'
import { lightingEnabled, reduceMotion } from '@/modules/interfaceSettings'
import { twinkle } from './twinkle'
import { ignite } from '@/modules/ignite'
import { drawVariant, rankOf, type Stage, type Variant } from './variants'
import { takeReunion } from './reunion'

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

/** Draws the scene of a new favorite ahead, for a stage that dresses for it. */
export function drawFavorite(stage: Stage): Variant {
  return takeReunion() ? 'Reunion' : drawVariant(stage)
}

/**
 * Plays a favorite change on a control that holds the star: a drawn scene
 * for a new favorite, the plain turn otherwise. On the grid stage, `tile`
 * is the grid tile around the glass button, and an SSR scene takes it whole.
 * Returns whether the drawn scene wants the star's heart (ZING!).
 */
export function celebrate(control: HTMLElement, wanted: boolean, stage: Stage, tile?: HTMLElement, drawn?: Variant) {
  if (!wanted || reduceMotion() || !control.offsetWidth) {
    ignite(control, wanted)
    return false
  }
  const name = drawn ?? drawFavorite(stage)
  activate(tile && rankOf(name) === 'SSR' ? tile : control, name)
  return name === 'ZING!'
}

export function activate(button: HTMLElement, name: Variant) {
  button.style.removeProperty('--tint-delay')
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
  function colorIn(delay: number, duration: number) {
    button.style.setProperty('--tint-delay', `${delay + 80}ms`)
    fill.animate({ opacity: [0, 1] }, { delay, duration, easing: ease, fill: 'backwards' })
  }

  function reveal(delay: number, duration: number, scale = 1) {
    colorIn(delay, duration * .7)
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

  function shape(d: string, color: string, behind = false) {
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
    path.setAttribute('d', d)
    path.setAttribute('fill', color)
    svg.insertBefore(path, behind ? fill : null)
    return path
  }

  function play(path: SVGPathElement, frames: Keyframe[], duration: number, delay = 0) {
    const animation = path.animate(frames, { duration, delay, fill: 'backwards' })
    animation.finished.then(() => path.remove(), () => path.remove())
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
      reveal(590, 370)
      sparks[0].animate(trace(t => {
        const a = t * Math.PI * 2.4 - 1
        const r = 17 * Math.sin(Math.PI * t ** 1.6)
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
      colorIn(310, 410)
      break
    }
    case 'Bloom':
      reveal(410, 520)
      for (let i = 0; i < 5; i++) {
        const petal = document.createElementNS('http://www.w3.org/2000/svg', 'path')
        petal.setAttribute('d', 'M14 10.82 C3 2 9 -8 14 -5 C19 -8 25 2 14 10.82Z')
        petal.setAttribute('fill', 'color-mix(in srgb, currentColor 56%, var(--g-top))')
        petal.style.transformOrigin = center
        svg.insertBefore(petal, fill)
        const grow = (s: number, a: number) => pose(0, -2 * s, s, 72 * i + 36 + a)
        const animation = petal.animate([
          { transform: grow(0, -40), opacity: 0 },
          { transform: grow(1.04, 0), opacity: .94, offset: .5 },
          { transform: grow(.35, 10), opacity: 0 }
        ], { duration: 850, delay: i * 32, easing: ease, fill: 'backwards' })
        animation.finished.then(() => petal.remove(), () => petal.remove())
      }
      break
    case 'Shooting star': {
      const flight = 610
      reveal(flight - 40, 440)
      const arc = 'M-15 9 Q4 -18 14 10.82'
      const track = document.createElementNS('http://www.w3.org/2000/svg', 'path')
      track.setAttribute('d', arc)
      const length = track.getTotalLength()
      const progress = (t: number) => t * (.45 + .55 * t)
      if (light) {
        for (const color of [pink, mint]) {
          const trail = track.cloneNode() as SVGPathElement
          if (color === mint) trail.setAttribute('d', 'M-15 9 Q4 -10 14 10.82')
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
            { transform: ray(13, 1.3), opacity: 1, offset: .38 },
            { transform: ray(20, .1), opacity: 0 }
          ], { duration: 450, delay: flight - 50, easing: 'ease-out' })
        })
      }
      accent('currentColor', trace(t => {
        const point = track.getPointAtLength(length * progress(t))
        return { transform: pose(point.x - 14, point.y - 10.82, .49 + .19 * t, 144 * t),
          opacity: Math.min(1, t * 6, (1 - t) * 10) }
      }), flight)
      break
    }
    case 'Blossom':
      reveal(1050, 410)
      for (let i = 0; i < 9; i++) {
        const last = i === 8
        const petal = shape('M0 3 C-4 0 -2 -5 0 -2 C2 -5 4 0 0 3Z', i % 2 ? pink : '#ffc3dc')
        play(petal, trace(t => {
          const a = i * Math.PI / 4 + 2.4 * t - 3.2
          const r = 1 - (1 - t) ** 3
          const x = last ? 15 * Math.sin(t * Math.PI * 2) * (1 - t) : 21 * r * Math.cos(a)
          const y = last ? -13 * Math.sin(Math.PI * t ** .75) : 12 * r * Math.sin(a) + 2 * t
          return { transform: pose(14 + x, 10.82 + y, last ? 1.33 : 1, 320 * t + i * 45),
            opacity: Math.min(1, t * 9, (1 - t) * (last ? 12 : 3)) }
        }), last ? 1110 : 740, last ? 0 : i * 24)
      }
      break
    case 'Position Zero':
      reveal(710, 510)
      if (light) for (const side of [-1, 1]) {
        const beam = shape('M-1 0 H1 L10 27 Q0 30 -10 27Z', side < 0 ? '#ffe4ad' : '#cceaff', true)
        play(beam, trace(t => {
          const sweep = Math.sin(Math.min(1, t / .63) * Math.PI / 2)
          return { transform: pose(14 + side * 16, -5, 1, side * (64 * sweep - 27)),
            opacity: .43 * Math.min(1, t * 5, (1 - t) * 4) }
        }), 1280)
      }
      {
        const mark = shape('M7 20.5 H21 M14 20.5 V26', 'none')
        mark.setAttribute('stroke', '#ff405c')
        mark.setAttribute('stroke-linecap', 'square')
        mark.style.transformOrigin = '14px 23px'
        play(mark, [
          { transform: 'scaleX(0)', opacity: 0 },
          { transform: 'scaleX(1)', opacity: 1, offset: .28 },
          { opacity: 1, offset: .77 },
          { transform: 'scaleX(1)', opacity: 0 }
        ], 760, 600)
      }
      break
    case 'Phosphophyllite': {
      reveal(1110, 390)
      // Shared edges form a continuous crystal. The fracture travels from left to right.
      const pieces = [
        // polygon, colour, displacement, rotation, break, peak, return (ms)
        ['M5 8 L11 7 9 10 7 10Z', '#cbfff4', -15, -6, -142, 165, 420, 1080],
        ['M7 10 L9 10 12 11 9 13Z', '#22b8bd', -11, 5, 227, 195, 570, 890],
        ['M11 7 L14 1 15 7 12 11 9 10Z', '#45e1cf', -7, -4, 63, 225, 490, 1010],
        ['M14 1 L17 7 15 7Z', '#91fff2', 6, -4, -205, 260, 660, 1140],
        ['M9 13 L12 11 13 14 8 18Z', '#91fff2', -6, 8, 117, 280, 620, 960],
        ['M8 18 L13 14 14 16Z', '#38cab4', -14, 3, -300, 305, 740, 1190],
        ['M12 11 L15 7 17 7 16 13 13 14Z', '#22b8bd', 3, 5, -46, 345, 610, 840],
        ['M17 7 L23 8 16 13Z', '#cbfff4', 10, -5, 169, 375, 690, 1050],
        ['M23 8 L19 12 16 13Z', '#38cab4', 15, 2, -251, 400, 780, 1160],
        ['M13 14 L16 13 19 12 20 18 14 16Z', '#45e1cf', 9, 6, 78, 440, 715, 990]
      ] as const
      for (const [d, color, x, y, angle, start, peak, end] of pieces) {
        const shard = shape(d, color)
        shard.style.transformBox = 'fill-box'
        shard.style.transformOrigin = 'center'
        play(shard, trace(t => {
          const ms = t * 1410
          const out = Math.max(0, Math.min(1, (ms - start) / (peak - start)))
          const back = Math.max(0, Math.min(1, (ms - peak) / (end - peak)))
          const spread = (1 - (1 - out) ** 3) * (1 - back ** 2)
          const turn = angle * (out * .8 + back * .2 - back ** 3)
          return { transform: pose(x * spread, y * spread - 2 * out * (1 - back), 1, turn)
              + ` scaleX(${Math.cos(turn * Math.PI / 180)})`,
            opacity: Math.min(1, t * 10, (1 - t) * 7) }
        }), 1410)
      }
      break
    }
    case 'Fate': {
      reveal(1060, 410)
      const thread = shape('M-10 15 C-4 15 0 14 2 9 C4 -1 11 1 14 1 C17 1 25 -2 26 9 C27 16 22 26 16 23 Q14 22 12 23 C6 26 0 15 2 9 Q4 0 14 1 Q15 -5 21 -4 Q20 1 14 1 Q7 9 14 11', 'none')
      thread.setAttribute('stroke', '#ff4565')
      thread.setAttribute('stroke-linecap', 'round')
      thread.setAttribute('pathLength', '1')
      thread.setAttribute('stroke-dasharray', '1 1')
      thread.style.transformOrigin = center
      play(thread, [
        { strokeDashoffset: '1', opacity: 0 },
        { opacity: 1, offset: .1 },
        { strokeDashoffset: '.12', transform: 'scale(1)', offset: .57 },
        { strokeDashoffset: '.12', transform: 'scale(1)', opacity: 1, offset: .74 },
        { strokeDashoffset: '0', transform: 'scale(.12)', opacity: 0 }
      ], 1170)
      break
    }
    case 'Unlimited Blade Works':
      reveal(1770, 480)
      bladeWorks(button, svg, light)
      break
    case 'Itano Circus':
      reveal(1400, 480)
      itanoCircus(button, svg, light)
      break
    case 'Time Stop':
      reveal(1530, 470)
      timeStop(button, svg, light)
      break
    case 'Thermoptic':
      reveal(1420, 480)
      thermoptic(button, svg, light)
      break
    case 'Absolute Destiny':
      colorIn(1050, 420)
      absoluteDestiny(button, svg)
      break
    case 'Haruka':
      colorIn(1210, 320)
      haruka(button, svg)
      break
    case 'Sandevistan':
      reveal(1000, 360)
      sandevistan(button, svg)
      break
    case 'ZING!':
      zing(button, svg, light)
      break
    case 'Tanaka desu!':
      colorIn(1190, 330)
      tanakaDesu(button, svg)
      break
    case 'Harapeko':
      colorIn(1230, 340)
      harapeko(button, svg)
      break
    case 'Haruhikage':
      colorIn(1280, 260)
      haruhikage(button, svg)
      break
    case 'Bocchi.exe':
      colorIn(1160, 290)
      bocchi(button, svg)
      break
    case 'Nullpo':
      colorIn(600, 280)
      nullpo(button, svg)
      break
    case 'The World of the Drawings':
      colorIn(2000, 320)
      eizouken(button, svg)
      break
    case 'READY!!':
      colorIn(1260, 360)
      ready(button, svg, light)
      break
    case 'Vacuum Butt Cannon':
      colorIn(touchdown, 320)
      keijo(button, svg)
      break
    case 'Moon Prism':
      colorIn(3310, 470)
      moonPrism(button, svg, light)
      break
    case 'Third Impact':
      reveal(1930, 440)
      thirdImpact(button, svg, light)
      break
    case 'Donuts':
      colorIn(1690, 360)
      donuts(button, svg)
      break
    case 'Endless Eight':
      endlessEight(button, svg)
      break
    case 'Seizon Senryaku':
      colorIn(1850, 360)
      seizonSenryaku(button, svg)
      break
    case 'Nichijou':
      // The star stays dark through the blast and the pause after it.
      reveal(lit, 460)
      nichijou(button, svg, light)
      break
    case 'Twinkle Imagination':
      reveal(1640, 490)
      twinkle(button, svg, lights, light)
      break
    case 'Star Seeds':
      reveal(800, 400)
      lights.forEach((color, i) => {
        accent(color, trace(t => {
          const a = Math.PI * 2 * (i / 5 + t * .85)
          const r = 13.6 * (1 - t ** 5)
          return { transform: pose(Math.cos(a) * r, Math.sin(a) * r, .36, t * 180),
            opacity: Math.min(1, t * 6, (1 - t) * 6) }
        }), 930)
      })
      break
    case 'Reunion':
      reveal(1330, 520)
      for (const sign of [-1, 1]) {
        accent(sign === 1 ? mint : pink, trace(t => {
          const approach = Math.min(1, t / .42)
          const orbit = Math.max(0, (t - .42) / .58)
          const a = Math.PI * orbit ** 1.6
          const r = sign * (12 + 15 * (1 - approach) ** 2) * (1 - orbit ** 4)
          return { transform: pose(r * Math.cos(a), r * Math.sin(a) * .8, .67, sign * 36 * orbit),
            opacity: Math.min(1, t * 5, (1 - t) * 9) }
        }), 1400)
      }
  }
}
