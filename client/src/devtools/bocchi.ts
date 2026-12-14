import { clamp, tileScene } from './tileScene'

const pink = '#ff91bc'
const ease = (n: number) => clamp(n) ** 2 * (3 - 2 * clamp(n))

export function bocchi(button: HTMLElement, icon: Element) {
  // The outline jitters on held frames, then its tips give way at different speeds.
  const shiver = [0, 0, -.3, .4, 0, 0, -.6, .9, -.8, .4, -1.3, 1, -.6, 1.6, -1.5, 1.1, -1]
  const frames: Keyframe[] = shiver.map((dx, i) => ({
    transform: `translateX(${dx}px) rotate(${dx * 4}deg)`,
    offset: i * 27 / 1480, easing: 'steps(1)'
  }))
  const pose = (ms: number, y: number, sx: number, sy: number, skew: number) => ({
    offset: ms / 1480, transform: `translateY(${y}px) skewX(${skew}deg) scale(${sx}, ${sy})`,
    easing: 'ease-in-out'
  })
  frames.push(
    pose(460, 0, 1, 1, 0), pose(555, 2, .92, .91, -13),
    pose(740, 9, 1.4, .04, 20), pose(1100, 9, .8, .04, 0),
    pose(1190, 6, .72, .43, 9), pose(1290, -1.4, .9, 1.18, -5),
    pose(1390, .6, 1.08, .9, 2), pose(1480, 0, 1, 1, 0)
  )
  const line = icon.querySelector(':scope > .star-turn')!
  icon.querySelectorAll('.star-turn').forEach(el => el.animate(frames, 1480))
  line.animate([
    { fill: 'transparent', stroke: 'currentColor' },
    { fill: pink, stroke: pink, offset: .19 },
    { fill: pink, stroke: pink, offset: .76 },
    { fill: 'transparent', stroke: 'currentColor' }
  ], { delay: 320, duration: 1080 })

  tileScene(button, icon, 1480, (_, { x, y, w, h }) => {
    return (c, ms) => {
      c.clearRect(0, 0, w, h)
      c.save()
      c.translate(x, y)
      const melt = ease((ms - 480) / 280)
      const up = ease((ms - 1100) / 195)
      const pool = melt * (1 - up)
      c.fillStyle = pink
      // Thin strands join the sagging star to the puddle.
      for (const [dx, delay] of [[-7, 0], [3, 70], [9, 120]]) {
        const fall = ease((ms - 440 - delay) / 185)
        const width = 2.4 * fall * (1 - ease((ms - 650) / 115))
        c.beginPath()
        c.ellipse(dx, 6 + 4 * fall, width, 7 * fall, 0, 0, Math.PI * 2)
        c.fill()
      }
      if (pool) {
        c.save()
        c.translate(0, 14)
        c.scale(pool, pool)
        c.fill(new Path2D('M-22 0 Q-20 -4 -10 -3 Q-3 -7 5 -4 C15 -5 26 -1 18 2 Q11 5 5 3 C-4 7 -9 3 -14 3 Q-23 3 -22 0'))
        c.fillStyle = '#ffe3f1'
        c.beginPath()
        c.ellipse(-11, 0, 4, .9, -.08, 0, Math.PI * 2)
        c.fill()
        c.restore()
      }
      // Two clips bounce out of sync. The blue one is late getting back.
      for (const side of [-1, 1]) {
        const t = ms - (side > 0 ? 70 : 0)
        const fall = clamp((t - 465) / 330)
        const back = ease((t - 1030) / 290)
        const bounce = Math.sin(Math.PI * clamp((t - 795) / 190))
        c.save()
        c.globalAlpha = ease((t - 210) / 100) * (1 - back)
        c.translate(6 + (side * 22 - 6) * fall * (1 - back) + side * 3,
          -11 + 25 * fall ** 2 - 7 * Math.sin(Math.PI * fall) - 6 * bounce - 26 * back)
        c.rotate(side * (fall * 4.5 + bounce * .7 + back * 3))
        c.fillStyle = side < 0 ? '#ffda56' : '#59c9ee'
        c.fillRect(-2.6, -2.6, 5.2, 5.2)
        c.restore()
      }
      c.restore()
    }
  })
}
