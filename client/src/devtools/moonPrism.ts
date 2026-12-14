import { clamp, starShape, tileScene } from './tileScene'

const tau = Math.PI * 2
const ease = (n: number) => clamp(n) ** 2 * (3 - 2 * clamp(n))
const gold = '#ffcb39'
const shine = '#fff6b0'
const shadow = '#962353'

function disc(c: CanvasRenderingContext2D, r: number, color: string) {
  c.fillStyle = color
  c.beginPath()
  c.arc(0, 0, r, 0, tau)
  c.fill()
}

// Draw the far and near halves separately so each strip passes around the star.
function ribbons(c: CanvasRenderingContext2D, t: number, front: boolean) {
  for (const sign of [-1, 1]) {
    const point = (u: number) => {
      const a = u * tau * 1.25 - t * tau
      return { x: sign * Math.cos(a) * (31 - 13 * t), y: (u - .5) * 55, z: sign * Math.sin(a) }
    }
    const width = 4 + 8 * t
    const steps = Math.ceil(80 * t)
    for (let i = 0; i < steps;) {
      const first = i
      const near = point((i + .5) / 80).z >= 0
      while (i < steps && (point((i + .5) / 80).z >= 0) === near) i++
      if (near !== front) continue
      c.beginPath()
      for (let j = first; j <= i; j++) {
        const p = point(j / 80)
        c.lineTo(p.x, p.y - width / 2)
      }
      c.strokeStyle = front ? '#ffd0e1' : '#f45694'
      c.lineWidth = 1.3
      c.stroke()
      for (let j = i; j >= first; j--) {
        const p = point(j / 80)
        c.lineTo(p.x, p.y + width / 2)
      }
      c.fillStyle = front ? '#ff639f' : '#b92265'
      c.fill()
    }
  }
}

export function moonPrism(button: HTMLElement, icon: Element, lighting: boolean) {
  const star = starShape(icon)
  const crescent = new Path2D('M-26 -13 A29 29 0 1 0 26 -13 C26 22 -26 22 -26 -13Z')
  const loop = new Path2D('M0 0 Q28 -23 34 -15 Q38 -4 32 10 Q28 15 0 0Z')
  const tail = new Path2D('M1 0 Q13 12 27 17 L18 18 L16 26 Q6 20 1 0Z')
  tileScene(button, icon, 2760, (ctx, { w, h, x, y }) => {
    const sky = ctx.createLinearGradient(0, 0, 0, h)
    sky.addColorStop(0, '#151579')
    sky.addColorStop(1, '#822fc7')
    return (c, ms) => {
      const wide = Math.min(w, h) / 76
      const open = ease((ms - 950) / 330)
      const pose = ease((ms - 1980) / 250)
      const release = ease((ms - 2460) / 300)
      const wrap = clamp((ms - 320) / 660)
      c.clearRect(0, 0, w, h)
      c.canvas.style.opacity = String(ease(ms / 210) * (1 - release))
      c.fillStyle = pose ? '#ff62a8' : sky
      c.fillRect(0, 0, w, h)
      c.save()
      c.translate(x, h / 2 + (y - h / 2) * release)
      if (pose) {
        c.save()
        c.rotate(ms / 2600)
        c.fillStyle = '#ff9aca'
        for (let i = 0; i < 22; i++) {
          c.rotate(tau / 22)
          c.beginPath()
          c.moveTo(0, 0)
          c.lineTo(w + h, 0)
          c.lineTo(w + h, (w + h) * .14)
          c.fill()
        }
        c.restore()
      }
      const zoom = ms < 950 ? 1 : 1.54 - .66 * pose
      c.scale(wide * zoom, wide * zoom)
      if (ms < 950 || pose) {
        c.save()
        c.rotate(ms < 950 ? -3 * (1 - ease(ms / 480)) : 0)
        if (pose) c.scale(1.24, 1.24)
        c.fillStyle = gold
        c.fill(crescent)
        c.strokeStyle = shine
        c.lineWidth = 1.3
        c.stroke(crescent)
        c.restore()
      }
      if (ms < 950) ribbons(c, wrap, false)
      else {
        for (const side of [-1, 1]) {
          c.save()
          c.scale(side * open, 1)
          c.fillStyle = '#bf1746'
          c.strokeStyle = shadow
          c.fill(tail)
          c.stroke(tail)
          c.fillStyle = '#ff214b'
          c.fill(loop)
          c.stroke(loop)
          c.fillStyle = '#a50e45'
          c.fill(new Path2D('M5 0 Q32 -10 32 1 Q30 9 5 0'))
          c.fillStyle = '#ff9aad'
          c.fill(new Path2D('M14 -7 Q31 -20 32 -13 Q26 -15 14 -7'))
          const ornament = ease((ms - 1460) / 340)
          c.scale(ornament, 1)
          c.fillStyle = gold
          c.fill(new Path2D('M0 -12 Q13 -21 29 -21 Q15 -17 0 -7Z'))
          c.restore()
        }
        const snap = ease((ms - 1090) / 250)
        c.save()
        c.scale(snap, snap)
        disc(c, 15, shadow)
        disc(c, 14, shine)
        disc(c, 12.5, gold)
        disc(c, 10.6, '#cd1a62')
        if (ms > 1710) {
          c.translate(0, -14)
          disc(c, 4.3, shine)
          disc(c, 3.2, '#ec1241')
          c.translate(-1, -1)
          disc(c, 1, '#fff')
        }
        c.restore()
      }
      c.save()
      const scale = ms < 950 ? 1.65 : 1.04
      c.scale(scale, scale)
      c.fillStyle = ms < 950 ? '#fff' : shine
      c.fill(star.path)
      c.restore()
      if (ms < 950) ribbons(c, wrap, true)
      if (lighting && ms > 1280 && ms < 1650) {
        c.save()
        c.beginPath()
        c.arc(0, 0, 14, 0, tau)
        c.clip()
        c.rotate(.45)
        c.fillStyle = '#ffffffbd'
        c.fillRect((ms - 1280) / 10 - 21, -20, 5, 40)
        c.restore()
      }
      if (lighting && pose) {
        for (let i = 0; i < 7; i++) {
          const a = i * 2.4
          const s = 5 * Math.max(0, Math.sin(Math.floor((ms - 1990) / 65) * .7 + i))
          c.save()
          c.translate(35 * Math.cos(a), 29 * Math.sin(a))
          c.scale(s, s)
          c.fillStyle = '#fff'
          c.fill(new Path2D('M0 -1 L.2 -.2 1 0 .2 .2 0 1 -.2 .2 -1 0 -.2 -.2Z'))
          c.restore()
        }
      }
      c.restore()
    }
  })
}
