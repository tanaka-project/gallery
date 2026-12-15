import { clamp, sceneStar, tileScene } from './tileScene'

const tau = 2 * Math.PI

export function keijo(button: HTMLElement, icon: Element) {
  tileScene(button, icon, 2660, (c, { w, h, x, y }) => {
    const star = sceneStar(button, icon, c)
    const water = c.createLinearGradient(0, 0, 0, h)
    water.addColorStop(0, '#1255ac')
    water.addColorStop(.55, '#12c4e7')
    water.addColorStop(1, '#0774ce')
    const level = Math.max(y + 17, .61 * h)
    const radius = Math.min(34, w * .35)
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
      const wind = clamp((ms - 300) / 410)
      const launch = clamp((ms - 710) / 220)
      const fall = clamp((ms - 1370) / 330)
      const land = clamp((ms - 1700) / 520)
      const fade = clamp((ms - 2160) / 470)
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
        c.translate(x - 9, deck - 14)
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
          c.translate(x - 9, level - 12)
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
      if (launch < 1) {
        const dx = -8 * wind ** 2 + launch * (x + 38)
        const sy = deck - 16 + 5 * wind - launch * (h + 12)
        star(x + dx, sy, 1 - .18 * wind + .32 * kick, -.4 * wind + launch * tau, 0, false)
      } else if (fall > 0) {
        const sy = -19 + (deck + 3) * fall ** 2
        star(x, sy + (y - sy) * land, 1 + .18 * Math.sin(land * Math.PI),
          (fall - 1) * tau, clamp(land * 2), fade > .5)
      }
      // A low wake on takeoff, then a much taller crown on landing.
      for (const impact of [710, 1700]) {
        const age = ms - impact
        if (age < 0 || age > 760) continue
        const t = age / 760
        c.globalAlpha = 1 - t
        c.strokeStyle = '#e3ffff'
        c.lineWidth = 2.4 * (1 - t)
        c.beginPath()
        c.ellipse(x, level + 4, radius * .55 + 54 * t, 6 + 17 * t, 0, 0, tau)
        c.stroke()
        if (impact === 1700) {
          const spray = Math.sin(Math.PI * clamp(age / 470))
          for (const sign of [-1, 1]) {
            c.save()
            c.translate(x + sign * radius * .55, level + 6)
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
          const px = x + Math.sign(speed) * radius * .42 + speed * 46 * u
          const py = level + 5 - 4 * u * (1 - u) * height * (impact === 710 ? .46 : 1)
          oval(px, py, 1.8 - u, 1 + 3 * (1 - u), height > 31 ? '#fff' : '#9dffff')
        }
        c.globalAlpha = 1
      }
    }
  })
}
