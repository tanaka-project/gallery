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

// Two ribbons wind around the same spindle, half a turn apart. A full wrap
// overlaps the previous turn. The two free ends then peel away into the bow.
function ribbons(c: CanvasRenderingContext2D, ms: number, front: boolean) {
  for (const side of [-1, 1]) {
    const wind = ease((ms - 360 - side * 65) / 1350)
    const peel = ease((ms - 1790 - side * 55) / 740)
    if (!wind || peel === 1) continue
    const radius = 19 + 10 * (1 - wind)
    const phase = 1.4 * (1 - wind) + .55 * peel
    const steps = 160
    const point = (i: number) => {
      const t = i / steps
      const angle = tau * 2 * t + phase
      const lead = ease((wind - t) * 7)
      const curve = Math.sin(t * Math.PI)
      const flare = Math.sin(peel * Math.PI)
      const x = side * (radius * (.55 + .52 * curve) * Math.cos(angle) + flare * (curve - .5) * 19)
      const y = 19 - 38 * t + 3 * Math.sin(angle) * (1 - wind) + 8 * flare * Math.sin(t * tau + side)
      const width = (4 + 10 * lead) * (.8 + .2 * curve) * (1 - .52 * peel)
      return { x: x + side * peel * 33, y: y * (1 - peel) + side * 4 * peel,
        width, near: side * Math.sin(angle) > 0 }
    }
    c.save()
    c.globalAlpha = 1 - ease((peel - .48) / .52)
    c.rotate(side * (.16 * Math.sin(wind * Math.PI) + peel * .23) - .14 * wind)
    for (let i = 0; i < wind * steps;) {
      const first = i
      const near = point(i + .5).near
      while (i < wind * steps && point(i + .5).near === near) i++
      if (near !== front) continue
      const edge = (fraction: number, reverse = false) => {
        for (let j = first; j <= i; j++) {
          const p = point(reverse ? first + i - j : j)
          c.lineTo(p.x, p.y + fraction * p.width)
        }
      }
      const satin = c.createLinearGradient(-radius + side * peel * 33, 0, radius + side * peel * 33, 0)
      satin.addColorStop(0, '#ab154e')
      satin.addColorStop(.24, '#f83c85')
      satin.addColorStop(.47 + side * .17 * wind, '#ffb2da')
      satin.addColorStop(.78, '#ff548d')
      satin.addColorStop(1, '#ad184b')
      c.beginPath()
      edge(-.5)
      edge(.5, true)
      c.fillStyle = front ? satin : shadow
      c.fill()
      c.beginPath()
      edge(.45)
      c.strokeStyle = front ? '#ffe5eb' : '#dc427e'
      c.lineWidth = .9
      c.stroke()
    }
    c.restore()
  }
}

export function moonPrism(button: HTMLElement, icon: Element, lighting: boolean) {
  const star = starShape(icon)
  const ink = getComputedStyle(icon).color
  const crescent = new Path2D('M-26 -13 A29 29 0 1 0 26 -13 C26 22 -26 22 -26 -13Z')
  const loop = new Path2D('M0 0 Q28 -23 34 -15 Q38 -4 32 10 Q28 15 0 0Z')
  const tail = new Path2D('M1 0 Q13 12 27 17 L18 18 L16 26 Q6 20 1 0Z')
  const fold = new Path2D('M5 0 Q32 -10 32 1 Q30 15 5 0')
  const rim = new Path2D('M14 -7 Q31 -20 32 -13 Q26 -15 14 -7')
  const glint = new Path2D('M0 -1 L.2 -.2 1 0 .2 .2 0 1 -.2 .2 -1 0 -.2 -.2Z')
  tileScene(button, icon, 4100, (ctx, { w, h, x, y }) => {
    const sky = ctx.createLinearGradient(0, 0, 0, h)
    sky.addColorStop(0, '#171477')
    sky.addColorStop(1, '#8644cc')
    const unit = Math.min(w, h) / 76
    return (c, ms) => {
      const lift = ease(ms / 740)
      const pink = ease((ms - 1650) / 930)
      const magic = ease((ms - 1660) / 180)
      const settle = ease((ms - 3060) / 780)
      const leave = ease((ms - 2990) / 670)
      const finish = ease((ms - 3820) / 280)
      const zoom = 1 + .21 * ease((ms - 520) / 1100) - .31 * ease((ms - 1850) / 960)
      const scale = unit * zoom
      c.clearRect(0, 0, w, h)
      c.canvas.style.opacity = String(ease(ms / 220) * (1 - finish))
      c.fillStyle = sky
      c.fillRect(0, 0, w, h)
      c.save()
      c.translate(x, y + (h / 2 - y) * lift * (1 - settle))
      if (pink) {
        c.save()
        c.globalAlpha = pink
        c.fillStyle = '#ff67aa'
        c.fillRect(-w, -h, w * 2, h * 2)
        c.rotate(ms / 4100)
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
      c.scale(scale, scale)
      c.save()
      const moon = (.65 + .52 * lift) * (1 - leave)
      c.rotate(-1.35 * (1 - lift) + .35 * Math.sin(ms / 500) * (1 - pink))
      c.scale(moon, moon)
      c.fillStyle = gold
      c.fill(crescent)
      c.strokeStyle = shine
      c.lineWidth = 1.3
      c.stroke(crescent)
      c.restore()
      ribbons(c, ms, false)
      for (const side of [-1, 1]) {
        const open = ease((ms - 1790 - side * 55) / 770)
        const unfurl = Math.sin(open * Math.PI)
        const bow = open * (1 - leave)
        if (!bow) continue
        c.save()
        c.scale(side * bow * (1 + .23 * unfurl), bow)
        c.rotate(.45 * unfurl - .08 * Math.sin(ms / 260))
        c.save()
        c.rotate(-.8 * unfurl + .15 * Math.sin(ms / 180 + side))
        c.fillStyle = '#bf1746'
        c.strokeStyle = shadow
        c.fill(tail)
        c.stroke(tail)
        c.restore()
        c.fillStyle = '#ff214b'
        c.strokeStyle = shadow
        c.fill(loop)
        c.stroke(loop)
        c.fillStyle = '#a50e45'
        c.fill(fold)
        c.fillStyle = '#ff9aad'
        c.fill(rim)
        c.restore()
      }
      c.save()
      const jewel = magic * (1 - ease((ms - 3220) / 460))
      c.scale(jewel, jewel)
      disc(c, 15, shadow)
      disc(c, 14, shine)
      disc(c, 12.5, gold)
      disc(c, 10.6, '#cd1a62')
      c.restore()

      // One continuous silhouette from blue to gold to the SVG's sunset fill.
      c.save()
      const base = 1 + .65 * lift * (1 - magic)
      const size = base + (star.unit / scale - base) * (1 - lift + settle)
      c.scale(size, size)
      c.rotate(.26 * Math.sin(ms / 330) * (1 - magic))
      const blue = c.createLinearGradient(0, -9, 0, 9)
      blue.addColorStop(0, '#98f5ff')
      blue.addColorStop(.5, '#529afa')
      blue.addColorStop(1, '#4755cb')
      c.fillStyle = magic ? shine : blue
      c.fill(star.path)
      c.lineWidth = 1.5
      c.strokeStyle = magic ? ink : '#c7ffff'
      c.globalAlpha = magic ? settle : .9
      if (!magic) c.stroke(star.path)
      if (settle) {
        const sunset = c.createLinearGradient(0, -11.82, 0, 12.18)
        sunset.addColorStop(0, 'hsl(6 84% 75%)')
        sunset.addColorStop(1, 'hsl(355 75% 66%)')
        c.fillStyle = sunset
        c.fill(star.path)
        c.stroke(star.path)
      }
      c.restore()
      ribbons(c, ms, true)
      if (lighting && ms > 2320 && ms < 2820) {
        c.save()
        c.beginPath()
        c.arc(0, 0, 14, 0, tau)
        c.clip()
        c.rotate(.45)
        c.fillStyle = '#ffffffbd'
        c.fillRect((ms - 2320) / 13 - 21, -20, 5, 40)
        c.restore()
      }
      if (lighting && pink && !leave) {
        for (let i = 0; i < 7; i++) {
          const a = i * 2.4
          const s = 5 * Math.sin(Math.PI * clamp((ms - 2170 - i * 76) / 480))
          c.save()
          c.translate(35 * Math.cos(a), 29 * Math.sin(a))
          c.scale(s, s)
          c.fillStyle = '#fff'
          c.fill(glint)
          c.restore()
        }
      }
      c.restore()
    }
  })
}
