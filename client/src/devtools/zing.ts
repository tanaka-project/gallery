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
  const duration = 880
  foregroundScene(button, icon, duration, (_, { w, h, x, y }) => {
    return (c, ms) => {
      c.clearRect(0, 0, w, h)
      const part = ease(ms / 290)
      const meet = ease((ms - 650) / 230)
      const apart = part * (1 - meet)
      const gap = Math.min(w * .28, 30) * apart
      const scale = star.unit * (1 - .22 * clamp((120 - w) / 38) * apart)
      const spark = clamp((ms - 380) / 295)
      c.save()
      c.translate(x, y)
      c.strokeStyle = ink
      c.lineJoin = 'round'
      c.lineWidth = 1.5
      if (meet < .9) {
        c.save()
        c.globalAlpha = 1 - ease((meet - .45) / .45)
        c.translate(-gap, 0)
        c.rotate(.17 * part)
        c.scale(scale, scale)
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
      if (spark > 0 && spark < 1) {
        c.globalAlpha = Math.sin(Math.PI * spark)
        c.strokeStyle = '#ffe854'
        c.shadowBlur = lighting ? 6 : 0
        c.shadowColor = '#ff8b27'
        c.lineWidth = 2.4
        const flip = Math.floor(ms / 55) % 2 ? 1 : -1
        c.beginPath()
        c.moveTo(-gap + 12, 0)
        c.lineTo(-5, -4 * flip)
        c.lineTo(2, 6 * flip)
        c.lineTo(6, -3 * flip)
        c.lineTo(gap - 12, 0)
        c.stroke()
      }
      c.restore()
    }
  })
  // Override the foregroundScene clock's opacity until the moving heart lands.
  icon.animate([
    { opacity: 0 }, { opacity: 0, offset: duration / 1200, transform: 'scale(1)' },
    { opacity: 1, offset: duration / 1200, transform: 'scale(1)' },
    { opacity: 1, offset: .84, transform: 'scale(1.22)' },
    { opacity: 1, transform: 'scale(1)' }
  ], { duration: 1200, easing: 'linear' })
}
