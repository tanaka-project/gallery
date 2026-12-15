type Frame = (ctx: CanvasRenderingContext2D, ms: number) => void
type Tile = { w: number, h: number, x: number, y: number, ratio: number }

export function clamp(n: number) {
  return Math.min(1, Math.max(0, n))
}

// The central 20 SVG units are the icon. The rest is motion clearance.
export function starBounds(icon: Element) {
  const box = icon.getBoundingClientRect()
  const size = box.width * 20 / (icon as SVGSVGElement).viewBox.baseVal.width
  return { width: size, height: size, left: box.left + (box.width - size) / 2,
    top: box.top + (box.height - size) / 2 }
}

// Each scene owns the full tile but ends at the actual icon centre. Extra layers leave with it.
export function tileScene(button: HTMLElement, icon: Element, duration: number,
  prepare: (ctx: CanvasRenderingContext2D, tile: Tile) => Frame, layers: Element[] = [], bleed = 0) {
  const sky = document.createElement('canvas')
  const ctx = sky.getContext('2d')
  if (!ctx) return
  sky.setAttribute('aria-hidden', 'true')
  sky.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;border-radius:inherit;pointer-events:none;z-index:1'
  if (bleed) {
    sky.style.left = `-${bleed}px`
    sky.style.width = `calc(100% + ${2 * bleed}px)`
    sky.style.borderRadius = '0'
  }
  button.append(sky)
  const bounds = button.getBoundingClientRect()
  const star = starBounds(icon)
  const w = bounds.width + 2 * bleed, h = bounds.height
  const x = bleed + star.left - bounds.left + star.width / 2
  const y = star.top - bounds.top + star.height * .541
  const ratio = window.devicePixelRatio
  sky.width = Math.round(w * ratio)
  sky.height = Math.round(h * ratio)
  ctx.scale(ratio, ratio)
  const draw = prepare(ctx, { w, h, x, y, ratio })
  // Tie the canvas lifetime to the icon so ignite() cancels both on removal.
  const clock = icon.animate([{ opacity: 1 }, { opacity: 1 }], duration)
  let frame = 0
  function stop() {
    cancelAnimationFrame(frame)
    sky.remove()
    layers.forEach(layer => layer.remove())
  }
  clock.finished.then(stop, stop)
  function tick() {
    if (!button.isConnected) return clock.cancel()
    draw(ctx!, Number(clock.currentTime))
    frame = requestAnimationFrame(tick)
  }
  tick()
  return clock
}

// The favorite icon's own outline, centred on its visual middle. `unit` is pixels per viewBox unit,
// `outer` the distance from the centre to a point in viewBox units and `inner` the notch depth as a share of it.
export function starShape(icon: Element) {
  const d = document.querySelector('#favorite-shape')?.getAttribute('d') ?? ''
  const path = new Path2D()
  path.addPath(new Path2D(d), new DOMMatrix().translate(-14, -10.82))
  return { path, unit: starBounds(icon).width / 20, outer: 8.8, inner: .58 }
}

// Transparent SR effects can borrow half the tile gap on each side.
export function foregroundScene(button: HTMLElement, icon: Element, duration: number,
  prepare: (ctx: CanvasRenderingContext2D, tile: Tile) => Frame) {
  const gap = parseFloat(getComputedStyle(document.documentElement).fontSize) * .5
  tileScene(button, icon, duration, prepare, [], gap / 2)
}

// Draw a travelling star in icon units so it can settle exactly over the SVG.
export function sceneStar(button: HTMLElement, icon: Element, c: CanvasRenderingContext2D) {
  const { path, unit } = starShape(icon)
  const style = getComputedStyle(button)
  const sunset = c.createLinearGradient(0, -11.82, 0, 12.18)
  sunset.addColorStop(0, style.getPropertyValue('--g-top'))
  sunset.addColorStop(1, style.getPropertyValue('--g-bot'))
  const outline = style.color
  return (x: number, y: number, scale: number, angle: number, lit: number, settled: boolean) => {
    c.save()
    c.translate(x, y)
    c.rotate(angle)
    c.scale(unit * scale, unit * scale)
    c.fillStyle = '#381e58'
    c.fill(path)
    c.globalAlpha = lit
    c.fillStyle = sunset
    c.fill(path)
    c.globalAlpha = 1
    c.lineWidth = 1.5
    c.strokeStyle = settled ? outline : '#fff'
    c.stroke(path)
    c.restore()
  }
}
