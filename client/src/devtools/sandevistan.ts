import { clamp, starShape, foregroundScene } from './tileScene'

const echoes = ['#21ebff', '#28ffb0', '#a8fa36', '#ffe132', '#ff8844', '#ff408a']
const stops = [
  [0, 0, 0], [-.17, 4, -15], [-.35, -3, -32], [-.22, -9, -10],
  [-.06, -6, 8], [.1, 2, 20], [.26, 6, 38], [.35, -2, 54], [.17, -7, 68], [0, 0, 72]
]

export function sandevistan(button: HTMLElement, icon: Element) {
  const { path, unit } = starShape(icon)
  const ink = getComputedStyle(icon).color
  const land = 690
  icon.querySelector(':scope > .star-turn')!.animate([{ opacity: 0 }, { opacity: 0 }], land)
  foregroundScene(button, icon, 1140, (_, { w, h, x, y }) => {
    return (c, ms) => {
      c.clearRect(0, 0, w, h)
      function draw(index: number, color: string, alpha: number, solid: boolean) {
        const base = Math.floor(index)
        const [u, dy, angle] = stops[base].map((v, i) =>
          v + ((stops[base + 1]?.[i] ?? v) - v) * (index - base))
        c.save()
        c.translate(x + u * Math.min(w, 146), y + dy)
        c.rotate(angle * Math.PI / 180)
        const scale = unit * (1 - .32 * clamp((130 - w) / 48) * Math.min(1, index, stops.length - 1 - index))
        c.scale(scale, scale)
        c.lineWidth = 1.5
        c.strokeStyle = c.fillStyle = color
        if (solid) {
          c.globalAlpha = alpha * .5
          c.fill(path)
        }
        c.globalAlpha = alpha
        c.stroke(path)
        c.restore()
      }
      const step = Math.floor(ms * (stops.length - 1) / land)
      // Each afterimage holds a different frame, then catches up in a second burst.
      echoes.forEach((color, i) => {
        const hold = i + 2
        if (step <= hold) return
        const progress = clamp((ms - 735 - i * 41) / 184)
        const index = hold + progress * (stops.length - 1 - hold)
        draw(index, color, .86 * (1 - progress ** 3), true)
      })
      if (ms < land) draw(step, ink, 1, false)
    }
  })
}
