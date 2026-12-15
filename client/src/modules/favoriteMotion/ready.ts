import { clamp, sceneStar, tileScene } from './tileScene'

const colors = ['#ff4366', '#53a7ff', '#ffd73b', '#64ffbd', '#ff87df', '#ae83ff', '#ff9749']
const tau = Math.PI * 2

export function ready(button: HTMLElement, icon: Element, light: boolean) {
  tileScene(button, icon, 2840, (c, { w, h, x, y }) => {
    const star = sceneStar(button, icon, c)
    const floor = Math.max(y + 17, h * .59)
    const sky = c.createLinearGradient(0, 0, 0, floor)
    sky.addColorStop(0, '#0b0826')
    sky.addColorStop(.8, '#482475')
    sky.addColorStop(1, '#e44fa2')
    const fans = Array.from({ length: Math.ceil(w / 6) * 2 }, (_, i) => ({
      px: (i * 6.2) % w, row: Math.floor(i * 6.2 / w),
      phase: Math.random() * tau, length: 6 + Math.random() * 5,
      color: colors[Math.floor(Math.random() * colors.length)]
    }))
    return (c, ms) => {
      const hit = clamp((ms - 1220) / 230)
      const fade = clamp((ms - 2320) / 490)
      const cy = y + (floor - 17 - y) * (1 - hit)
      c.canvas.style.opacity = String(clamp(ms / 230) * (1 - fade))
      c.fillStyle = sky
      c.fillRect(0, 0, w, h)
      // LED risers and the lip of the stage.
      c.fillStyle = '#130f36'
      c.fillRect(0, floor, w, h)
      for (let i = 0; i < w; i += 5) {
        c.fillStyle = colors[Math.floor(i / 15 + ms / 200) % colors.length]
        c.globalAlpha = .45 + hit * .55
        c.fillRect(i, floor + 1, 4, 2)
        c.globalAlpha = .2 + hit * .25
        for (let j = 0; j < 3; j++) c.fillRect(i, floor - 6 - j * 4, 3, 2)
      }
      c.globalAlpha = 1
      c.save()
      c.globalCompositeOperation = 'lighter'
      for (const sign of [-1, 1]) {
        const lamp = x + sign * w * .38
        const sweep = clamp((ms - 210) / 1030)
        const target = x + sign * w * .46 * Math.cos(sweep * Math.PI * 1.5)
        const aim = lamp + (target - lamp) * floor / cy
        const beam = c.createLinearGradient(lamp, 0, aim, floor)
        beam.addColorStop(0, sign > 0 ? '#69caff' : '#ff81cd')
        beam.addColorStop(1, '#ffc9ff44')
        c.globalAlpha = clamp((ms - 160) / 220) * (.68 + hit * .3)
        c.fillStyle = beam
        c.beginPath()
        c.moveTo(lamp - 2, 0)
        c.lineTo(lamp + 2, 0)
        c.lineTo(aim + 21, floor)
        c.lineTo(aim - 21, floor)
        c.fill()
      }
      if (light && hit) {
        const halo = c.createRadialGradient(x, cy, 1, x, cy, 36)
        halo.addColorStop(0, '#fffac2')
        halo.addColorStop(1, '#ff509900')
        c.fillStyle = halo
        c.globalAlpha = .52 + .48 * Math.sin(hit * Math.PI)
        c.fillRect(0, 0, w, h)
      }
      c.restore()
      star(x, cy, 1 + .26 * Math.sin(hit * Math.PI), 0, hit, fade >= .5)
      // Each row has its own idle rhythm. The cheer travels out from centre.
      c.lineCap = 'round'
      for (const { px, row, phase, length, color } of fans) {
        const beat = ms - 1240 - Math.abs(px - x) * 5 - row * 95
        const lift = clamp(beat / 140) * (.68 + .32 * Math.sin(beat / 85))
        const sway = Math.sin(ms / 210 + phase)
        const py = h - 10 + row * 9 + sway * 1.6 + 21 * (1 - clamp(ms / 460))
        c.fillStyle = row ? '#08061d' : '#201441'
        c.beginPath()
        c.arc(px, py, 4, 0, tau)
        c.fill()
        c.fillRect(px - 4, py, 8, 14)
        const base = py - 1 - lift * 7
        c.strokeStyle = c.fillStyle
        c.lineWidth = 2.7
        c.beginPath()
        c.moveTo(px + 2, py + 4)
        c.lineTo(px + 3, base)
        c.stroke()
        c.beginPath()
        c.moveTo(px + 3, base)
        c.lineTo(px + 3 + 4 * sway, base - length)
        c.strokeStyle = color
        c.globalAlpha = .45 + .55 * lift
        c.lineWidth = 2.7
        if (light) { c.shadowBlur = 5; c.shadowColor = color }
        c.stroke()
        c.shadowBlur = 0
        c.lineWidth = .95
        c.strokeStyle = '#fff'
        c.stroke()
        c.globalAlpha = 1
      }
    }
  })
}
