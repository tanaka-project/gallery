import { clamp, starShape, tileScene } from './tileScene'

const tau = Math.PI * 2
const smooth = (n: number) => clamp(n) ** 2 * (3 - 2 * clamp(n))

// Distance from a star's centre to its edge at angle `a` (0 points up), with the outer points at 1.
function reach(a: number, inner: number) {
  const step = Math.PI * 2 / 5
  const turn = ((a % step) + step) % step
  const side = Math.min(turn, step - turn)
  const nx = inner * Math.cos(step / 2), ny = inner * Math.sin(step / 2)
  return ny / (Math.cos(side) * ny - Math.sin(side) * (nx - 1))
}

// A camouflaged star glides in through the rain. It shows only by bending the rain and grid behind
// it, then settles onto the icon and drops its camouflage in a glitch.
export function thermoptic(button: HTMLElement, icon: Element, lighting: boolean) {
  tileScene(button, icon, 1880, (c, { w, h, x, y }) => {
    const size = Math.min(w, h)
    const star = starShape(icon)
    const night = c.createLinearGradient(0, 0, 0, h)
    night.addColorStop(0, '#02121a')
    night.addColorStop(.6, '#0a2b36')
    night.addColorStop(1, '#0f4245')
    const cell = size * .13
    const hexes: [number, number][] = []
    for (let col = -1; col * cell * 1.5 < w + cell; col++)
      for (let row = -1; row * cell * Math.sqrt(3) < h + cell; row++)
        hexes.push([col * cell * 1.5, (row + (col % 2 ? .5 : 0)) * cell * Math.sqrt(3)])

    return (ctx, ms) => {
      const fade = smooth(ms / 260) * smooth((1820 - ms) / 380)
      const walk = smooth((ms - 220) / 950)
      const shrink = smooth((ms - 1080) / 300)
      const decloak = smooth((ms - 1300) / 220)
      const strength = smooth((ms - 160) / 260) * (1 - decloak)
      const cx = -size * .5 + (x + size * .5) * walk
      const cy = y + Math.sin(ms / 140) * 1.2 * (1 - shrink)
      const radius = size * .46 + (star.outer * star.unit - size * .46) * shrink
      const turn = -1.1 * (1 - walk)

      // Lens refraction: points inside the star are pushed out from its centre.
      function bend(px: number, py: number): [number, number] {
        if (!strength) return [px, py]
        const dx = px - cx, dy = py - cy
        const edge = radius * reach(Math.atan2(dy, dx) + Math.PI / 2 - turn, star.inner)
        const d = 1 - (dx * dx + dy * dy) / (edge * edge)
        if (d <= 0) return [px, py]
        return [px + dx * .45 * d * strength, py + dy * .45 * d * strength]
      }
      function segment(ax: number, ay: number, bx: number, by: number, steps: number) {
        ctx.moveTo(...bend(ax, ay))
        for (let s = 1; s <= steps; s++)
          ctx.lineTo(...bend(ax + (bx - ax) * s / steps, ay + (by - ay) * s / steps))
      }

      ctx.clearRect(0, 0, w, h)
      ctx.globalAlpha = fade
      ctx.fillStyle = night
      ctx.fillRect(0, 0, w, h)
      ctx.strokeStyle = '#4fe0c81f'
      ctx.lineWidth = 1
      ctx.beginPath()
      for (const [hx, hy] of hexes) for (let k = 0; k < 3; k++) {
        const a0 = k * tau / 6, a1 = (k + 1) * tau / 6
        segment(hx + cell * Math.cos(a0), hy + cell * Math.sin(a0),
          hx + cell * Math.cos(a1), hy + cell * Math.sin(a1), 3)
      }
      ctx.stroke()

      ctx.lineCap = 'round'
      for (let k = 0; k < 46; k++) {
        const speed = .2 + (k % 5) * .035
        const length = 5 + k % 4 * 2
        const sy = ((k * .37) % 1 * (h + 20) + ms * speed) % (h + 20) - 10
        const sx = w * ((k * .618) % 1) - sy * .2
        const near = Math.hypot(sx - cx, sy - cy) / radius
        ctx.strokeStyle = near < .8 && strength > .2 ? '#bdfcf2cc' : '#8fd3e055'
        ctx.lineWidth = k % 3 ? .8 : 1.1
        ctx.beginPath()
        segment(sx, sy, sx - length * .2, sy + length, 3)
        ctx.stroke()
      }

      // The outline shows as a faint chromatic split.
      if (strength > 0) {
        const flicker = .55 + .45 * Math.sin(ms / 23) * Math.sin(ms / 61)
        for (const [color, shift] of [['#3ff6ff', -1], ['#ff4fd8', 1]] as const) {
          ctx.globalAlpha = fade * strength * .45 * flicker
          ctx.strokeStyle = color
          ctx.save()
          ctx.translate(cx + shift, cy)
          ctx.rotate(turn)
          ctx.scale(radius / star.outer, radius / star.outer)
          ctx.lineWidth = star.outer / radius
          ctx.lineJoin = 'round'
          ctx.stroke(star.path)
          ctx.restore()
        }
      }

      const glitch = clamp((ms - 1240) / 300)
      if (glitch > 0 && glitch < 1) {
        const g = Math.sin(Math.PI * glitch)
        for (let b = 0; b < 6; b++) {
          const shift = Math.sin(ms * .09 + b * 3) * size * .18 * g
          ctx.globalAlpha = fade * .4 * g
          ctx.fillStyle = b % 2 ? '#3ff6ff' : '#ff4fd8'
          ctx.fillRect(x - size * .22 + shift, y - size * .3 + b * size * .11, size * .44, size * .045)
        }
      }

      // A ripple of lit cells spreads from the star once the camouflage drops.
      const wave = smooth((ms - 1320) / 400) * size * 1.4
      if (wave > 0) {
        ctx.lineWidth = 1.2
        for (const [hx, hy] of hexes) {
          const lag = wave - Math.hypot(hx - x, hy - y)
          if (lag < 0 || lag > cell * 2.4) continue
          ctx.globalAlpha = fade * (1 - lag / (cell * 2.4))
          ctx.fillStyle = '#4fe0c833'
          ctx.strokeStyle = '#8ffbe6'
          ctx.beginPath()
          for (let k = 0; k < 6; k++)
            ctx.lineTo(hx + cell * .86 * Math.cos(k * tau / 6), hy + cell * .86 * Math.sin(k * tau / 6))
          ctx.closePath()
          ctx.fill()
          ctx.stroke()
        }
      }
      if (lighting && decloak > 0) {
        ctx.globalAlpha = fade * .7 * Math.sin(Math.PI * clamp((ms - 1300) / 450))
        const glow = ctx.createRadialGradient(x, y, 0, x, y, size * .5)
        glow.addColorStop(0, '#d9fff8')
        glow.addColorStop(1, '#4fe0c800')
        ctx.fillStyle = glow
        ctx.fillRect(0, 0, w, h)
      }
      ctx.globalAlpha = 1
    }
  })
}
