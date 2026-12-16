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

function preview(image: HTMLImageElement) {
  if (!image.classList.contains('blurred')) return image
  const tiny = surface(6, 8)
  if (!tiny) return
  tiny.drawImage(image, 0, 0, 6, 8)
  return tiny.canvas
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
    const margin = cover ? 0 : 15
    const scale = (cover ? Math.max : Math.min)((width - 2 * margin) / w, (height - 2 * margin) / h)
    const source = preview(image)
    if (!source) return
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
  curl(ctx, front, back, angle, start, radius)
}

function curl(ctx: Context, front: HTMLCanvasElement, back: HTMLCanvasElement,
  angle: number, start: number, radius: number, pivot = 0, returnScale = 1) {
  const { width, height } = front
  const extent = width + height
  ctx.save()
  ctx.translate(pivot, height / 2)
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
    ctx.translate(-pivot, -height / 2)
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
  strip(end, extent, start, start - (extent - end) * returnScale, true)
  ctx.restore()
}

// A second surface lets the departing cover settle while the next opens.
// No idle card owns a canvas or cached paper textures.
const displays: Context[] = []
function display(host: HTMLElement) {
  const ctx = displays.find(item => !item.canvas.parentElement)
    ?? (displays.length < 2 ? surface(640, 640) : displays.shift())
  if (!ctx) return
  if (!displays.includes(ctx)) displays.push(ctx)
  host.append(ctx.canvas)
  return ctx
}

function book(images: HTMLImageElement[]) {
  const cover = page(images[0], 'cover')
  const lining = page(undefined, 'left')
  const first = page(images[0], 'right')
  const second = images[1] ? page(images[1], 'left') : lining
  const third = images[1] ? page(images[2], 'right') : first
  if (!cover || !lining || !first || !second || !third) return
  return (ctx: Context, progress: number, y: number) => {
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
  }
}

function photograph(print: HTMLElement, image: HTMLImageElement, ratio: number, index: number) {
  const w = Math.round(print.offsetWidth * ratio)
  const h = Math.round(print.offsetHeight * ratio)
  const front = surface(w, h)
  const back = surface(w, h)
  const source = preview(image)
  if (!front || !back || !source || !w || !h) return
  const matrix = new DOMMatrixReadOnly(getComputedStyle(print).transform)
  const rotation = Math.atan2(matrix.b, matrix.a)
  front.fillStyle = paper
  front.fillRect(0, 0, w, h)
  const scale = Math.max(.92 * w / image.naturalWidth, .83 * h / image.naturalHeight)
  const iw = image.naturalWidth * scale
  const ih = image.naturalHeight * scale
  front.save()
  front.beginPath()
  front.rect(.04 * w, .04 * h, .92 * w, .83 * h)
  front.clip()
  front.drawImage(source, (w - iw) / 2, .455 * h - ih / 2, iw, ih)
  front.restore()
  back.fillStyle = '#ede7dc'
  back.fillRect(0, 0, w, h)
  back.strokeStyle = '#d7cfc2'
  back.strokeRect(6, 6, w - 12, h - 12)

  return (ctx: Context, progress: number, direction: number) => {
    // Park the first curl farther out so the second edge remains visible.
    const t = Math.max(0, Math.min(1, progress)) * (index === 0 ? .79 : .66)
    ctx.save()
    // Give the outer corners room when a diagonal fold reaches the rim.
    const inset = 36 * t * t * Math.abs(Math.sin(2 * direction))
    ctx.translate(320 + matrix.e * ratio - inset * Math.cos(direction),
      320 + matrix.f * ratio - inset * Math.sin(direction))
    ctx.rotate(rotation)
    ctx.translate(-w / 2, -h / 2)
    if (t <= 0) ctx.drawImage(front.canvas, 0, 0)
    else {
      // Keep the reverse side curved toward the far edge.
      const angle = direction + Math.PI - rotation
      const reach = (Math.abs(Math.cos(angle)) * w + Math.abs(Math.sin(angle)) * h) / 2
      const radius = reach * .19 * Math.sin(Math.PI * t)
      curl(ctx, front.canvas, back.canvas, angle, reach * (1 - 2 * t),
        radius, w / 2, Math.min(1, (1 - t) / t))
    }
    ctx.restore()
  }
}

export function openPreview(host: HTMLElement, prints: HTMLElement[], series: boolean) {
  const images = prints.map(print => print.querySelector('img')!)
  if (!images.length || images.some(image => !image.complete || !image.naturalWidth)) return
  const spread = series ? book(images) : undefined
  const ratio = 640 / host.clientWidth
  const photos = series ? [] : prints.slice(0, -1).map((print, i) => photograph(print, images[i], ratio, i))
  if (series ? !spread : photos.some(photo => !photo)) return
  const ctx = display(host)
  if (!ctx) return
  return {
    close() {
      if (ctx.canvas.parentElement === host) ctx.canvas.remove()
    },
    paint(progress: number, direction: number, glare?: { u: number; v: number }) {
      if (ctx.canvas.parentElement !== host) return false
      ctx.clearRect(0, 0, 640, 640)
      if (spread) spread(ctx, progress, direction)
      for (let i = photos.length - 1; i >= 0; i--) photos[i]?.(ctx, progress - i, direction)
      if (glare) {
        const x = glare.u * 640
        const y = glare.v * 640
        const light = ctx.createRadialGradient(x, y, 0, x, y, 245)
        light.addColorStop(0, '#ffffff34')
        light.addColorStop(1, '#ffffff00')
        ctx.save()
        ctx.globalCompositeOperation = 'source-atop'
        ctx.fillStyle = light
        ctx.fillRect(0, 0, 640, 640)
        ctx.restore()
      }
      return true
    }
  }
}
