// The tile crops the sky. Only the orbit needs to fit the shorter side.
export function twinkle(button: HTMLElement, icon: Element, colors: string[], lighting: boolean) {
  const sky = document.createElement('canvas')
  const ctx = sky.getContext('2d')
  if (!ctx) return
  sky.setAttribute('aria-hidden', 'true')
  sky.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;border-radius:inherit;pointer-events:none;z-index:1'
  button.append(sky)
  const bounds = button.getBoundingClientRect()
  const star = icon.getBoundingClientRect()
  const w = bounds.width, h = bounds.height
  const x = star.left - bounds.left + star.width / 2
  const y = star.top - bounds.top + star.height * .541
  const radius = Math.min(w, h) * .32
  const ratio = window.devicePixelRatio
  sky.width = Math.round(w * ratio)
  sky.height = Math.round(h * ratio)
  ctx.scale(ratio, ratio)
  const nebula = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.hypot(w, h) / 2)
  nebula.addColorStop(0, '#463585')
  nebula.addColorStop(.55, '#182660')
  nebula.addColorStop(1, '#080d30')

  // Tie the canvas lifetime to the icon so ignite() cancels both on removal.
  const clock = icon.animate([{ opacity: 1 }, { opacity: 1 }], 2450)
  let frame = 0
  function stop() {
    cancelAnimationFrame(frame)
    sky.remove()
  }
  clock.finished.then(stop, stop)
  const clamp = (n: number) => Math.min(1, Math.max(0, n))
  function draw(c: CanvasRenderingContext2D, ms: number) {
    const collapse = clamp((ms - 1210) / 490) ** 2
    const cx = w / 2 + (x - w / 2) * collapse
    const cy = h / 2 + (y - h / 2) * collapse
    const burst = clamp((ms - 1650) / 800)
    const fade = clamp(ms / 260) * clamp((2020 - ms) / 360)
    c.clearRect(0, 0, w, h)
    c.globalAlpha = fade
    c.fillStyle = nebula
    c.fillRect(0, 0, w, h)

    function point(i: number, time: number) {
      const t = clamp((time - 120 - i * 95) / 610)
      const angle = (i * 2 - .5) * Math.PI / 5 - 1.65 * (1 - t) ** 2
        + clamp((time - 1100) / 600) ** 2 * Math.PI * .8
      const r = (radius + Math.hypot(w, h) * .65 * (1 - t) ** 2) * (1 - collapse)
      return [cx + Math.cos(angle) * r, cy + Math.sin(angle) * r] as const
    }
    function sparkle(px: number, py: number, size: number, color: string) {
      c.fillStyle = color
      c.beginPath()
      for (let k = 0; k < 8; k++) {
        const a = k * Math.PI / 4
        const r = k % 2 ? size * .29 : size
        c.lineTo(px + Math.cos(a) * r, py + Math.sin(a) * r)
      }
      c.closePath()
      c.fill()
    }
    for (let i = 0; i < 38; i++) {
      c.globalAlpha = fade * (.45 + .35 * Math.sin(i + ms / 220))
      sparkle(w * ((i * .618) % 1), h * ((i * .413) % 1), i % 4 ? 1 : 2, '#fff')
    }
    colors.forEach((color, i) => {
      const [px, py] = point(i, ms)
      c.strokeStyle = color
      for (let j = 0; j < 14; j++) {
        c.globalAlpha = fade * (1 - j / 14)
        c.lineWidth = 2.4 * (1 - j / 14)
        c.beginPath()
        c.moveTo(...point(i, ms - j * 13))
        c.lineTo(...point(i, ms - (j + 1) * 13))
        c.stroke()
      }
      const link = clamp((ms - 850 - i * 75) / 200)
      const [nx, ny] = point((i + 1) % colors.length, ms)
      c.globalAlpha = fade
      c.lineWidth = 1.2
      c.beginPath()
      c.moveTo(px, py)
      c.lineTo(px + (nx - px) * link, py + (ny - py) * link)
      c.stroke()
      c.shadowColor = color
      c.shadowBlur = lighting ? 8 * ratio : 0
      sparkle(px, py, radius * .34, color)
      sparkle(px, py, radius * .14, '#fff')
      c.shadowBlur = 0
    })
    if (!burst) return
    if (lighting) {
      c.globalAlpha = .85 * Math.sin(Math.PI * Math.min(1, burst * 3))
      const flash = c.createRadialGradient(x, y, 0, x, y, radius * (1 + burst * 6))
      flash.addColorStop(0, '#fff')
      flash.addColorStop(1, '#fff0')
      c.fillStyle = flash
      c.fillRect(0, 0, w, h)
    }
    for (let i = 0; i < 27; i++) {
      const a = i * 2.4
      const r = radius * (.7 + (i % 7) * .32) * (1 - (1 - burst) ** 3)
      c.globalAlpha = Math.sin(Math.PI * Math.sqrt(burst))
      sparkle(x + r * Math.cos(a), y + r * Math.sin(a) + 10 * burst ** 2,
        (2 + i % 3) * (1 - burst), colors[i % 5])
    }
  }
  function tick() {
    if (!button.isConnected) return clock.cancel()
    draw(ctx!, Number(clock.currentTime))
    frame = requestAnimationFrame(tick)
  }
  tick()
}
