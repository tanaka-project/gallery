import { clamp, starShape, tileScene } from './tileScene'

const tau = Math.PI * 2
const smooth = (n: number) => clamp(n) ** 2 * (3 - 2 * clamp(n))

const stop = 560, frozen = 900, resume = 1320, hit = 1540
const step = Math.PI * 2 / 5
const spin = .014

function knife(c: CanvasRenderingContext2D, length: number) {
  c.scale(length, length)
  c.fillStyle = '#f2f5fa'
  c.beginPath()
  c.moveTo(0, 0)
  c.lineTo(-.62, -.1)
  c.lineTo(-.62, .07)
  c.closePath()
  c.fill()
  c.fillStyle = '#d6a92a'
  c.fillRect(-.67, -.15, .05, .3)
  c.fillStyle = '#3b2340'
  c.fillRect(-1, -.055, .33, .11)
}

// A large copy of the star spins like a second hand. The inverted dome freezes it mid-turn with its
// afterimages, and when time resumes it snaps down into the icon together with the knives.
export function timeStop(button: HTMLElement, icon: Element, lighting: boolean) {
  tileScene(button, icon, 1950, (c, { w, h, x, y }) => {
    const size = Math.min(w, h)
    const radius = size * .4
    const reach = Math.hypot(Math.max(x, w - x), Math.max(y, h - y))
    const world = c.createLinearGradient(0, 0, w * .3, h)
    world.addColorStop(0, '#ffd84a')
    world.addColorStop(.55, '#ff7f3f')
    world.addColorStop(1, '#8e2fc4')
    const knives = Array.from({ length: 8 }, (_, i) => i * tau / 8 + .2)
    const star = starShape(icon)
    const big = size * .42 / star.outer
    const held = stop * spin
    const settle = held + (step - held % step) + step * 2

    return (ctx, ms) => {
      const fade = smooth(ms / 260) * smooth((1900 - ms) / 360)
      ctx.clearRect(0, 0, w, h)
      ctx.globalAlpha = fade
      ctx.fillStyle = world
      ctx.fillRect(0, 0, w, h)
      for (let i = 0; i < 9; i++) {
        ctx.fillStyle = '#ffffff22'
        const band = (i * .618 + Math.min(ms, stop) * .0004 + Math.max(0, ms - resume) * .0004) % 1
        ctx.fillRect(0, h * band, w, 1 + i % 3)
      }

      const land = clamp((ms - resume) / (hit - resume))
      const angle = ms < resume ? Math.min(ms, stop) * spin : held + (settle - held) * (1 - (1 - land) ** 3)
      const scale = big + (star.unit - big) * land ** 2
      for (let j = 5; j >= 0; j--) {
        ctx.save()
        ctx.globalAlpha = fade * (j ? .4 * (1 - j / 6) * (1 - land) : 1)
        ctx.translate(x, y)
        ctx.rotate(angle - j * .22)
        ctx.scale(scale, scale)
        ctx.lineWidth = 2 / scale
        ctx.lineJoin = 'round'
        ctx.strokeStyle = '#3a1450'
        if (!j) {
          ctx.fillStyle = '#fff3c455'
          ctx.fill(star.path)
        }
        ctx.stroke(star.path)
        ctx.restore()
      }
      ctx.globalAlpha = fade

      // The dome opens after a short gathering pulse and closes faster than it opened.
      const open = 1 - (1 - smooth((ms - stop) / (frozen - stop))) ** 2
      const close = smooth((ms - resume) / (hit - resume - 60)) ** 2
      const dome = reach * 1.05 * open * (1 - close)
      if (ms > stop - 180 && ms < stop) {
        ctx.fillStyle = '#3a1450'
        ctx.beginPath()
        ctx.arc(x, y, 1 + 3 * Math.sin(Math.PI * (ms - stop + 180) / 180), 0, tau)
        ctx.fill()
      }
      if (dome > 0) {
        ctx.globalCompositeOperation = 'difference'
        ctx.fillStyle = '#fff'
        ctx.beginPath()
        ctx.arc(x, y, dome, 0, tau)
        ctx.fill()
        ctx.globalCompositeOperation = 'source-over'
        ctx.globalAlpha = fade * .8
        ctx.strokeStyle = '#b8ffcf'
        ctx.lineWidth = 2
        ctx.stroke()
        ctx.globalAlpha = fade
      }

      // Thrown just after the stop, the knives slow to a halt in the air.
      const thrown = 1 - (1 - clamp((ms - stop - 80) / 300)) ** 3
      const strike = clamp((ms - resume) / (hit - resume)) ** 2
      if (thrown > 0 && strike < 1) knives.forEach((a, i) => {
        const far = radius * (1.25 + .12 * (i % 2))
        const r = (far + radius * 2.2 * (1 - thrown)) * (1 - strike)
        ctx.save()
        ctx.globalAlpha = fade * Math.min(1, thrown * 3)
        ctx.translate(x + Math.cos(a) * r, y + Math.sin(a) * r)
        ctx.rotate(a + Math.PI)
        knife(ctx, size * .2)
        ctx.restore()
      })

      const burst = clamp((ms - hit) / 380)
      if (!burst) return
      if (lighting) {
        ctx.globalAlpha = .75 * Math.sin(Math.PI * Math.min(1, burst * 3))
        const flash = ctx.createRadialGradient(x, y, 0, x, y, size * (.25 + burst))
        flash.addColorStop(0, '#fff')
        flash.addColorStop(1, '#fff0')
        ctx.fillStyle = flash
        ctx.fillRect(0, 0, w, h)
      }
      ctx.globalAlpha = fade * (1 - burst)
      ctx.strokeStyle = '#fff'
      ctx.lineWidth = 1.2
      for (let i = 0; i < 16; i++) {
        const a = i * tau / 16
        const r0 = size * (.12 + .3 * burst), r1 = r0 + size * .1 * (1 - burst)
        ctx.beginPath()
        ctx.moveTo(x + Math.cos(a) * r0, y + Math.sin(a) * r0)
        ctx.lineTo(x + Math.cos(a) * r1, y + Math.sin(a) * r1)
        ctx.stroke()
      }
    }
  })
}
