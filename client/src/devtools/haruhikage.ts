import { clamp, foregroundScene } from './tileScene'

const interruption = 650
const duration = 1540

export function haruhikage(button: HTMLElement, icon: Element) {
  foregroundScene(button, icon, duration, (_, { w, h, x, y }) => {
    const narrow = clamp((132 - w) / 50)
    const pose = (ms: number, dx: number, dy: number, angle: number) => ({
      transform: `translate(${dx}px, ${dy}px) rotate(${angle}deg)`,
      offset: ms / duration, easing: 'ease-in-out'
    })
    const recoil = 8 * narrow
    const beats = [
      pose(0, 0, 0, 0), pose(120, 0, -1.6, -10), pose(220, 0, 0, 0),
      pose(335, 0, -1.6, 10), pose(440, 0, 0, 0), pose(555, 0, -1.6, -10),
      pose(interruption, 0, 0, 0), pose(720, -5 - recoil, -4, -26), pose(850, -4 - recoil, 0, -14),
      pose(1240, -4 - recoil, 0, -14), pose(duration, 0, 0, 0)
    ]
    icon.querySelectorAll('.star-turn').forEach(el => el.animate(beats, duration))

    const note = new Path2D('M1 3 V-7 Q6 -5 5 -1 Q4 -3 2.5 -3 V3Z')
    note.ellipse(-1, 3, 3.6, 2.5, -.4, 0, Math.PI * 2)
    return (c, ms) => {
      c.clearRect(0, 0, w, h)
      const t = ms - interruption
      for (let i = 0; i < 3; i++) {
        const rise = clamp((Math.min(ms, interruption) - i * 215) / 320)
        const fall = clamp(t / (215 + i * 32))
        const bounce = Math.sin(Math.PI * clamp((t - 215 - i * 32) / 115))
        const top = y - rise * (i === 1 ? 16 : 9 + (i - 1) * 7 * narrow)
        const spread = 35 - i * 12 - narrow * (20 - i * 6)
        c.save()
        c.globalAlpha = clamp(rise * 3) * clamp((490 - t) / 125) * (1 - .7 * narrow * fall)
        c.translate(x - 19 - spread * rise - (4 - narrow * 8) * fall,
          top + (y + 15 - top) * fall ** 2 - 4 * bounce)
        c.scale(1 - .22 * narrow, 1 - .22 * narrow)
        c.rotate((i - 1) * .32 + fall * (i === 1 ? 1.7 : -1.3))
        c.fillStyle = ['#69bcff', '#97ecff', '#729aff'][i]
        c.fill(note)
        c.restore()
      }
      if (t < -115 || t > 520) return
      c.save()
      c.translate(x + 35 - 19 * narrow + w * clamp(-t / 115) ** 2, y - 4)
      c.rotate(-.16)
      c.globalAlpha = clamp((480 - t) / 110)
      c.font = '900 16px sans-serif'
      c.textBaseline = 'middle'
      c.textAlign = 'center'
      c.lineJoin = 'round'
      c.strokeStyle = '#23183b'
      c.lineWidth = 3
      c.fillStyle = '#fff'
      c.strokeText('なんで!?', 0, 0, 54 - narrow * 10)
      c.fillText('なんで!?', 0, 0, 54 - narrow * 10)
      c.restore()
    }
  })
}
