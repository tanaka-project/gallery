import { clamp, sceneStar, tileScene } from './tileScene'
import { heartPath } from './zing'

export const touchdown = 1940
const hit = 900
const splash = touchdown + 280
const ease = (n: number) => clamp(n) ** 2 * (3 - 2 * clamp(n))
const tau = 2 * Math.PI

export function keijo(button: HTMLElement, icon: Element) {
  tileScene(button, icon, 3080, (c, { w, h, x, y }) => {
    const star = sceneStar(button, icon, c)
    const heart = new Path2D(heartPath)
    const water = c.createLinearGradient(0, 0, 0, h)
    water.addColorStop(0, '#1255ac')
    water.addColorStop(.55, '#12c4e7')
    water.addColorStop(1, '#0774ce')
    const level = Math.max(y + 17, .61 * h)
    const radius = Math.min(34, w * .35)
    const poolX = x - Math.min(radius + 9, x - 8)
    const drops = Array.from({ length: 42 }, (_, i) => ({
      speed: (.22 + Math.random()) * (i % 2 ? -1 : 1),
      height: 13 + Math.random() * 37, delay: Math.random() * 100
    }))
    function oval(cx: number, cy: number, r: number, depth: number, color: string) {
      c.beginPath()
      c.ellipse(cx, cy, r, depth, 0, 0, tau)
      c.fillStyle = color
      c.fill()
    }
    return (c, ms) => {
      const enter = ease(ms / 360)
      const flip = ease((ms - 330) / 340)
      const wind = clamp((ms - 480) / (hit - 480))
      const strike = ease((ms - hit + 140) / 140)
      const launch = clamp((ms - hit) / 220)
      const fall = clamp((ms - touchdown + 330) / 330)
      const land = clamp((ms - touchdown) / 520)
      const fade = clamp((ms - 2580) / 470)
      c.canvas.style.opacity = String(clamp(ms / 160) * (1 - fade))
      c.fillStyle = water
      c.fillRect(0, 0, w, h)
      for (let i = 0; i < 44; i++) {
        const wave = Math.sin(i + ms / 320)
        oval((i * 43.7 + ms / 90) % (w + 16) - 8, i * 19.3 % h + wave,
          4 + 3 * wave, .75, i % 2 ? '#aefeff80' : '#004fac55')
      }
      const bob = Math.sin(ms / 180) * 1.6
      const kick = Math.sin(launch * Math.PI)
      const sink = Math.sin(land * tau) * (1 - land) * 12
      const deck = level + bob + kick * 7 + sink
      c.save()
      c.translate(x, deck)
      c.rotate(.19 * kick)
      oval(0, 7, radius + 3, 10, '#105aa588')
      oval(0, 4, radius, 10, '#ae2250')
      oval(0, 0, radius, 10, '#fff6db')
      oval(0, 0, radius - 3, 8, '#ff4454')
      oval(0, 0, radius - 8, 6, '#ffbc46')
      c.restore()
      // The wind-up pulls the perspective lines into the point of impact.
      if (wind && launch < 1) {
        c.save()
        c.translate(x + 1, deck - 14)
        c.scale(w / 90, h / 80)
        for (let i = 0; i < 34; i++) {
          c.rotate(tau / 34)
          const r = 66 - wind * 49 + 12 * Math.sin(i * 42 + ms / 44) - kick * 12
          c.fillStyle = i % 3 ? '#ffffffbd' : '#113465bd'
          c.beginPath()
          c.moveTo(r, 0)
          c.lineTo(120, -3)
          c.lineTo(120, 4)
          c.fill()
        }
        c.restore()
        if (launch > 0) {
          c.save()
          c.translate(x + 1, level - 12)
          c.globalAlpha = 1 - launch
          c.fillStyle = '#fffbd3'
          c.beginPath()
          for (let i = 0; i < 24; i++) {
            const r = (i % 2 ? 10 : 25 + i % 5 * 4) * Math.sin(launch * Math.PI)
            c.lineTo(Math.cos(i * tau / 24) * r, Math.sin(i * tau / 24) * r)
          }
          c.fill()
          c.restore()
        }
      }
      // The retired icon takes a bow a little too soon.
      if (ms < splash) {
        const celebrate = ease((ms - hit) / 350)
        const bounce = Math.sin((ms - hit) / 86) * celebrate * (1 - fall)
        const out = clamp((ms - touchdown + 70) / (splash - touchdown + 70))
        const attackX = x - 14 - (x + 6) * (1 - enter) - 6 * flip + 12 * strike
        const hx = attackX + (x - attackX) * celebrate + (poolX - x) * out
        const hy = deck - 12 - 6 * Math.sin(enter * Math.PI) - 5 * Math.abs(bounce)
        c.save()
        c.translate(hx, hy + (level + 9 - hy) * out - 12 * Math.sin(out * Math.PI))
        c.rotate(Math.PI * (flip + celebrate) + .32 * bounce - tau * out)
        const size = (.8 + .17 * celebrate) * (1 - .68 * out ** 3)
        c.scale(size, size)
        c.translate(-15.96, -15.96)
        c.fillStyle = '#ff4788'
        c.strokeStyle = '#fff'
        c.lineWidth = 2.7
        c.fill(heart)
        c.stroke(heart)
        c.restore()
      }
      if (launch < 1) {
        const dx = 13 * enter + launch * (x + 38)
        const sy = deck - 14 + 2 * wind - launch * (h + 12)
        star(x + dx, sy, 1 - .2 * enter + .32 * kick, .25 * wind + launch * tau, 0, false)
      } else if (fall > 0) {
        const sy = -19 + (deck + 3) * fall ** 2
        star(x, sy + (y - sy) * land, 1 + .18 * Math.sin(land * Math.PI),
          (fall - 1) * tau, clamp(land * 2), fade > .5)
      }
      // A low wake on takeoff, then a much taller crown on landing.
      for (const impact of [hit, splash]) {
        const cx = impact === hit ? x : poolX
        const spread = impact === hit ? radius * .55 : 4
        const age = ms - impact
        if (age < 0 || age > 760) continue
        const t = age / 760
        c.globalAlpha = 1 - t
        c.strokeStyle = '#e3ffff'
        c.lineWidth = 2.4 * (1 - t)
        c.beginPath()
        c.ellipse(cx, level + 4, spread + 54 * t, 6 + 17 * t, 0, 0, tau)
        c.stroke()
        if (impact === splash) {
          const spray = Math.sin(Math.PI * clamp(age / 470))
          for (const sign of [-1, 1]) {
            c.save()
            c.translate(cx + sign * spread, level + 6)
            c.scale(sign * spray, spray)
            c.fillStyle = '#edffff'
            c.beginPath()
            c.moveTo(-9, 0)
            c.quadraticCurveTo(-1, -6, -3, -23)
            c.quadraticCurveTo(3, -10, 4, -18)
            c.quadraticCurveTo(6, -32, 16, -35)
            c.quadraticCurveTo(8, -15, 14, -19)
            c.lineTo(24, -23)
            c.quadraticCurveTo(12, -14, 11, -7)
            c.lineTo(20, -9)
            c.quadraticCurveTo(13, 3, -9, 0)
            c.fill()
            c.restore()
          }
        }
        for (const { speed, height, delay } of drops) {
          const u = (age - delay) / 640
          if (u < 0 || u > 1) continue
          const px = cx + Math.sign(speed) * spread * .8 + speed * 46 * u
          const py = level + 5 - 4 * u * (1 - u) * height * (impact === hit ? .46 : 1)
          oval(px, py, 1.8 - u, 1 + 3 * (1 - u), height > 31 ? '#fff' : '#9dffff')
        }
        c.globalAlpha = 1
      }
    }
  })
}
