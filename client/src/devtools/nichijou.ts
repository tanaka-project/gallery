import { clamp, starShape, tileScene } from './tileScene'

const tau = Math.PI * 2
const smooth = (n: number) => clamp(n) ** 2 * (3 - 2 * clamp(n))

// Wind the key, blow up, leave a small cloud, wait, then light the star.
export const blast = 980
export const lit = 2380
const turns = [100, 330, 560]
const puffOut = 1950, puffGone = 2060

const ink = '#4a3236'
// Cel colours step from fire to heat to smoke instead of blending.
const stages = [['#ffd75e', '#fff4b8'], ['#ff9b54', '#ffc98a'], ['#bdb6cc', '#e6e2f0']] as const

function windKey(c: CanvasRenderingContext2D, length: number, twist: number) {
  const bow = length * .34
  const squeeze = Math.cos(twist)
  c.lineWidth = 1.3
  c.strokeStyle = ink
  c.fillStyle = '#e9e4dc'
  c.beginPath()
  c.rect(0, -length * .045, length, length * .09)
  c.fill()
  c.stroke()
  c.save()
  c.translate(length + bow * .45, 0)
  c.scale(1, squeeze || .001)
  for (const side of [-1, 1]) {
    c.beginPath()
    c.ellipse(bow * .2, side * bow * .72, bow * .62, bow * .72, 0, 0, tau)
    c.fill()
    c.lineWidth = 1.3 / Math.max(.25, Math.abs(squeeze))
    c.stroke()
  }
  c.beginPath()
  c.arc(0, 0, bow * .36, 0, tau)
  c.fill()
  c.stroke()
  c.restore()
}

function circle(c: CanvasRenderingContext2D, x: number, y: number, r: number) {
  c.beginPath()
  c.arc(x, y, Math.max(0, r), 0, tau)
}

// Outlines first, so overlapping puffs merge into one silhouette, then flat fills and clipped highlights.
function cloud(c: CanvasRenderingContext2D, puffs: { x: number, y: number, r: number, stage: number }[]) {
  c.fillStyle = ink
  for (const p of puffs) {
    circle(c, p.x, p.y, p.r + 1.4)
    c.fill()
  }
  for (const p of puffs) {
    c.fillStyle = stages[p.stage][0]
    circle(c, p.x, p.y, p.r)
    c.fill()
  }
  for (const p of puffs) {
    c.save()
    circle(c, p.x, p.y, p.r)
    c.clip()
    c.fillStyle = stages[p.stage][1]
    circle(c, p.x - p.r * .3, p.y - p.r * .3, p.r * .62)
    c.fill()
    c.restore()
  }
}

// A wind-up key, an absurd cel-shaded explosion and an awkward pause before the star lights.
export function nichijou(button: HTMLElement, icon: Element, lighting: boolean) {
  button.animate(Array.from({ length: 9 }, (_, i) => {
    const k = 1 - i / 8
    return { translate: i % 8 ? `${(i % 2 ? 1 : -1) * 2.4 * k}px ${(i % 3 - 1) * 1.6 * k}px` : '0 0' }
  }), { duration: 360, delay: blast })
  tileScene(button, icon, puffGone + 20, (_, { w, h, x, y }) => {
    const size = Math.min(w, h)
    const star = starShape(icon)
    const edge = star.outer * star.unit
    const keyAngle = -.75
    const puffs = Array.from({ length: 18 }, (_, i) => ({
      a: i * 2.4, reach: .55 + .45 * ((i * .618) % 1), r: .13 + .07 * ((i * .37) % 1), lag: (i * 29) % 90
    }))
    const sparks = Array.from({ length: 10 }, (_, i) => ({ a: i * 2.4 + .3, speed: .9 + .8 * ((i * .41) % 1) }))
    const rest = [[-.09, .02], [.09, .03], [0, -.05]] as const

    return (ctx, ms) => {
      ctx.clearRect(0, 0, w, h)
      const boom = ms - blast

      // The key turns half a revolution three times, with a still beat after each turn.
      const twist = turns.reduce((sum, start) => sum + smooth((ms - start) / 150) * Math.PI, 0)
      const fly = clamp(boom / 700)
      if (fly < 1) {
        ctx.save()
        ctx.translate(x + Math.cos(keyAngle) * edge * .4 + size * 1.1 * fly,
          y + Math.sin(keyAngle) * edge * .4 - size * 1.6 * fly + size * 2.6 * fly * fly)
        ctx.rotate(keyAngle + fly * 9)
        windKey(ctx, edge * .95, twist)
        ctx.restore()
      }

      const gather = clamp((ms - 840) / (blast - 840))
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

      if (boom < 90) {
        ctx.globalAlpha = lighting ? .85 : .45
        ctx.fillStyle = '#fffdf2'
        ctx.fillRect(0, 0, w, h)
        ctx.globalAlpha = 1
      }

      const ring = clamp(boom / 320)
      if (ring < 1) {
        const r = Math.hypot(w, h) * .8 * (1 - (1 - ring) ** 2)
        ctx.lineWidth = 5 * (1 - ring) + 2
        ctx.strokeStyle = ink
        circle(ctx, x, y, r)
        ctx.stroke()
        ctx.lineWidth -= 2
        ctx.strokeStyle = '#fff'
        ctx.stroke()
      }

      const shapes: Parameters<typeof cloud>[1] = []
      for (const p of puffs) {
        const age = boom - p.lag
        if (age <= 0) continue
        const out = 1 - (1 - clamp(age / 650)) ** 3
        const fall = smooth((age - 430) / 330)
        if (fall >= 1) continue
        const reach = size * (.08 + .36 * p.reach * out)
        shapes.push({
          x: x + Math.cos(p.a) * reach * 1.3,
          y: y + Math.sin(p.a) * reach - size * .18 * out * out,
          r: size * p.r * (.6 + .9 * out) * (1 - fall),
          stage: age < 130 ? 0 : age < 320 ? 1 : 2
        })
      }
      // The leftover cloud settles over the star, sits there, then pops.
      const settle = smooth((boom - 280) / 200)
      const pop = clamp((ms - puffOut) / (puffGone - puffOut))
      if (settle > 0) for (const [dx, dy] of rest) shapes.push({
        x: x + dx * size, y: y + dy * size,
        r: size * .11 * settle * (1 + .15 * Math.sin(Math.PI * pop)) * (1 - pop ** 2),
        stage: 2
      })
      cloud(ctx, shapes)

      for (const s of sparks) {
        const t = clamp(boom / (420 + s.speed * 200))
        if (t >= 1) continue
        const v = size * .85 * s.speed * (1 - (1 - t) ** 2)
        ctx.save()
        ctx.translate(x + Math.cos(s.a) * v, y + Math.sin(s.a) * v * .8 + size * .4 * t * t)
        ctx.rotate(t * 5)
        ctx.beginPath()
        for (let k = 0; k < 8; k++) {
          const r = size * .05 * (1 - t) * (k % 2 ? .35 : 1)
          ctx.lineTo(Math.cos(k * tau / 8) * r, Math.sin(k * tau / 8) * r)
        }
        ctx.closePath()
        ctx.fillStyle = '#ffe27a'
        ctx.strokeStyle = ink
        ctx.lineWidth = 1.1
        ctx.fill()
        ctx.stroke()
        ctx.restore()
      }

      const core = clamp(boom / 200)
      if (core < 1) {
        circle(ctx, x, y, size * .3 * Math.sin(Math.PI * core) + 1.4)
        ctx.fillStyle = ink
        ctx.fill()
        circle(ctx, x, y, size * .3 * Math.sin(Math.PI * core))
        ctx.fillStyle = '#fffdf2'
        ctx.fill()
      }
    }
  })
}
