import { clamp, tileScene } from './tileScene'

const tau = Math.PI * 2
export const blast = 260

// Fire cools from white through orange to smoke as it ages.
const heat = [[255, 250, 220], [255, 196, 80], [242, 96, 48], [150, 70, 70], [96, 86, 92]]
function ember(t: number, alpha: number) {
  const u = clamp(t) * (heat.length - 1)
  const i = Math.min(heat.length - 2, Math.floor(u))
  const [a, b] = [heat[i], heat[i + 1]]
  const mix = (k: number) => Math.round(a[k] + (b[k] - a[k]) * (u - i))
  return `rgba(${mix(0)},${mix(1)},${mix(2)},${alpha})`
}

// No scene, only an oversized blast over the button that lights the star as it goes off.
export function nichijou(button: HTMLElement, icon: Element, lighting: boolean) {
  button.animate(Array.from({ length: 9 }, (_, i) => {
    const k = 1 - i / 8
    return { translate: i % 8 ? `${(i % 2 ? 1 : -1) * 2.4 * k}px ${(i % 3 - 1) * 1.6 * k}px` : '0 0' }
  }), { duration: 360, delay: blast })
  tileScene(button, icon, 1300, (_, { w, h, x, y }) => {
    const size = Math.min(w, h)
    const puffs = Array.from({ length: 18 }, (_, i) => ({
      a: i * 2.4, reach: .55 + .45 * ((i * .618) % 1), r: .14 + .07 * ((i * .37) % 1), lag: (i * 29) % 90
    }))
    const sparks = Array.from({ length: 30 }, (_, i) => ({
      a: i * 2.4 + .3, speed: .8 + .9 * ((i * .41) % 1), hue: i % 3
    }))

    return (ctx, ms) => {
      ctx.clearRect(0, 0, w, h)
      const boom = ms - blast

      // A glint gathers on the star before it goes off.
      if (boom < 0) {
        const t = clamp(ms / blast)
        ctx.fillStyle = '#fffbe8'
        ctx.save()
        ctx.translate(x, y)
        ctx.rotate(t * 2)
        ctx.beginPath()
        for (let k = 0; k < 8; k++) {
          const r = size * (k % 2 ? .03 : .16 * t * t)
          ctx.lineTo(Math.cos(k * tau / 8) * r, Math.sin(k * tau / 8) * r)
        }
        ctx.fill()
        ctx.restore()
        for (let k = 0; k < 10; k++) {
          const r = size * (.5 - .45 * t) * (.7 + .3 * ((k * .618) % 1))
          ctx.globalAlpha = t
          ctx.fillRect(x + Math.cos(k * 2.4) * r, y + Math.sin(k * 2.4) * r, 1.4, 1.4)
        }
        ctx.globalAlpha = 1
        return
      }

      if (lighting) {
        const glow = clamp(boom / 600)
        ctx.globalAlpha = .7 * (1 - glow) ** 2
        const light = ctx.createRadialGradient(x, y, 0, x, y, Math.hypot(w, h) * .7)
        light.addColorStop(0, '#ffe3a0')
        light.addColorStop(1, '#ff8a3c00')
        ctx.fillStyle = light
        ctx.fillRect(0, 0, w, h)
      }

      // The shockwave runs off the tile.
      const ring = clamp(boom / 380)
      if (ring < 1) {
        ctx.globalAlpha = 1 - ring
        ctx.strokeStyle = '#fff6dc'
        ctx.lineWidth = 4 * (1 - ring) + .5
        ctx.beginPath()
        ctx.arc(x, y, Math.hypot(w, h) * .8 * (1 - (1 - ring) ** 2), 0, tau)
        ctx.stroke()
      }

      // The fireball rolls outwards and up, cooling into smoke that leaves the star clear.
      for (const layer of [0, 1]) for (const p of puffs) {
        const t = clamp((boom - p.lag) / 900)
        if (t <= 0 || t >= 1) continue
        const out = 1 - (1 - t) ** 3
        const r = size * (.08 + .32 * p.reach * out)
        const px = x + Math.cos(p.a) * r * 1.3
        const py = y + Math.sin(p.a) * r - size * .22 * t * t
        ctx.globalAlpha = (1 - t) ** 1.4
        ctx.fillStyle = ember(t * 1.25 + (layer ? 0 : .25), layer ? .95 : .7)
        ctx.beginPath()
        ctx.arc(px + (layer ? 0 : 1.5), py + (layer ? 0 : 1.5),
          size * p.r * (.6 + .9 * out) * (layer ? .82 : 1), 0, tau)
        ctx.fill()
      }

      ctx.lineCap = 'round'
      for (const s of sparks) {
        const t = clamp(boom / (520 + s.speed * 220))
        if (t >= 1) continue
        const v = size * .8 * s.speed
        const head = (k: number) => [x + Math.cos(s.a) * v * k, y + Math.sin(s.a) * v * k * .8 + size * .5 * k * k] as const
        const out = 1 - (1 - t) ** 2
        ctx.globalAlpha = 1 - t
        ctx.strokeStyle = ['#fff3c4', '#ffb347', '#ff6a3d'][s.hue]
        ctx.lineWidth = 1.6 * (1 - t) + .4
        ctx.beginPath()
        ctx.moveTo(...head(Math.max(0, out - .12)))
        ctx.lineTo(...head(out))
        ctx.stroke()
      }

      const core = clamp(boom / 220)
      if (core < 1) {
        ctx.globalAlpha = (1 - core) ** 1.5
        const flash = ctx.createRadialGradient(x, y, 0, x, y, size * (.2 + .35 * core))
        flash.addColorStop(0, '#fff')
        flash.addColorStop(.5, '#fffbe6')
        flash.addColorStop(1, '#ffe3a000')
        ctx.fillStyle = flash
        ctx.fillRect(0, 0, w, h)
      }
      ctx.globalAlpha = 1
    }
  })
}
