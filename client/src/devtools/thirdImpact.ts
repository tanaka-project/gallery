import { clamp, starShape, tileScene } from './tileScene'

const ease = (t: number) => clamp(t) ** 2 * (3 - 2 * clamp(t))
const tau = 2 * Math.PI

export function thirdImpact(button: HTMLElement, icon: Element, lighting: boolean) {
  const star = starShape(icon)
  tileScene(button, icon, 2440, (ctx, { w, h, x, y }) => {
    const horizon = h * .62
    const size = Math.min(w, h)
    const sky = ctx.createLinearGradient(0, 0, 0, h)
    sky.addColorStop(0, '#170c26')
    sky.addColorStop(.52, '#c01637')
    sky.addColorStop(.61, '#ff704e')
    sky.addColorStop(.62, '#210b21')
    sky.addColorStop(.67, '#99102a')
    sky.addColorStop(1, '#f52335')
    const crosses = [
      [.14, .42, 470], [.73, .21, 390], [.88, .51, 710],
      [.31, .26, 650], [.035, .17, 850], [.62, .13, 540], [.97, .18, 580]
    ]
    return (c, ms) => {
      c.clearRect(0, 0, w, h)
      const fold = ease((ms - 1400) / 610)
      const close = ease((ms - 1750) / 450)
      const cy = h * .32 + (y - h * .32) * fold
      const radius = size * .228 * ease((ms - 830) / 520) * (1 - close)
      c.save()
      // The horizon bends up at both edges before the scene contracts into the icon.
      c.beginPath()
      c.arc(x, y, Math.hypot(w, h) * (1 - close), 0, tau)
      c.clip()
      c.translate(x, cy)
      c.scale(1 - .68 * fold, 1 - .68 * fold)
      c.translate(-x, -cy)
      c.fillStyle = sky
      c.fillRect(-w, -h, 3 * w, 3 * h)
      c.fillStyle = '#ff997566'
      for (let i = 0; i < 80; i++) {
        const d = (i * .618) % 1
        c.fillRect(w * ((i * .357) % 1) + Math.sin(i + ms / 240) * 3,
          horizon + 3 + d * d * h * .4, 2 + d * 9, .7)
      }
      for (const [u, height, start] of crosses) {
        const length = h * height * ease((ms - start) / 360)
        const width = Math.max(1, length * .063)
        c.save()
        c.translate(w * u, horizon + h * height * .16)
        c.fillStyle = '#fff8d8'
        c.shadowColor = '#ffb248'
        c.shadowBlur = lighting ? 6 : 0
        c.fillRect(-width / 2, -length, width, length)
        c.fillRect(-length * .24, -length * .71, length * .48, width)
        c.globalAlpha = .52
        for (let i = 0; i < length * .52; i += 2) {
          c.fillRect(Math.sin(i + ms / 110) * 1.5 - width, i, width * 2, 1)
        }
        c.restore()
      }
      if (fold) {
        c.save()
        c.fillStyle = sky
        c.strokeStyle = '#ff9467'
        c.beginPath()
        c.moveTo(-w, horizon - fold * h * 2)
        c.quadraticCurveTo(x, horizon + fold * h * 2, w * 2, horizon - fold * h * 2)
        c.lineTo(w * 2, h * 3)
        c.lineTo(-w, h * 3)
        c.fill()
        c.stroke()
        c.clip()
        for (let i = 0; i < 34; i++) {
          const t = (fold * 1.4 + i * .618) % 1
          const side = i % 2 ? -1 : 1
          const reach = w * (.12 + (i * .318) % 1)
          const depth = h * (.35 + (i * .713) % 1)
          const stream = (p: number) => [x + side * reach * (1 - p) ** 2, cy + depth * (1 - p)] as const
          c.beginPath()
          c.moveTo(...stream(t))
          c.lineTo(...stream(Math.min(1, t + .19)))
          c.strokeStyle = i % 3 ? '#ff503c' : '#ffc689'
          c.globalAlpha = .8 * fold
          c.lineWidth = 2.5
          c.stroke()
        }
        c.restore()
      }
      c.restore()
      c.save()
      if (radius > 0) {
        c.beginPath()
        c.arc(x, cy, radius, 0, tau)
        c.fillStyle = '#080618'
        c.strokeStyle = '#fff5db'
        c.shadowColor = '#fff2bb'
        c.shadowBlur = lighting ? 9 : 0
        c.lineWidth = 1.6
        c.fill()
        c.stroke()
      }
      const birth = ease((ms - 1750) / 360)
      c.translate(x, cy)
      c.scale(star.unit * birth, star.unit * birth)
      c.fillStyle = '#fff5db'
      c.globalAlpha = clamp((2350 - ms) / 220)
      c.fill(star.path)
      c.restore()
      c.canvas.style.opacity = String(ease(ms / 300))
    }
  })
}
