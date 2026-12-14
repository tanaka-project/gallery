import { clamp, foregroundScene } from './tileScene'

const tau = Math.PI * 2
const pink = '#ff68ac'
const ink = '#220d26'
const ease = (n: number) => clamp(n) ** 2 * (3 - 2 * clamp(n))

export function absoluteDestiny(button: HTMLElement, icon: Element) {
  icon.querySelectorAll('.star-turn').forEach(el => el.animate([
    { transform: 'rotate(0deg)' },
    { transform: 'rotate(72deg)' }
  ], { delay: 370, duration: 930, easing: 'ease-in-out' }))

  const petal = new Path2D('M-8 -3 Q-12 -13 -3 -12 C4 -17 12 -9 8 -4 Q1 -9 -8 -3Z')
  const thorn = new Path2D('M-5 -19 Q1 -20 3 -24 L3 -19Z')
  const curl = new Path2D('M-7 2 C-9 -7 5 -10 6 -2 C8 5 -4 7 -4 0 Q-3 -5 2 -2 Q4 1 0 1')
  foregroundScene(button, icon, 1570, (_, { x, y, w, h }) => {
    return (c, ms) => {
      c.clearRect(0, 0, w, h)
      c.save()
      c.translate(x, y)
      const draw = ease(ms / 520)
      const bloom = ease((ms - 350) / 450)
      const scatter = ease((ms - 925) / 530)
      c.save()
      c.rotate(-Math.PI / 2 + bloom * .48)
      c.globalAlpha = 1 - scatter
      c.beginPath()
      c.arc(0, 0, 19, tau * scatter, tau * draw)
      c.lineWidth = 2
      c.strokeStyle = pink
      c.stroke()
      // The thorn points up, while canvas arcs start on the positive x axis.
      c.rotate(Math.PI / 2)
      for (let i = 0; i < 8; i++) {
        c.rotate(tau / 8)
        const position = (i + 1) / 8
        if (position <= draw && position > scatter) {
          c.fillStyle = pink
          c.fill(thorn)
        }
      }
      c.restore()
      c.rotate((1 - bloom) * -.84 + .26 * scatter)
      if (bloom && ms < 1560) {
        c.beginPath()
        c.arc(0, 0, 11 * bloom * (1 - scatter), 0, tau)
        c.fillStyle = '#ffa3cf'
        c.fill()
        for (let i = 0; i < 10; i++) {
          const release = clamp((ms - 910 - i * 19) / 475)
          const a = i * 2.4
          const size = ease((ms - 355 - i * 29) / 340) * (i < 5 ? 1.16 : .79)
          c.save()
          c.globalAlpha = 1 - ease((release - .55) / .45)
          c.translate(39 * Math.sin(a) * release, -10 * Math.cos(a) * release + 2 * release ** 2)
          c.rotate(a)
          c.scale(size * (1 - release * .54), size)
          c.translate(0, -8)
          c.rotate(release * (i % 2 ? 3 : -4))
          c.translate(0, 8)
          c.fillStyle = i < 5 ? pink : '#ff99c8'
          c.strokeStyle = ink
          c.lineWidth = 1.35
          c.fill(petal)
          c.stroke(petal)
          c.restore()
        }
        c.scale(bloom * (1 - scatter), bloom * (1 - scatter))
        c.lineWidth = 1.65
        c.strokeStyle = ink
        c.stroke(curl)
      }
      c.restore()
    }
  })
}
