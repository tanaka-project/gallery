import { clamp, tileScene } from './tileScene'

const tau = Math.PI * 2
const smooth = (n: number) => clamp(n) ** 2 * (3 - 2 * clamp(n))

const blast = 560

// Fire cools from white through orange to smoke as it ages.
const heat = [[255, 246, 196], [255, 176, 64], [222, 86, 52], [120, 102, 104]]
function ember(t: number, alpha: number) {
  const u = clamp(t) * (heat.length - 1)
  const i = Math.min(heat.length - 2, Math.floor(u))
  const [a, b] = [heat[i], heat[i + 1]]
  const mix = (k: number) => Math.round(a[k] + (b[k] - a[k]) * (u - i))
  return `rgba(${mix(0)},${mix(1)},${mix(2)},${alpha})`
}

// A quiet sky, a polite sparkle, then a disproportionate mushroom cloud for one favorite.
export function nichijou(button: HTMLElement, icon: Element, lighting: boolean) {
  tileScene(button, icon, 2050, (c, { w, h, x, y }) => {
    const size = Math.min(w, h)
    const sky = c.createLinearGradient(0, 0, 0, h)
    sky.addColorStop(0, '#9fd8ff')
    sky.addColorStop(1, '#eef9ff')
    const ground = h * .9
    const top = Math.max(size * .24, y - h * .36)
    const puffs = Array.from({ length: 15 }, (_, i) => ({
      a: i * 2.4, r: .45 + .25 * Math.sin(i * 1.7), lag: (i * 53) % 170
    }))

    return (ctx, ms) => {
      const fade = smooth(ms / 240) * smooth((1980 - ms) / 470)
      const boom = ms - blast
      const shake = boom > 0 ? size * .07 * Math.max(0, 1 - boom / 650) : 0
      const settle = 1 - smooth((ms - 1320) / 440)
      ctx.clearRect(0, 0, w, h)
      ctx.save()
      ctx.globalAlpha = fade
      ctx.translate(shake * Math.sin(ms * .9), shake * Math.cos(ms * 1.3))
      ctx.fillStyle = sky
      ctx.fillRect(-size, -size, w + size * 2, h + size * 2)
      ctx.fillStyle = '#9fd48a'
      ctx.fillRect(-size, ground, w + size * 2, h)
      ctx.fillStyle = '#ffffffd0'
      for (let i = 0; i < 2; i++) {
        const cloudX = (w * (.2 + i * .55) + ms * .006) % (w + size * .6) - size * .3
        const cloudY = h * (.18 + i * .1)
        for (let k = 0; k < 3; k++) {
          ctx.beginPath()
          ctx.arc(cloudX + k * size * .07, cloudY - (k % 2) * size * .03, size * (.06 + (k % 2) * .02), 0, tau)
          ctx.fill()
        }
      }

      // The polite part.
      const polite = clamp((ms - 220) / 260)
      if (polite > 0 && polite < 1) {
        ctx.strokeStyle = '#ffffff'
        ctx.lineWidth = 1.2
        for (let k = 0; k < 4; k++) {
          const a = k * tau / 4 + .4
          ctx.beginPath()
          ctx.moveTo(x + Math.cos(a) * size * .12 * polite, y + Math.sin(a) * size * .12 * polite)
          ctx.lineTo(x + Math.cos(a) * size * .18 * polite, y + Math.sin(a) * size * .18 * polite)
          ctx.stroke()
        }
      }

      if (boom > 0) {
        const rise = 1 - (1 - clamp(boom / 900)) ** 2
        const capY = y + (top - y) * rise
        const grow = 1 - (1 - clamp(boom / 520)) ** 3
        const capR = size * .24 * grow
        const cool = clamp(boom / 1300)
        ctx.globalAlpha = fade * settle

        ctx.fillStyle = ember(cool * .9 + .15, .95)
        for (let k = 0; k < 9; k++) {
          const t = k / 8
          const sy = capY + (ground - capY) * t
          ctx.beginPath()
          ctx.arc(x + Math.sin(k * 2 + boom * .004) * size * .015, sy,
            size * (.06 + .03 * t) * Math.min(1, grow * 1.4), 0, tau)
          ctx.fill()
        }
        const skirt = size * (.2 + .55 * smooth(boom / 800))
        for (let k = -3; k <= 3; k++) {
          ctx.fillStyle = ember(cool + .2, .9)
          ctx.beginPath()
          ctx.ellipse(x + k / 3 * skirt, ground, size * .1 * grow, size * .06 * grow, 0, 0, tau)
          ctx.fill()
        }
        // The cap: a darker shadow layer under a hotter core layer.
        for (const [layer, dx, dy, hot] of [[0, 1.5, 1.5, .25], [1, 0, 0, 0]] as const) {
          for (const p of puffs) {
            const t = clamp((boom - p.lag) / 400)
            ctx.fillStyle = ember(cool + hot + (layer ? 0 : .1), layer ? .95 : .9)
            ctx.beginPath()
            ctx.arc(x + Math.cos(p.a) * capR * 1.35 * t + dx, capY + Math.sin(p.a) * capR * .5 * t + dy,
              capR * p.r * (layer ? .9 : 1), 0, tau)
            ctx.fill()
          }
        }
        ctx.strokeStyle = ember(cool + .3, .8)
        ctx.lineWidth = size * .035
        ctx.beginPath()
        ctx.ellipse(x, capY + capR * .9, capR * 1.5, capR * .3, 0, 0, tau)
        ctx.stroke()

        // Manga impact lines and a white shockwave during the first instant.
        const impact = clamp(boom / 300)
        if (impact < 1) {
          ctx.globalAlpha = fade * (1 - impact)
          ctx.fillStyle = '#1b1b2a'
          for (let k = 0; k < 26; k++) {
            const a = k * tau / 26 + (k % 3) * .05
            const r0 = size * (.35 + (k % 4) * .08), r1 = Math.hypot(w, h)
            ctx.beginPath()
            ctx.moveTo(x + Math.cos(a) * r0, y + Math.sin(a) * r0)
            ctx.lineTo(x + Math.cos(a + .03) * r1, y + Math.sin(a + .03) * r1)
            ctx.lineTo(x + Math.cos(a - .03) * r1, y + Math.sin(a - .03) * r1)
            ctx.fill()
          }
        }
        const ring = clamp(boom / 420)
        if (ring < 1) {
          ctx.globalAlpha = fade * (1 - ring)
          ctx.strokeStyle = '#fff'
          ctx.lineWidth = 3 * (1 - ring) + .5
          ctx.beginPath()
          ctx.ellipse(x, y, Math.hypot(w, h) * ring, Math.hypot(w, h) * ring * .6, 0, 0, tau)
          ctx.stroke()
        }
        ctx.fillStyle = '#4a3b3b'
        for (let k = 0; k < 14; k++) {
          const t = clamp(boom / 900)
          const a = k * 2.4
          const v = size * (.6 + (k % 4) * .25)
          ctx.globalAlpha = fade * (1 - t)
          ctx.fillRect(x + Math.cos(a) * v * t, y + Math.sin(a) * v * t * .7 + size * .9 * t * t, 1.6, 1.6)
        }
      }
      ctx.restore()

      const flash = clamp(boom / 260)
      if (boom > 0 && flash < 1) {
        ctx.globalAlpha = fade * (lighting ? 1 : .6) * (1 - flash) ** 2
        ctx.fillStyle = '#fffdf2'
        ctx.fillRect(0, 0, w, h)
      }
      ctx.globalAlpha = 1
    }
  })
}
