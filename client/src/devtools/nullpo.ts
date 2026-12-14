import { clamp, tileScene } from './tileScene'

export function nullpo(button: HTMLElement, icon: Element) {
  const hit = 605
  icon.querySelectorAll('.star-turn').forEach(el => el.animate([
    { transform: 'translateX(0) rotate(0deg)' },
    { transform: 'translateX(-4px) rotate(-32deg)', offset: .14 },
    { transform: 'translateX(1px) rotate(9deg)', offset: .52 },
    { transform: 'translateX(0) rotate(0deg)' }
  ], { delay: hit, duration: 360, easing: 'ease-out' }))

  tileScene(button, icon, 1020, (_, { w, h, x, y }) => {
    return (c, ms) => {
      c.clearRect(0, 0, w, h)
      c.save()
      c.textBaseline = 'middle'
      c.textAlign = 'center'
      c.lineJoin = 'round'
      c.lineWidth = 3
      c.strokeStyle = '#21142e'
      if (ms < hit) {
        c.font = 'bold 14px sans-serif'
        c.fillStyle = '#fff'
        const text = 'ぬるぽ'.slice(0, 1 + Math.floor(ms / 85))
        const px = x - 40
        c.strokeText(text, px, y)
        c.fillText(text, px, y)
      }
      const t = ms - hit
      if (t > -120) {
        const fade = clamp((405 - t) / 140)
        const travel = clamp(-t / 120) ** 2
        c.globalAlpha = fade
        c.translate(x + 12 + travel * w * .55, y - 4)
        if (t >= 0 && t < 230) {
          c.save()
          c.globalAlpha = 1 - t / 230
          c.scale(1 + t / 250, 1 + t / 250)
          c.fillStyle = '#ff5b36'
          c.fill(new Path2D('M-3 -2 L-10 -18 0 -7 8 -16 6 -4 19 1 4 4 2 17 -3 6 -16 11 -7 1Z'))
          c.restore()
        }
        c.rotate(-.22)
        c.font = '900 20px sans-serif'
        c.fillStyle = '#ffe863'
        c.strokeText('ガッ', 19, 0)
        c.fillText('ガッ', 19, 0)
      }
      c.restore()
    }
  })
}
