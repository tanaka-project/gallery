import { clamp, starShape, tileScene } from './tileScene'

const red = '#ee173c'
const black = '#18151d'
const paper = '#fff7df'
const ease = (n: number) => clamp(n) ** 2 * (3 - 2 * clamp(n))

export function seizonSenryaku(button: HTMLElement, icon: Element) {
  const star = starShape(icon)
  tileScene(button, icon, 2350, (_, { w, h, x, y }) => {
    const r = Math.min(w, h) * .28
    const apple = new Path2D('M0 -.68 C-1.18 -1.32 -1.22 .48 -.46 .92 Q-.25 1 0 .88 Q.25 1 .46 .92 C1.22 .48 1.18 -1.32 0 -.68Z')
    const leaf = new Path2D('M0 -.68 Q.05 -1.29 .62 -1.23 Q.5 -.72 0 -.68')
    const cut = new Path2D('M0 -1.3 L0 -.25 L-.12 -.1 L.12 .1 L0 .25 V1.3')
    const cy = h * .54
    return (c, ms) => {
      c.clearRect(0, 0, w, h)
      c.save()
      const fade = clamp((2350 - ms) / 270)
      c.beginPath()
      c.rect(0, 0, w * ease(ms / 200), h)
      c.clip()
      c.globalAlpha = fade
      c.fillStyle = paper
      c.fillRect(0, 0, w, h)
      const split = ease((ms - 1500) / 470)
      const map = 1 - ease((ms - 830) / 270)
      if (map) {
        c.globalAlpha = map
        c.fillStyle = black
        c.fillRect(0, 0, w, 16)
        c.fillStyle = paper
        for (let i = 0; i < w / 12 + 2; i++) {
          const p = i * 12 + Math.floor(ms / 60) * 3 % 12 - 12
          c.fill(new Path2D(`M${p} 4 h4 l4 4 -4 4 h-4 l4 -4Z`))
        }
        c.strokeStyle = black
        c.lineWidth = 2
        c.stroke(new Path2D(`M-5 ${cy - 11} H${x} l19 19 H${w} M${x - 13} ${h} v-17 l20 -20 V16`))
        const travel = ease((ms - 170) / 690)
        c.save()
        c.beginPath()
        c.rect(0, 0, w * travel, h)
        c.clip()
        c.strokeStyle = red
        c.lineWidth = 5
        c.stroke(new Path2D(`M0 ${cy + 12} H${x - 19} l19 -12 H${w}`))
        for (let i = -4; i <= 4; i++) {
          c.beginPath()
          c.arc(x + i * 23, cy + (i < 0 ? 12 : 0), i ? 4 : 7, 0, 2 * Math.PI)
          c.fill()
          c.strokeStyle = i ? black : red
          c.lineWidth = 2
          c.stroke()
        }
        c.restore()
      }
      const center = cy + (y - cy) * split
      c.globalAlpha = fade * ease((ms - 680) / 180)
      c.save()
      c.translate(x, center)
      c.scale(star.unit, star.unit)
      c.fillStyle = red
      c.fill(star.path)
      c.strokeStyle = black
      c.lineWidth = 1.5
      c.stroke(star.path)
      c.restore()
      if (ms > 740) {
        const draw = ease((ms - 740) / 420)
        for (const side of [-1, 1]) {
          c.save()
          c.translate(x + side * split * (w / 2 + r), center)
          c.scale(side * r, r)
          c.rotate(split * .65)
          c.lineWidth = .16
          c.strokeStyle = c.fillStyle = red
          c.beginPath()
          c.rect(-.01, -1.4, 1.4, 2.8)
          c.clip()
          c.setLineDash([6 * draw, 8])
          c.stroke(apple)
          c.globalAlpha = ease((ms - 1110) / 170)
          c.fill(apple)
          if (side === 1) c.fill(leaf)
          c.restore()
        }
        if (ms > 1330 && !split) {
          c.save()
          c.translate(x, center)
          c.scale(r, r)
          c.strokeStyle = paper
          c.lineWidth = .06
          c.setLineDash([3 * clamp((ms - 1330) / 160), 4])
          c.stroke(cut)
          c.restore()
        }
      }
      c.restore()
    }
  })
}
