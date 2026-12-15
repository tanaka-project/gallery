import { clamp, sceneStar, starShape, tileScene } from './tileScene'

const tau = Math.PI * 2
const ink = '#243747'
const pencil = '#377aa3'
const paper = '#fff6dc'
const red = '#d34c33'

export function eizouken(button: HTMLElement, icon: Element) {
  const { path } = starShape(icon)
  tileScene(button, icon, 3150, (c, { w, h, x, y }) => {
    const star = sceneStar(button, icon, c)
    const span = Math.min(37, x - 11)
    const bed = h * .65
    const sky = c.createLinearGradient(0, 0, 0, h)
    sky.addColorStop(0, '#52b9cd')
    sky.addColorStop(1, '#fff3bf')

    function box(left: number, top: number, width: number, height: number, color: string) {
      c.fillStyle = color
      c.fillRect(left, top, width, height)
      c.strokeRect(left, top, width, height)
    }
    function circle(cx: number, cy: number, r: number, color: string) {
      c.beginPath()
      c.arc(cx, cy, r, 0, tau)
      c.fillStyle = color
      c.fill()
      c.stroke()
    }
    function line(...points: number[]) {
      c.beginPath()
      for (let i = 0; i < points.length; i += 2) c.lineTo(points[i], points[i + 1])
      c.stroke()
    }
    return (c, ms) => {
      // Hold each drawing for two frames at 24 fps. Keep the final handoff smooth.
      const frame = Math.floor(ms * .012)
      const t = frame / .012
      const run = clamp((t - 1160) / 1340)
      const press = clamp((t - 1660) / 240) ** 2 * (1 - clamp((t - 2000) / 260))
      const lift = clamp((t - 2000) / 500)
      const finish = clamp((ms - 2450) / 480)
      const paint = clamp((t - 1210) / 410)
      c.canvas.style.opacity = String(clamp(ms / 150) * (1 - clamp((ms - 2730) / 380)))
      c.save()
      c.translate(x, 0)
      c.fillStyle = paper
      c.fillRect(-x, 0, w, h)
      c.strokeStyle = '#9cc4d6'
      c.lineWidth = .55
      for (let i = -Math.ceil(x / 8); i * 8 < w - x; i++) line(i * 8, 0, i * 8, h)
      for (let i = 0; i < h; i += 8) line(-x, i, w - x, i)
      // Let the pencil registration wander until the last cel is painted.
      c.translate(.46 * Math.sin(frame * 4) * (1 - paint), .4 * Math.cos(frame * 7) * (1 - paint))
      c.lineJoin = 'round'
      c.lineCap = 'round'
      c.strokeStyle = pencil
      c.lineWidth = 1
      const plan = clamp(t / 450)
      c.setLineDash([3, 2])
      line(-x, bed, -x + plan * w, bed)
      line(0, 0, 0, h * plan)
      c.setLineDash([])
      c.save()
      c.translate(0, bed - 14)
      c.scale(1.38, 1.38)
      c.setLineDash([plan * 68, 80])
      c.stroke(path)
      c.restore()

      // Draw the same assembly twice, first in pencil and then under a paint wipe.
      function machine(color: boolean) {
        const metal = color ? '#8bb3ad' : paper
        const trim = color ? '#ffc44c' : paper
        c.strokeStyle = color ? ink : pencil
        c.lineWidth = color ? 1.6 : 1
        for (const side of [-1, 1]) {
          c.save()
          c.scale(side, 1)
          box(span - 4, -2, 8, bed + 7, metal)
          line(span + 1, 0, span + 1, bed)
          c.translate(span, bed - 18)
          c.rotate(side * -run * tau)
          for (let i = 0; i < 10; i++) {
            c.rotate(tau / 10)
            box(-1.7, -12, 3.4, 5, trim)
          }
          circle(0, 0, 9.5, trim)
          circle(0, 0, 5.5, metal)
          line(-5, 0, 5, 0)
          circle(0, 0, 2, trim)
          c.restore()
        }
        box(-x - 1, bed, w + 2, 13, metal)
        for (let i = -x - 8 + (run * 48) % 12; i < x + 7; i += 12) {
          circle(i, bed + 6.5, 4, trim)
          circle(i, bed + 6.5, 1, metal)
        }
        const ram = 12 + press * (bed - 13)
        box(-7, -h + ram, 14, h, metal)
        box(-16, ram - 11, 32, 9, trim)
        for (let i = -12; i < 15; i += 7) line(i, ram - 10, i - 4, ram - 3)
        box(-18, ram - 3, 36, 4, color ? '#e45639' : paper)
      }
      c.save()
      c.beginPath()
      c.rect(-x, h, w, -h * clamp((t - 240) / 600))
      c.clip()
      machine(false)
      c.restore()
      if (t > 720) {
        c.save()
        c.strokeStyle = red
        c.lineWidth = 1.4
        line(-span, 6, -span + 8, 10, -span + 4, 11)
        line(-span + 8, 10, -span + 7, 6)
        c.save()
        c.translate(-span, Math.min(h - 4, bed + 24))
        c.rotate(-.08)
        c.fillStyle = red
        c.font = 'italic bold 10px monospace'
        c.fillText('A-01', 0, 0)
        c.restore()
        if (t > 940) {
          c.beginPath()
          c.ellipse(0, bed - 14, 17, 15, -.4, 0, tau * clamp((t - 940) / 190))
          c.stroke()
          line(10, bed - 25, 21, 7, span + 7, 7)
        }
        c.restore()
      }
      if (paint) {
        c.save()
        c.beginPath()
        c.rect(-x, 0, w * paint, h)
        c.clip()
        c.fillStyle = sky
        c.fillRect(-x, 0, w, h)
        machine(true)
        c.restore()
      }
      if (t >= 1900) {
        c.strokeStyle = ink
        const puff = clamp((t - 1900) / 630)
        for (const side of [-1, 1]) {
          for (let i = 0; i < 5; i++) {
            const r = (5 + i) * Math.sin(puff * Math.PI)
            circle(side * (14 + puff * (17 + i * 5)), bed - 4 - puff * (7 + i % 3 * 11), r, '#fffbe6')
          }
        }
      }
      c.restore()
      if (lift) {
        const bounce = Math.sin(lift * Math.PI)
        const cy = bed - 15 - Math.min(7, bed - 45) * bounce
        star(x, cy + (y - cy) * finish, .3 + .7 * lift + .38 * bounce,
          tau / 5 * (lift - 1), 1, finish === 1)
      }
    }
  })
}
