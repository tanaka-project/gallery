import { gripOrigin, windKey } from '@/modules/windKey'
import { clamp, starBounds, tileScene } from './tileScene'

const tau = Math.PI * 2
const smooth = (n: number) => clamp(n) ** 2 * (3 - 2 * clamp(n))

// Wind the key, blow up, leave a curling wisp, wait, then light the star.
const entrance = 260, winding = 1400
const blast = entrance + winding + 40
const puffGone = blast + 1080
export const lit = blast + 1400

const ink = '#392632'

// All cels use a 76-unit tile. The lit faces share a single hard shadow edge
// across several lobes rather than a separate highlight on each one.
const cloud = new Path2D('M-28 9 C-36 11 -41 2 -35 -3 C-41 -11 -31 -20 -24 -16 C-23 -25 -11 -27 -6 -21 C1 -31 17 -25 17 -17 C26 -22 34 -15 32 -8 C44 -6 41 8 33 9 C34 17 24 21 18 17 C12 26 1 23 -3 19 C-10 26 -20 20 -20 16 C-26 18 -30 14 -28 9Z')
const face = new Path2D('M-36 0 Q-31 4 -26 -2 C-28 -10 -18 -14 -12 -9 C-5 -18 5 -11 4 -6 C12 -9 16 -2 14 2 Q24 -3 28 3 L32 1 Q36 1 38 -3 L39 -32 H-40Z')
const folds = new Path2D('M-35 -3 Q-33 -6 -30 -5 M-24 -16 Q-19 -15 -19 -12 M-6 -21 Q-4 -18 -6 -16 M17 -17 Q14 -15 15 -13 M32 -8 Q28 -9 27 -6 M-20 16 Q-21 11 -17 10 M18 17 Q20 13 17 11 M-3 19 Q-4 16 -7 16')
const flame = new Path2D('M-38 10 L-22 0 -43 -19 -17 -11 -20 -28 -6 -15 6 -33 9 -15 28 -25 22 -6 49 -10 28 3 37 17 15 11 13 29 -2 13 -15 26 -16 11Z')
const core = new Path2D('M-35 -9 L-9 -4 -14 -21 0 -9 17 -24 10 -4 33 0 9 5 17 18 0 9 -16 19 -11 6 -29 8 -17 0Z')
const bank = new Path2D('M-17 7 C-26 2 -20 -8 -14 -7 C-15 -15 -4 -19 2 -12 C7 -14 14 -11 13 -5 C24 -3 19 9 12 8 C9 16 -1 13 -4 10 C-10 16 -19 12 -17 7Z')
const bankFace = new Path2D('M-22 0 Q-18 5 -12 1 C-13 -6 -4 -8 0 -3 Q9 -7 9 1 Q14 -2 20 4 V-20 H-22Z')
const bankFolds = new Path2D('M-14 -7 Q-11 -7 -10 -4 M2 -12 Q5 -10 4 -7 M13 -5 Q10 -5 10 -2 M-17 7 Q-15 4 -11 6 M-4 10 Q-6 7 -3 5 M12 8 Q13 5 10 5')
const wisps = [
  new Path2D('M0 1 Q-7 -4 -3 -9 C2 -13 -3 -16 -6 -14 C-8 -21 6 -20 6 -13 C6 -7 -5 -8 0 1Z'),
  new Path2D('M0 1 C-10 -7 5 -9 1 -13 C-3 -16 -10 -14 -8 -21 Q-6 -25 -2 -22 C-7 -22 -5 -17 0 -18 C11 -18 7 -9 2 -7 Q-4 -4 0 1Z'),
  new Path2D('M0 0 Q-3 -5 3 -8 C9 -11 6 -15 0 -15 C-10 -14 -9 -24 -3 -24 Q-6 -19 1 -20 C12 -20 12 -10 4 -7 Q0 -5 0 0Z')
]
const ash = new Path2D('M-3 0 Q-5 -3 -1 -3 Q2 -6 3 -2 Q7 1 2 3 Q-2 5 -3 0Z')

function billow(c: CanvasRenderingContext2D, small: boolean, heat: number) {
  const shape = small ? bank : cloud
  c.save()
  c.fillStyle = heat === 2 ? '#f65c27' : heat ? '#99504a' : '#81778a'
  c.fill(shape)
  c.clip(shape)
  c.fillStyle = heat === 2 ? '#ffb137' : heat ? '#ff9651' : '#dfd9cf'
  c.fill(small ? bankFace : face)
  c.restore()
  c.strokeStyle = ink
  c.lineWidth = 1.65
  c.stroke(shape)
  c.lineWidth = 1.15
  c.stroke(small ? bankFolds : folds)
}

function explosion(c: CanvasRenderingContext2D, ms: number) {
  // Animate on twos, with a much shorter initial impact drawing.
  const t = Math.floor(ms / 50) * 50
  if (ms < 155) {
    c.save()
    c.rotate(ms < 65 ? -.15 : .08)
    const s = ms < 65 ? .68 : 1.14
    c.scale(s, s)
    c.fillStyle = '#ff7332'
    c.strokeStyle = ink
    c.lineWidth = 2
    c.fill(flame)
    c.stroke(flame)
    c.fillStyle = '#fffad4'
    c.fill(core)
    c.restore()
  }
  if (ms >= 105 && t < 450) {
    c.save()
    const swell = 1 - (1 - clamp((t - 80) / 280)) ** 3
    c.translate(0, 5 - 4 * swell)
    c.scale(.44 + .67 * swell, .5 + .55 * swell)
    billow(c, false, t < 250 ? 2 : t < 350 ? 1 : 0)
    if (t < 350) {
      const s = t < 200 ? .86 : t < 250 ? .67 : t < 300 ? .47 : .28
      c.scale(s, s)
      c.fillStyle = t < 250 ? '#ffef87' : '#ffae45'
      c.fill(flame)
      c.fillStyle = '#fffce1'
      c.fill(core)
    }
    c.restore()
  }
  if (t >= 350 && t < 850) {
    for (const side of [-1, 1]) {
      const progress = clamp((t - 350 - side * 22) / 450)
      const scale = 1.06 - smooth(progress)
      c.save()
      c.translate(side * (14 + 27 * progress), 4 - 15 * progress ** 2 + side * 2)
      c.rotate(side * progress * 1.3)
      c.scale(side * scale, scale)
      billow(c, true, 0)
      c.restore()
    }
  }
  // One last small, crooked plume curls out of the top point and detaches.
  if (t >= 500) {
    const age = clamp((t - 500) / 550)
    const size = smooth(age * 4) * (1 - smooth((age - .56) / .44))
    c.save()
    c.translate(-1 - 5 * age, -3 - 10 * age ** 3)
    c.scale(1.05 * size, .87 * size)
    c.fillStyle = '#eee6dc'
    c.strokeStyle = ink
    c.lineWidth = 1.4
    const wisp = wisps[Math.min(2, Math.floor(age * 3))]
    c.fill(wisp)
    c.stroke(wisp)
    if (age > .45) {
      c.translate(10 * age, -18)
      c.scale(.52, .52)
      c.fill(ash)
      c.stroke(ash)
    }
    c.restore()
  }
  for (let i = 0; i < 13; i++) {
    const age = clamp((t - 130 - (i * 43) % 205) / 540)
    if (!age || age === 1) continue
    const angle = 2.4 * i
    const r = 11 + (30 + (i * 7) % 21) * (1 - (1 - age) ** 2)
    c.save()
    c.translate(Math.cos(angle) * r, Math.sin(angle) * r * .54 - 10 * age)
    c.rotate(angle + age * 4)
    c.scale(1 - age, 1 - age)
    c.fillStyle = t < 400 ? '#ffe35a' : '#ddd5cd'
    c.strokeStyle = ink
    c.lineWidth = 1.6
    c.fill(ash)
    c.stroke(ash)
    c.restore()
  }
}

// The settings' controls key, stuck behind the star like a wind-up toy's. It shares the text colour,
// so it reads on light and dark tiles.
function mountKey(button: HTMLElement, icon: Element) {
  const ns = 'http://www.w3.org/2000/svg'
  const key = document.createElementNS(ns, 'svg')
  key.setAttribute('viewBox', '0 0 24 24')
  key.setAttribute('fill', 'none')
  key.setAttribute('aria-hidden', 'true')
  const [, grip] = ['#controls-shaft', '#controls-grip'].map(href => {
    const part = document.createElementNS(ns, 'use')
    part.setAttribute('href', href)
    key.append(part)
    return part
  })
  grip.style.transformOrigin = gripOrigin
  const tile = button.getBoundingClientRect()
  const star = starBounds(icon)
  const unit = star.width / 24
  // The shaft's lower tip sits just up and right of the star's centre, under the star.
  const tipX = star.left - tile.left + star.width * .62
  const tipY = star.top - tile.top + star.height * .42
  key.style.cssText = `position:absolute;left:${tipX - 5.39 * unit}px;top:${tipY - 18.68 * unit}px;`
    + `width:${star.width}px;height:${star.width}px;overflow:visible;z-index:-1;pointer-events:none`
  return { key, grip, unit }
}

// A wind-up key, an absurd cel-shaded explosion and an awkward pause before the star lights.
export function nichijou(button: HTMLElement, icon: Element, lighting: boolean) {
  const { key, grip, unit } = mountKey(button, icon)
  const shake = button.animate(Array.from({ length: 9 }, (_, i) => {
    const k = 1 - i / 8
    return { translate: i % 8 ? `${(i % 2 ? 1 : -1) * 2.4 * k}px ${(i % 3 - 1) * 1.6 * k}px` : '0 0' }
  }), { duration: 360, delay: blast })
  const scene = tileScene(button, icon, puffGone + 20, (_, { w, h, x, y }) => {
    const size = Math.min(w, h)
    button.append(key)
    // The key slides out from behind the star along its shaft, overshoots a little and settles.
    const along = (k: number) => `translate(${k * unit}px, ${-k * unit}px)`
    key.animate([
      { transform: `${along(-6)} scale(.7)`, opacity: 0 },
      { transform: `${along(.7)} scale(1.04)`, opacity: 1, offset: .65 },
      { transform: 'none', opacity: 1 }
    ], { duration: entrance, easing: 'ease-out' })
    windKey(grip, winding, entrance)
    // The blast throws the key up and away, still turning.
    const throwKey = key.animate(Array.from({ length: 13 }, (_, i) => {
      const t = i / 12
      return { transform: `translate(${size * 1.1 * t}px, ${-size * 1.4 * t + size * 2.4 * t * t}px) rotate(${t * 520}deg)`,
        opacity: Math.min(1, (1 - t) * 4) }
    }), { delay: blast, duration: 700 })
    throwKey.finished.then(() => key.remove(), () => key.remove())
    return (ctx, ms) => {
      ctx.clearRect(0, 0, w, h)
      const boom = ms - blast

      const gather = clamp((ms - blast + 140) / 140)
      if (boom < 0 && gather > 0) {
        ctx.fillStyle = '#fffbe8'
        ctx.strokeStyle = ink
        ctx.lineWidth = 1.2
        ctx.save()
        ctx.translate(x, y)
        ctx.rotate(gather * 2)
        ctx.beginPath()
        for (let k = 0; k < 8; k++) {
          const r = size * (k % 2 ? .03 : .15 * gather * gather)
          ctx.lineTo(Math.cos(k * tau / 8) * r, Math.sin(k * tau / 8) * r)
        }
        ctx.closePath()
        ctx.fill()
        ctx.stroke()
        ctx.restore()
      }
      if (boom < 0) return

      if (lighting && boom < 55) {
        ctx.fillStyle = '#fff5ca'
        ctx.fillRect(0, 0, w, h)
      }
      ctx.save()
      ctx.translate(x, y)
      ctx.scale(size / 76, size / 76)
      ctx.lineJoin = ctx.lineCap = 'round'
      explosion(ctx, boom)
      ctx.restore()
    }
  })
  scene?.finished.catch(() => {
    shake.cancel()
    key.remove()
  })
}
