// Display-only Canvas 2D. Cross-origin images may taint these surfaces. We
// never read pixels, export the canvas or upload it as a WebGL texture.
type Context = CanvasRenderingContext2D
const width = 300
const height = 408
const paper = '#faf7ef'

function surface(w: number, h: number) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  return canvas.getContext('2d')
}

// Prepare each side once, not once per strip of the moving sheet. Keep
// blurred content out of the full-size page even without canvas filters.
function page(image: HTMLImageElement | undefined, side: 'left' | 'right' | 'cover') {
  const cover = side === 'cover'
  const ctx = surface(width, height)
  if (!ctx) return
  ctx.fillStyle = paper
  ctx.fillRect(0, 0, width, height)
  if (image) {
    const w = image.naturalWidth
    const h = image.naturalHeight
    const margin = cover ? 4 : 15
    const scale = (cover ? Math.max : Math.min)((width - 2 * margin) / w, (height - 2 * margin) / h)
    let source: CanvasImageSource = image
    if (image.classList.contains('blurred')) {
      const tiny = surface(6, 8)
      if (!tiny) return
      tiny.drawImage(image, 0, 0, 6, 8)
      source = tiny.canvas
    }
    ctx.save()
    ctx.beginPath()
    ctx.rect(margin, margin, width - margin * 2, height - margin * 2)
    ctx.clip()
    ctx.drawImage(source, (width - w * scale) / 2, cover ? margin : (height - h * scale) / 2, w * scale, h * scale)
    ctx.restore()
  } else {
    ctx.fillStyle = '#e6dfd0'
    for (let y = 12; y < height; y += 16) {
      for (let x = 8 + (y % 32 === 12 ? 0 : 8); x < width; x += 16) ctx.fillRect(x, y, 2, 2)
    }
    ctx.fillStyle = '#eb7776'
    ctx.fillRect(34, 0, 16, 95)
    ctx.beginPath()
    ctx.moveTo(34, 95)
    ctx.lineTo(42, 87)
    ctx.lineTo(50, 95)
    ctx.fillStyle = paper
    ctx.fill()
  }
  // Print the gutter on the paper so a turning leaf covers it, too.
  const spine = side === 'left' ? width : 0
  const gutter = ctx.createLinearGradient(spine, 0, spine ? width - 18 : 18, 0)
  gutter.addColorStop(0, '#59482d38')
  gutter.addColorStop(1, '#59482d00')
  ctx.fillStyle = gutter
  ctx.fillRect(spine ? width - 18 : 0, 0, 18, height)
  return ctx.canvas
}

// Work in coordinates perpendicular to the fold. The flat recto runs up
// to the cylinder, the curled section projects to r*sin(angle), and the
// flat verso continues to the left. Only the narrow bend needs tessellation.
function turn(ctx: Context, front: HTMLCanvasElement, back: HTMLCanvasElement, t: number, y: number) {
  if (t <= 0) return ctx.drawImage(front, 0, 0)
  if (t >= 1) return ctx.drawImage(back, -width, 0)
  const bend = Math.sin(Math.PI * t)
  const angle = (y - .5) * .55 * bend
  const radius = width * .13 * bend
  // Keep the crease beyond the binding, but let the free edge reach
  // the centre halfway through the turn (including the arc length).
  const start = Math.max(Math.abs(Math.sin(angle)) * height / 2, width * (1 - t) - Math.PI * radius / 2)
  const extent = width * 2
  ctx.save()
  ctx.translate(0, height / 2)
  ctx.rotate(angle)

  function strip(from: number, to: number, a: number, b: number, reverse: boolean, shade = 0) {
    ctx.save()
    ctx.beginPath()
    ctx.rect(Math.min(a, b) - .55, -extent, Math.abs(b - a) + 1.1, extent * 2)
    ctx.clip()
    ctx.translate(a, 0)
    ctx.scale((b - a) / (to - from), 1)
    ctx.translate(-from, 0)
    ctx.rotate(-angle)
    ctx.translate(0, -height / 2)
    if (reverse) {
      ctx.translate(width, 0)
      ctx.scale(-1, 1)
    }
    ctx.drawImage(reverse ? back : front, 0, 0)
    if (shade) {
      ctx.fillStyle = `rgba(65,46,24,${shade})`
      ctx.fillRect(0, 0, width, height)
    }
    ctx.restore()
  }

  strip(-extent, start, -extent, start, false)
  const steps = 20
  for (let i = 0; i < steps; i++) {
    const a = i * Math.PI / steps
    const b = (i + 1) * Math.PI / steps
    strip(start + a * radius, start + b * radius, start + Math.sin(a) * radius,
      start + Math.sin(b) * radius, i >= steps / 2, .19 * Math.sin((a + b) / 2))
  }
  const end = start + Math.PI * radius
  strip(end, extent, start, start - (extent - end), true)
  ctx.restore()
}

// One reusable display canvas. The host owns the static, lazy-loaded images.
// Moving the canvas to a new book restores the last host's CSS cover.
let display: Context | null | undefined
export function openBook(host: HTMLElement, images: HTMLImageElement[]) {
  if (!images.length || images.some(image => !image.complete || !image.naturalWidth)) return
  const ctx = display ??= surface(640, 640)
  if (!ctx) return
  const cover = page(images[0], 'cover')
  const lining = page(undefined, 'left')
  const first = page(images[0], 'right')
  const second = images[1] ? page(images[1], 'left') : lining
  const third = images[1] ? page(images[2], 'right') : first
  if (!cover || !lining || !first || !second || !third) return
  host.append(ctx.canvas)
  return {
    close() {
      if (ctx.canvas.parentElement === host) ctx.canvas.remove()
    },
    paint(progress: number, y: number) {
      if (ctx.canvas.parentElement !== host) return false
      ctx.clearRect(0, 0, 640, 640)
      const open = Math.min(1, progress)
      const scale = 1.18 - open * .18
      ctx.save()
      ctx.translate(320 - width * scale * (1 - open) / 2, 320 - height * scale / 2)
      ctx.scale(scale, scale)
      const inside = progress > 1
      if (inside) ctx.drawImage(lining, -width, 0)
      ctx.drawImage(inside ? third : first, 0, 0)
      if (inside) turn(ctx, first, second, progress - 1, y)
      else turn(ctx, cover, lining, progress, y)
      ctx.restore()
      return true
    }
  }
}
