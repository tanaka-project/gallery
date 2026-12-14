import { clamp, tileScene } from './tileScene'

const tau = Math.PI * 2
const smooth = (n: number) => clamp(n) ** 2 * (3 - 2 * clamp(n))

function gear(c: CanvasRenderingContext2D, x: number, y: number, r: number, angle: number, ink: string) {
  c.save()
  c.translate(x, y)
  c.rotate(angle)
  c.scale(r, r)
  c.fillStyle = c.strokeStyle = ink
  c.lineWidth = .12
  c.beginPath()
  c.arc(0, 0, .86, 0, tau)
  c.stroke()
  for (let i = 0; i < 20; i++) {
    c.fillRect(-.078, -1, .156, .17)
    if (i % 4 === 0) c.fillRect(-.05, -.84, .1, .7)
    c.rotate(tau / 20)
  }
  c.beginPath()
  c.arc(0, 0, .21, 0, tau)
  c.stroke()
  c.restore()
}

export function bladeWorks(button: HTMLElement, icon: Element, lighting: boolean) {
  tileScene(button, icon, 2500, (c, { w, h, x, y }) => {
    const size = Math.min(w, h)
    const sky = c.createLinearGradient(0, 0, 0, h)
    const colors = ['#340f2b', '#a42e31', '#ff6935', '#ffcd72', '#782039']
    colors.forEach((color, i) =>
      sky.addColorStop(i / 4, color))
    const silhouette = new Path2D('M-1 0 L-1.6 -21 H-6 L-7 -23 L-1 -22.6 V-28 H-1.6 V-30 H1.6 V-28 H1 V-22.6 L7 -23 L6 -21 H1.6 L1 0Z')
    return (ctx, ms) => {
      const fade = smooth(ms / 260) * smooth((2070 - ms) / 370)
      const rise = smooth(ms / 900)
      const lock = smooth((ms - 1220) / 580)
      const sun = h * .76 - rise * h * .34
      ctx.clearRect(0, 0, w, h)
      ctx.save()
      ctx.globalAlpha = fade
      ctx.fillStyle = sky
      ctx.fillRect(0, 0, w, h)
      ctx.fillStyle = '#ffe197'
      ctx.shadowColor = '#ffae34'
      ctx.shadowBlur = lighting ? 17 : 0
      ctx.beginPath()
      ctx.arc(x, sun, size * .185, 0, tau)
      ctx.fill()
      ctx.shadowBlur = 0
      for (let i = 0; i < 14; i++) {
        ctx.fillStyle = i % 2 ? '#ffb05855' : '#74193244'
        ctx.fillRect(w * ((i * .618) % 1) - 12 + ms * .005, h * (.13 + (i * .317) % .5), 10 + i, .6 + i % 2)
      }
      const turn = ms * .00045
      const crop = clamp((1.9 - w / h) / .9)
      gear(ctx, w * .09 - crop * size * .23, 0, size * .52, turn, '#54152a')
      gear(ctx, w * .95 + crop * size * .17, h * .17, size * .39, -turn, '#712130')
      // Distant ridges appear first. Near silhouettes frame the sun on either side.
      for (let layer = 0; layer < 3; layer++) {
        const ink = ['#af3933', '#682032', '#260f22'][layer]
        const base = h * (.68 + layer * .14)
        const ridge = (u: number) => base - h * (.22 * (u - .5) ** 2 + .042 * Math.sin(12 * u + layer * 4))
        ctx.fillStyle = ink
        ctx.beginPath()
        ctx.moveTo(0, h)
        for (let i = 0; i <= 36; i++) ctx.lineTo(i * w / 36, ridge(i / 36))
        ctx.lineTo(w, h)
        ctx.fill()
        const count = Math.max(2, Math.floor(w / [9, 17, 33][layer]))
        for (let i = 0; i < count; i++) {
          const u = (i + .5 + .16 * Math.sin(i * 42 + layer)) / count
          if (layer === 2 && Math.abs(u - .5) < .13) continue
          const show = smooth((ms - 240 - layer * 180 - (i * 137) % 310) / 330)
          ctx.save()
          ctx.translate(w * u, ridge(u) + 2)
          ctx.beginPath()
          ctx.rect(-w, -h, w * 2, h)
          ctx.clip()
          ctx.rotate((u < .5 ? -1 : 1) * (.25 + .22 * Math.sin(i * 7 + layer)))
          const scale = size / 75 * (.38 + layer * .52 + .13 * Math.sin(i * 13))
          ctx.scale(scale, scale)
          ctx.translate(0, (1 - show) * 32)
          ctx.fill(silhouette)
          ctx.restore()
        }
      }
      ctx.globalAlpha = fade * smooth((ms - 920) / 410)
      gear(ctx, x, sun + (y - sun) * lock, size * (.38 - .18 * lock),
        (1 - lock) * -1.65, '#401126')
      ctx.restore()
      const burst = clamp((ms - 1750) / 750)
      if (lighting && burst > 0) {
        ctx.fillStyle = `rgba(255,214,119,${.62 * Math.max(0, 1 - burst * 4)})`
        ctx.fillRect(0, 0, w, h)
      }
      for (let i = 0; i < 42; i++) {
        const t = clamp((ms - 1620 - i % 7 * 38) / 650)
        if (!t || t === 1) continue
        ctx.fillStyle = `rgba(255,${110 + i % 5 * 30},55,${Math.sin(Math.PI * t)})`
        ctx.fillRect(w * (i * .618 % 1) + t * 9, h * (.5 + .5 * (i * .41 % 1) - t * .9), 1.5, 1 + i % 3)
      }
    }
  })
}
