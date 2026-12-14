import { clamp, tileScene } from './tileScene'

const tau = Math.PI * 2
const smooth = (n: number) => clamp(n) ** 2 * (3 - 2 * clamp(n))

// A missile swarm corkscrews in from both lower corners and every warhead ends on the star.
export function itanoCircus(button: HTMLElement, icon: Element, lighting: boolean) {
  tileScene(button, icon, 1830, (c, { w, h, x, y, ratio }) => {
    const size = Math.min(w, h)
    const space = c.createLinearGradient(0, 0, 0, h)
    space.addColorStop(0, '#050a1f')
    space.addColorStop(.6, '#11204e')
    space.addColorStop(1, '#24407c')
    const limbX = w * .5, limbY = h + size * 1.55, limbR = size * 1.85
    const planet = c.createRadialGradient(limbX, limbY - limbR * .4, limbR * .2, limbX, limbY, limbR)
    planet.addColorStop(0, '#2b8fb0')
    planet.addColorStop(1, '#123a63')

    const missiles = Array.from({ length: 12 }, (_, i) => {
      const side = i % 2 ? 1 : -1
      const launch = 140 + (i * 61) % 420
      const arrive = 1060 + (i * 97) % 340
      const start = [side < 0 ? -size * .1 : w + size * .1, h * (.7 + .35 * ((i * .37) % 1))] as const
      const high = [w * (.5 - side * (.1 + .25 * ((i * .53) % 1))), -h * (.25 + .3 * ((i * .29) % 1))] as const
      const swing = [x + side * size * (.5 + .4 * Math.cos(i * 2.1)), y + size * .55 * Math.sin(i * 1.3)] as const
      return { side, launch, flight: arrive - launch, start, high, swing, turns: 1.6 + (i % 3) * .5 }
    })
    const last = Math.max(...missiles.map(m => m.launch + m.flight))

    function position(m: typeof missiles[number], time: number) {
      const u = clamp((time - m.launch) / m.flight) ** 1.35
      const v = 1 - u
      const bx = v ** 3 * m.start[0] + 3 * v * v * u * m.high[0] + 3 * v * u * u * m.swing[0] + u ** 3 * x
      const by = v ** 3 * m.start[1] + 3 * v * v * u * m.high[1] + 3 * v * u * u * m.swing[1] + u ** 3 * y
      const r = size * .1 * Math.sin(Math.PI * u)
      const a = u * tau * m.turns + m.side * m.launch
      return [bx + r * Math.cos(a), by + r * Math.sin(a) * .7] as const
    }

    return (ctx, ms) => {
      const fade = smooth(ms / 260) * smooth((1780 - ms) / 360)
      ctx.clearRect(0, 0, w, h)
      ctx.globalAlpha = fade
      ctx.fillStyle = space
      ctx.fillRect(0, 0, w, h)
      for (let i = 0; i < 30; i++) {
        ctx.fillStyle = i % 5 ? '#c7d6ff88' : '#ffffffcc'
        ctx.fillRect(w * ((i * .618) % 1), h * ((i * .413) % 1) * .8, i % 6 ? 1 : 1.6, i % 6 ? 1 : 1.6)
      }
      ctx.fillStyle = planet
      ctx.beginPath()
      ctx.arc(limbX, limbY, limbR, 0, tau)
      ctx.fill()
      ctx.strokeStyle = '#8fe6ff66'
      ctx.lineWidth = 1.5
      ctx.stroke()

      // Smoke lingers behind each missile and widens as it ages.
      ctx.lineCap = 'round'
      for (const m of missiles) {
        if (ms < m.launch) continue
        for (let age = 0; age < 720; age += 24) {
          const t0 = ms - age, t1 = ms - age - 24
          if (t0 < m.launch) break
          const [ax, ay] = position(m, t0)
          const [bx, by] = position(m, Math.max(m.launch, t1))
          ctx.globalAlpha = fade * .6 * (1 - age / 720)
          ctx.strokeStyle = age < 60 ? '#fff4d6' : '#dfe7f5'
          ctx.lineWidth = .9 + age / 720 * 2.6
          ctx.beginPath()
          ctx.moveTo(ax, ay)
          ctx.lineTo(bx, by)
          ctx.stroke()
        }
      }
      ctx.globalAlpha = fade
      for (const m of missiles) {
        const flying = (ms - m.launch) / m.flight
        if (flying <= 0) continue
        if (flying < 1) {
          const [hx, hy] = position(m, ms)
          ctx.shadowColor = '#ffb35a'
          ctx.shadowBlur = lighting ? 5 * ratio : 0
          ctx.fillStyle = '#fffbe8'
          ctx.beginPath()
          ctx.arc(hx, hy, 1.4, 0, tau)
          ctx.fill()
          ctx.shadowBlur = 0
          continue
        }
        // Each hit leaves a short ring at the star.
        const hit = clamp((ms - m.launch - m.flight) / 320)
        if (hit < 1) {
          ctx.globalAlpha = fade * (1 - hit)
          ctx.strokeStyle = m.side < 0 ? '#ffd27a' : '#ff8a5c'
          ctx.lineWidth = 1.4 * (1 - hit) + .4
          ctx.beginPath()
          ctx.arc(x, y, size * (.04 + hit * .22), 0, tau)
          ctx.stroke()
          ctx.globalAlpha = fade
        }
      }

      const burst = clamp((ms - last) / 420)
      if (!burst) return
      if (lighting) {
        ctx.globalAlpha = .8 * Math.sin(Math.PI * Math.min(1, burst * 2.5))
        const flash = ctx.createRadialGradient(x, y, 0, x, y, size * (.3 + burst * 1.6))
        flash.addColorStop(0, '#fff6dc')
        flash.addColorStop(.4, '#ffb25c88')
        flash.addColorStop(1, '#ff7a3c00')
        ctx.fillStyle = flash
        ctx.fillRect(0, 0, w, h)
      }
      for (let i = 0; i < 24; i++) {
        const a = i * 2.4
        const r = size * (.18 + (i % 5) * .1) * (1 - (1 - burst) ** 3)
        ctx.globalAlpha = fade * (1 - burst)
        ctx.fillStyle = i % 3 ? '#ffd48a' : '#fff'
        ctx.fillRect(x + r * Math.cos(a), y + r * Math.sin(a) + 6 * burst ** 2, 1.5, 1.5)
      }
    }
  })
}
