import { clamp, foregroundScene } from './tileScene'

const ease = (n: number) => clamp(n) ** 2 * (3 - 2 * clamp(n))

// Keep the sunset clip and outline together through each reaction.
function act(icon: Element, duration: number, poses: number[][]) {
  const frames = poses.map(([ms, x, y, angle, scale]) => ({
    transform: `translate(${x}px, ${y}px) rotate(${angle}deg) scale(${scale})`,
    offset: ms / duration, easing: 'ease-in-out'
  }))
  icon.querySelectorAll('.star-turn').forEach(el => el.animate(frames, duration))
}

export function tanakaDesu(button: HTMLElement, icon: Element) {
  const duration = 1520
  act(icon, duration, [
    [0, 0, 0, 0, 1], [190, -1, 0, -19, .94], [390, 1, 0, 18, .94],
    [565, 0, 0, 0, 1], [635, 0, 1.5, 0, .87], [840, 0, -1, 0, 1.28],
    [1120, 0, -.5, 0, 1.16], [duration, 0, 0, 0, 1]
  ])
  foregroundScene(button, icon, duration, (_, { x, y, w, h }) => {
    // 田中 in marker, with slightly uneven corners and a long final downstroke.
    const name = new Path2D('M-12 -5 L-11.6 5 M-12 -4.5 L-2 -5 -2.5 4.7 M-11 .2 L-3 -.4 M-7 -4.5 L-7 4 M-11.5 4.3 L-2.5 4 M1 -3 L1.6 2.5 M1 -2.8 L12 -3.4 11.4 2 M1.5 2 L11.6 1.4 M6.4 -6 Q6.8 -1 6.4 6')
    return (c, ms) => {
      c.clearRect(0, 0, w, h)
      if (ms < 370) return
      const drop = clamp((ms - 370) / 230)
      const t = Math.max(0, ms - 600)
      const leave = ease((ms - 1160) / 265)
      c.save()
      c.translate(x, -14 + (y + 14) * drop ** 2 + 3 * Math.sin(t / 52) * Math.exp(-t / 200))
      c.rotate(-.27 * (1 - drop) + .36 * Math.sin(t / 55) * Math.exp(-t / 260) - .055)
      c.scale(1 - leave, 1 - leave)
      c.translate(0, 7)
      c.fillStyle = '#fffdf5'
      c.strokeStyle = '#302941'
      c.lineJoin = c.lineCap = 'round'
      c.beginPath()
      c.roundRect(-16, -8, 32, 16, 1.6)
      c.fill()
      c.stroke()
      c.lineWidth = 1.45
      c.stroke(name)
      c.restore()
    }
  })
}

export function harapeko(button: HTMLElement, icon: Element) {
  const duration = 1570
  act(icon, duration, [
    [0, 0, 0, 0, 1], [270, -5, 3, -15, .66], [445, -9, 0, -8, .71],
    [530, -3, 2, 14, .82], [615, -8, -1, -6, .84],
    [700, -2, 2, 14, .92], [785, -7, -1, -6, .95],
    [870, 0, 2, 12, 1], [1000, 0, 0, 0, 1.23],
    [1170, 0, 0, -5, 1.08], [duration, 0, 0, 0, 1]
  ])
  icon.querySelector(':scope > .star-turn')!.animate([
    { fill: 'transparent' }, { fill: '#ff4136', offset: .33 },
    { fill: '#ff6143', offset: .67 }, { fill: 'transparent' }
  ], { delay: 800, duration: 720 })
  foregroundScene(button, icon, duration, (_, { x, y, w, h }) => {
    const cubes = [[-9, -3], [-3, -6], [1, -2], [6, -6], [10, -2], [0, -8]]
    return (c, ms) => {
      c.clearRect(0, 0, w, h)
      const enter = ease((ms - 90) / 320)
      const exit = ease((ms - 875) / 230)
      const bites = [530, 700, 870].filter(t => ms >= t).length
      c.save()
      c.translate(x + Math.min(24, x - 18) + w * (1 - enter + exit), y + 6)
      c.rotate(exit * .55)
      c.fillStyle = '#fff7ed'
      c.beginPath()
      c.ellipse(0, 0, 17, 5, 0, 0, Math.PI * 2)
      c.fill()
      c.strokeStyle = '#578fc7'
      c.lineWidth = 1.3
      c.stroke()
      if (bites < 3) {
        c.fillStyle = '#d73715'
        c.beginPath()
        c.ellipse(0, -1, 14 - 2 * bites, 5 - bites, 0, 0, Math.PI * 2)
        c.fill()
      }
      cubes.forEach(([dx, dy], i) => {
        const bite = Math.floor(i / 2)
        const fly = clamp((ms - 420 - bite * 170) / 110)
        if (fly === 1) return
        c.save()
        c.translate(dx * (1 - fly) - 25 * fly, dy - 9 * Math.sin(Math.PI * fly))
        c.rotate((i % 2 ? .25 : -.23) + fly * 2)
        c.fillStyle = '#ff992d'
        c.fillRect(-2.8, -2, 5.6, 6)
        c.fillStyle = '#fff2b0'
        c.fillRect(-2.8, -2, 5.6, 4)
        c.fillStyle = '#599046'
        c.fillRect(-1, -3, 3, 1.5)
        c.restore()
      })
      c.restore()
      for (const side of [-1, 1]) {
        const t = clamp((ms - 948 - side * 47) / 520)
        if (!t || t === 1) continue
        c.save()
        c.translate(x + side * (11 + 20 * t), y - 3 - 15 * t * t)
        c.globalAlpha = Math.sin(Math.PI * t)
        c.scale(side * (.5 + t), .5 + t)
        c.fillStyle = '#fff6ec'
        c.fill(new Path2D('M-10 3 Q-4 2 -4 -1 C-6 -5 0 -7 2 -4 C7 -6 10 2 5 3 Q3 7 -2 4Z'))
        c.restore()
      }
    }
  })
}
