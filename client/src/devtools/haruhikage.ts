import { clamp, tileScene } from './tileScene'

const interruption = 650
const duration = 1540

export function haruhikage(button: HTMLElement, icon: Element) {
  const pose = (ms: number, x: number, y: number, angle: number) => ({
    transform: `translate(${x}px, ${y}px) rotate(${angle}deg)`,
    offset: ms / duration, easing: 'ease-in-out'
  })
  const beats = [
    pose(0, 0, 0, 0), pose(120, 0, -1.6, -10), pose(220, 0, 0, 0),
    pose(335, 0, -1.6, 10), pose(440, 0, 0, 0), pose(555, 0, -1.6, -10),
    pose(interruption, 0, 0, 0), pose(720, -5, -4, -26), pose(850, -4, 0, -14),
    pose(1240, -4, 0, -14), pose(duration, 0, 0, 0)
  ]
  icon.querySelectorAll('.star-turn').forEach(el => el.animate(beats, duration))

  tileScene(button, icon, duration, (_, { w, h, x, y }) => {
    const note = new Path2D('M1 3 V-7 Q6 -5 5 -1 Q4 -3 2.5 -3 V3Z')
    note.ellipse(-1, 3, 3.6, 2.5, -.4, 0, Math.PI * 2)
    return (c, ms) => {
      c.clearRect(0, 0, w, h)
      const t = ms - interruption
      for (let i = 0; i < 3; i++) {
        const rise = clamp((Math.min(ms, interruption) - i * 215) / 320)
        const fall = clamp(t / (215 + i * 32))
        const bounce = Math.sin(Math.PI * clamp((t - 215 - i * 32) / 115))
        const top = y - rise * (i === 1 ? 16 : 9)
        c.save()
        c.globalAlpha = clamp(rise * 3) * clamp((490 - t) / 125)
        c.translate(x - 19 - (35 - i * 12) * rise - 4 * fall,
          top + (y + 15 - top) * fall ** 2 - 4 * bounce)
        c.rotate((i - 1) * .32 + fall * (i === 1 ? 1.7 : -1.3))
        c.fillStyle = ['#69bcff', '#97ecff', '#729aff'][i]
        c.fill(note)
        c.restore()
      }
      if (t < -115 || t > 520) return
      c.save()
      c.translate(x + 35 + w * clamp(-t / 115) ** 2, y - 4)
      c.rotate(-.16)
      c.globalAlpha = clamp((480 - t) / 110)
      c.font = '900 16px sans-serif'
      c.textBaseline = 'middle'
      c.textAlign = 'center'
      c.lineJoin = 'round'
      c.strokeStyle = '#23183b'
      c.lineWidth = 3
      c.fillStyle = '#fff'
      c.strokeText('なんで!?', 0, 0, 54)
      c.fillText('なんで!?', 0, 0, 54)
      c.restore()
    }
  })
}
