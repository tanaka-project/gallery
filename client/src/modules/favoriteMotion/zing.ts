import originalHeart from '@/assets/favorite-heart.svg?raw'
import { clamp, starShape, foregroundScene } from './tileScene'

const ease = (n: number) => clamp(n) ** 2 * (3 - 2 * clamp(n))

// The former Actions icon. Both the flying heart and the resting SVG use this path.
export const heartPath = new DOMParser().parseFromString(originalHeart, 'image/svg+xml')
  .querySelector('path')!.getAttribute('d')!

export function zing(button: HTMLElement, icon: Element, lighting: boolean) {
  const heart = new Path2D(heartPath)
  const star = starShape(icon)
  const ink = getComputedStyle(icon).color
  const duration = 1450
  button.style.setProperty('--tint-delay', (duration - 110) + 'ms')
  // Draw the sound effect as strokes so it reads even without Japanese fonts.
  const glyphs = [
    'M-4 -5V2Q-4 5 -1 5H5M-4 0L4 -3M2 -6L3 -5M5 -7L6 -6',
    'M-4 -5V2Q-4 5 -1 5H5M-4 0L4 -3M2 -6L3 -5M5 -7L6 -6',
    'M0 -5V5',
    'M-4 -4L-1 -2M-4 5Q3 4 5 -3'
  ].map(d => new Path2D(d))
  foregroundScene(button, icon, duration, (_, { w, h, x, y }) => {
    return (c, ms) => {
      c.clearRect(0, 0, w, h)
      const part = ease(ms / 290)
      const meet = ease((ms - 1150) / 300)
      const rush = ease((ms - 315) / 210) * (1 - ease((ms - 530) / 130))
      const shock = ease((ms - 510) / 100) * (1 - ease((ms - 990) / 200))
      const apart = part * (1 - meet)
      const gap = Math.min(w * .28, 30) * apart - 7 * rush + 2 * shock
      const scale = star.unit * (1 - .22 * clamp((120 - w) / 38) * apart)
        * (1 + .32 * rush)
      c.save()
      c.translate(x, y)
      if (rush) {
        const flare = c.createRadialGradient(0, 0, 0, 0, 0, 44)
        flare.addColorStop(0, '#fff')
        flare.addColorStop(.42, '#ff83cd')
        flare.addColorStop(1, '#d4278800')
        c.globalAlpha = rush
        c.fillStyle = flare
        c.fillRect(-44, -44, 88, 88)
        c.globalAlpha = 1
      }
      c.strokeStyle = ink
      c.lineJoin = 'round'
      c.lineWidth = 1.5
      if (meet < .9) {
        c.save()
        c.translate(-gap, 0)
        c.rotate(.17 * part)
        c.scale(scale, scale)
        c.fillStyle = '#b04a94'
        c.globalAlpha *= rush + shock * (1 - rush)
        c.fill(star.path)
        c.globalAlpha = 1 - ease((meet - .45) / .45)
        c.stroke(star.path)
        c.restore()
      }
      c.save()
      c.translate(gap + (1 - part) * w * .5, -.82 * star.unit * meet)
      c.rotate(-.17 * part * (1 - meet))
      const size = scale * 20 / 31.92
      c.scale(size, size)
      c.translate(-15.96, -15.96)
      c.lineWidth = 2.66
      c.globalAlpha = part
      const sunset = c.createLinearGradient(0, 4, 0, 27.7)
      sunset.addColorStop(0, 'hsl(6 84% 75%)')
      sunset.addColorStop(1, 'hsl(355 75% 66%)')
      c.fillStyle = sunset
      c.fill(heart)
      c.stroke(heart)
      c.restore()
      // A single white impact, then two electric bursts racing outwards.
      if (ms > 450 && ms < 690) {
        c.globalAlpha = ease((ms - 450) / 70) * (1 - ease((ms - 530) / 160))
        const flash = c.createRadialGradient(0, 0, 4, 0, 0, 39)
        flash.addColorStop(0, '#fff')
        flash.addColorStop(.48, '#fffef9')
        flash.addColorStop(1, '#fff0')
        c.fillStyle = flash
        c.fillRect(-40, -40, 80, 80)
      }
      if (shock) {
        for (const sign of [-1, 1]) {
          const t = clamp((ms - 550 - sign * 38) / 420)
          if (t === 1) continue
          c.save()
          c.globalAlpha = shock * (1 - t ** 3)
          c.translate(sign * (3 + t * (gap + 15)), sign * (10 - 18 * t))
          c.scale(1 - t * .45, 1 - t * .45)
          c.rotate(Math.floor(ms / 62) * .28)
          c.beginPath()
          for (let i = 0; i < 44; i++) {
            const r = i % 2 ? 7 : 14 + Math.sin(i * 35) * 4
            c.lineTo(Math.cos(i * Math.PI / 22) * r, Math.sin(i * Math.PI / 22) * r)
          }
          c.closePath()
          c.fillStyle = '#fff'
          c.strokeStyle = '#45dfff'
          c.lineWidth = 1.4
          if (lighting) { c.shadowBlur = 7; c.shadowColor = '#009cff' }
          c.stroke()
          c.fill()
          c.restore()
        }
        c.lineCap = 'round'
        glyphs.forEach((glyph, i) => {
          const t = ease((ms - 566 - i * 58) / 75)
          if (!t) return
          c.save()
          c.globalAlpha = shock
          c.translate(0, Math.max(0, 30 - y))
          c.rotate(.31)
          c.translate(i % 2 ? 1 : -1, (i - 1.5) * 11)
          const zoom = (t + .24 * Math.sin(t * Math.PI)) * (i === 0 ? 1.15 : 1)
          c.scale(zoom, zoom)
          c.strokeStyle = '#431435'
          c.lineWidth = 4.2
          c.stroke(glyph)
          c.strokeStyle = '#fff4df'
          c.lineWidth = 2.2
          c.stroke(glyph)
          c.restore()
        })
      }
      c.restore()
    }
  })
  // Override the foregroundScene clock's opacity until the moving heart lands.
  const total = duration + 320
  icon.animate([
    { opacity: 0 }, { opacity: 0, offset: duration / total, transform: 'scale(1)' },
    { opacity: 1, offset: duration / total, transform: 'scale(1)' },
    { opacity: 1, offset: (duration + 128) / total, transform: 'scale(1.22)' },
    { opacity: 1, transform: 'scale(1)' }
  ], { duration: total, easing: 'linear' })
}
