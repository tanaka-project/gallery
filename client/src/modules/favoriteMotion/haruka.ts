import { clamp, starShape, foregroundScene } from './tileScene'

const ease = (n: number) => clamp(n) ** 2 * (3 - 2 * clamp(n))

// Time, horizontal and vertical displacement, rotation in radians.
const steps = [
  [0, 0, 0, 0], [240, 0, 2, 0], [370, -6, -2, -.22], [480, 1, 0, .15],
  [570, 6, -2, .37], [705, 15, 9, 1.55], [780, 16, 6, 1.33],
  [845, 16, 9, 1.55], [1000, 16, 9, 1.55], [1180, 0, -2, -.22], [1260, 0, 0, 0]
]

export function haruka(button: HTMLElement, icon: Element) {
  const star = starShape(icon)
  const ink = getComputedStyle(icon).color
  const loop = new Path2D('M0 0 Q5 -6 9 -5 Q11 0 9 5 Q6 5 0 0Z')
  const fold = new Path2D('M1 0 Q9 -4 8 0 Q8 3 1 0')
  const tail = new Path2D('M0 0 Q3 5 6 6 L3 6 3 9 Q0 6 0 0Z')
  icon.querySelector(':scope > .star-turn')!.animate([{ opacity: 0 }, { opacity: 0 }], 1260)
  foregroundScene(button, icon, 1550, (_, { x, y, w, h }) => {
    return (c, ms) => {
      c.clearRect(0, 0, w, h)
      const next = steps.findIndex(([time]) => time > ms)
      if (next > 0) {
        const [start, dx, dy, angle] = steps[next - 1]
        const [end, tx, ty, turn] = steps[next]
        const t = ease((ms - start) / (end - start))
        c.save()
        c.translate(x + dx + (tx - dx) * t, y + dy + (ty - dy) * t)
        const fallen = ease((ms - 610) / 100) * (1 - ease((ms - 1000) / 155))
        c.scale(1 + .26 * fallen, 1 - .52 * fallen)
        c.rotate(angle + (turn - angle) * t)
        c.scale(star.unit, star.unit)
        c.strokeStyle = ink
        c.lineWidth = 1.5
        c.stroke(star.path)
        c.restore()
      }

      // The bow carries on past the fallen star and fades where it lands.
      const drop = clamp(ms / 240)
      const fly = clamp((ms - 530) / 530)
      const bounce = clamp((ms - 1060) / 150)
      const reach = Math.min(48, w / 2 - 15)
      const sway = Math.min(ms, 530)
      c.save()
      c.globalAlpha = 1 - ease((ms - 1200) / 220)
      c.translate(x - 6 + 4 * Math.sin(sway / 80) * (1 - fly) + reach * fly + 4 * bounce,
        y - 10 - (1 - drop ** 2) * 28 + 25 * fly ** 2 - 23 * fly * (1 - fly)
          - 4 * Math.sin(Math.PI * bounce))
      c.rotate(-.43 + fly * Math.PI * 2 + .3 * Math.sin(sway / 65) * (1 - fly) + .58 * bounce)
      for (const sign of [-1, 1]) {
        c.save()
        c.scale(sign, 1)
        c.strokeStyle = '#8d0d28'
        c.fillStyle = '#e71937'
        c.fill(tail)
        c.stroke(tail)
        c.fillStyle = '#ff3348'
        c.fill(loop)
        c.stroke(loop)
        c.fillStyle = '#a50e2c'
        c.fill(fold)
        c.restore()
      }
      c.fillStyle = '#ff5665'
      c.fillRect(-2, -2.5, 4, 5)
      c.restore()
    }
  })
}
