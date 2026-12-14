import { clamp, foregroundScene } from './tileScene'

export function nullpo(button: HTMLElement, icon: Element) {
  const hit = 605
  foregroundScene(button, icon, 1020, (_, { w, h, x, y }) => {
    const shift = Math.max(0, 63 - x)
    const recoil = Math.max(7, 58 - x)
    const pose = (ms: number, dx: number, angle: number) => ({
      offset: ms / 1020, transform: `translateX(${dx}px) rotate(${angle}deg)`, easing: 'ease-out'
    })
    icon.querySelectorAll('.star-turn').forEach(el => el.animate([
      pose(0, 0, 0), pose(110, shift, 0), pose(hit - 75, shift, 0), pose(hit, 0, 0),
      pose(hit + 60, -recoil, -32), pose(hit + 190, -recoil + 3, 9),
      pose(900, -recoil + 3, 0), pose(1020, 0, 0)
    ], 1020))
    return (c, ms) => {
      c.clearRect(0, 0, w, h)
      c.save()
      c.textBaseline = 'middle'
      c.textAlign = 'center'
      c.lineJoin = 'round'
      c.lineWidth = 3
      c.strokeStyle = '#21142e'
      if (ms < hit - 65) {
        c.font = 'bold 14px sans-serif'
        c.fillStyle = '#fff'
        const text = 'ぬるぽ'.slice(0, 1 + Math.floor(ms / 85))
        const px = x - 40 + shift
        c.strokeText(text, px, y)
        c.fillText(text, px, y)
      }
      const t = ms - hit
      if (t > -120) {
        const fade = clamp((405 - t) / 140)
        const travel = clamp(-t / 120) ** 2
        c.globalAlpha = fade
        c.translate(x + 12 - (recoil - 7) + travel * w * .55, y - 4)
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
        c.strokeText('ガッ', 19, 0, 36)
        c.fillText('ガッ', 19, 0, 36)
      }
      c.restore()
    }
  })
}
