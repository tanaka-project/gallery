import { clamp, starShape, tileScene } from './tileScene'

const blue = '#3478b5'
const red = '#d53b31'
const tau = Math.PI * 2

export function donuts(button: HTMLElement, icon: Element) {
  const { path, unit } = starShape(icon)
  tileScene(button, icon, 2600, (ctx, { w, h, x, y }) => {
    const sunset = ctx.createLinearGradient(0, -9, 0, 9)
    const style = getComputedStyle(button)
    sunset.addColorStop(0, style.getPropertyValue('--g-top'))
    sunset.addColorStop(1, style.getPropertyValue('--g-bot'))
    return (c, ms) => {
      c.clearRect(0, 0, w, h)
      // Flip drawings on twos, keeping the registration holes fixed.
      const frame = Math.floor(clamp((ms - 750) / 920) * 11)
      const angle = frame * tau / 5 * 2 / 11
      const finish = clamp((ms - 2180) / 380)
      const cy = y + 7 * (1 - finish)
      const zoom = unit * (1 + .34 * (1 - finish))
      c.save()
      c.translate(0, h * (1 - clamp(ms / 260)) ** 2)
      c.canvas.style.opacity = String(1 - finish ** 3)
      c.fillStyle = '#fff8e4'
      c.fillRect(0, 0, w, h)
      c.fillStyle = '#34334a'
      c.beginPath()
      c.arc(x, 6, 2, 0, tau)
      c.fill()
      for (const sign of [-1, 1]) c.fillRect(x + sign * 18 - 4, 4.5, 8, 3)
      c.lineWidth = .7
      c.strokeStyle = '#7390aa66'
      c.strokeRect(5, 12, w - 10, h - 17)
      c.fillStyle = blue
      c.font = 'bold 9px monospace'
      c.fillText('A' + String(frame + 1).padStart(2, '0'), 8, h - 9)
      c.save()
      c.translate(x, cy)
      c.scale(zoom, zoom)
      if (ms < 1650) {
        c.strokeStyle = '#398ac580'
        c.lineWidth = .35
        c.beginPath()
        c.arc(0, 0, 9, 0, tau)
        c.moveTo(-14, 0)
        c.lineTo(14, 0)
        c.moveTo(0, -11)
        c.lineTo(0, 11)
        c.stroke()
        c.rotate(angle)
        c.strokeStyle = blue
        c.lineWidth = .78
        c.setLineDash([65 * clamp((ms - 180) / 370), 70])
        c.stroke(path)
        c.translate(Math.sin(frame + 1) * .55, Math.cos(frame) * .45)
        c.lineWidth = .26
        c.stroke(path)
        if (ms > 520 && ms < 1070) {
          c.setLineDash([55 * clamp((ms - 520) / 250), 70])
          c.strokeStyle = red
          c.lineWidth = .68
          c.stroke(new Path2D('M-6 -6 Q0 -15 7 -6 L4 -7 M7 -6 L7 -9 M-10 5 Q-5 11 1 7'))
        }
      } else {
        c.lineWidth = 1.5
        c.strokeStyle = '#212034'
        c.fillStyle = sunset
        c.save()
        c.beginPath()
        c.rect(-10, -10, 20 * clamp((ms - 1660) / 240), 20)
        c.clip()
        c.fill(path)
        c.restore()
        c.stroke(path)
      }
      c.restore()
      if (ms > 1840) {
        c.strokeStyle = '#b8772438'
        c.lineWidth = 3
        c.beginPath()
        c.arc(4, h - 5, 20, -1.6, .2)
        c.stroke()
        c.lineWidth = 1
        c.beginPath()
        c.arc(4, h - 5, 15, -1.3, .4)
        c.stroke()
      }
      if (ms > 1940) {
        const scale = 1 + .65 * (1 - clamp((ms - 1940) / 110))
        c.translate(w - 18, h - 15)
        c.rotate(-.29)
        c.scale(scale, scale)
        c.strokeStyle = c.fillStyle = red
        c.lineWidth = 1.7
        c.strokeRect(-12, -8, 24, 16)
        c.font = 'bold 13px sans-serif'
        c.textAlign = 'center'
        c.fillText('OK', 0, 5)
      }
      c.restore()
    }
  })
}
