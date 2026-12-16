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
    ctx.save()
    ctx.beginPath()
    ctx.rect(margin, margin, width - margin * 2, height - margin * 2)
    ctx.clip()
    ctx.drawImage(image, (width - w * scale) / 2, cover ? margin : (height - h * scale) / 2, w * scale, h * scale)
    ctx.restore()
  } else {
    ctx.fillStyle = '#e6dfd0'
    for (let y = 12; y < height; y += 16) {
      for (let x = 8 + (y % 32 === 12 ? 0 : 8); x < width; x += 16) ctx.fillRect(x, y, 2, 2)
    }
  }
  if (cover) return ctx.canvas
  // Print the gutter on the paper so a turning leaf covers it, too.
  const spine = side === 'left' ? width : 0
  const reach = 36
  const gutter = ctx.createLinearGradient(spine, 0, spine ? width - reach : reach, 0)
  // A soft contact shadow falls off quickly at the fold, then fades
  // across the margin without drawing a hard line on the artwork.
  gutter.addColorStop(0, '#58314550')
  gutter.addColorStop(.12, '#58314530')
  gutter.addColorStop(.4, '#58314512')
  gutter.addColorStop(1, '#58314500')
  ctx.fillStyle = gutter
  ctx.fillRect(spine ? width - reach : 0, 0, reach, height)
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
  angle: number, start: number, radius: number) {
  const { width, height } = front
  const extent = width + height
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

function book(images: HTMLImageElement[], jacket: HTMLImageElement | null, spine: string, ribbon: HTMLElement) {
  const cover = page(jacket ?? images[0], 'cover')
  if (cover) {
    const binding = cover.getContext('2d')!
    binding.fillStyle = spine
    binding.fillRect(0, 0, 12, height)
  }
  const lining = page(undefined, 'left')
  const first = page(images[0], 'right')
  const second = images[1] ? page(images[1], 'left') : lining
  const third = images[1] ? page(images[2], 'right') : first
  if (!cover || !lining || !first || !second || !third) return
  return (ctx: Context, progress: number, y: number) => {
    const open = Math.min(1, progress)
    const scale = 1.18 - open * .18
    ctx.save()
    const left = 320 - width * scale * (1 - open) / 2
    const top = 320 - height * scale / 2
    // The ribbon hinges on the page block, independent of both turning
    // faces. Drive it from the same spring so closing retraces the flip.
    const flip = 1 - (1 - open) ** 3
    const x = left + width * .865 * scale
    ribbon.style.transform = `translate(${x / 6.4}cqw, ${top / 6.4}cqw) translateX(-50%)
      scale(${scale}) perspective(60cqw) rotate(${-8 * flip}deg) rotateX(${168 * flip}deg)`
    ctx.translate(left, top)
    ctx.scale(scale, scale)
    ctx.fillStyle = paper
    ctx.fillRect(width - 1, 4, 10, height - 4)
    ctx.fillStyle = spine
    ctx.fillRect(width + 9, 4, 5, height - 4)
    if (open < .25) {
      // The cover and the page beneath share the same rounded binding.
      const radius = 12 * (1 - 4 * open)
      ctx.beginPath()
      ctx.roundRect(0, 0, width, height, [radius, 0, 0, radius])
      ctx.clip()
    }
    const inside = progress > 1
    if (inside) ctx.drawImage(lining, -width, 0)
    ctx.drawImage(inside ? third : first, 0, 0)
    if (inside) turn(ctx, first, second, progress - 1, y)
    else turn(ctx, cover, lining, progress, y)
    ctx.restore()
  }
}

export function openPreview(host: HTMLElement, prints: HTMLElement[]) {
  const images = prints.map(print => print.querySelector<HTMLImageElement>('.photo img')!)
  const jacket = host.querySelector<HTMLImageElement>('.jacket')
  const ready = (image: HTMLImageElement) => image.complete && image.naturalWidth
  if (!images.length || !images.every(ready) || (jacket && !ready(jacket))) return
  const spine = host.style.getPropertyValue('--book-spine')
  const ribbon = host.querySelector<HTMLElement>('.ribbon')
  if (!ribbon) return
  const spread = book(images, jacket, spine, ribbon)
  if (!spread) return
  const ctx = display(host)
  if (!ctx) return
  return {
    close() {
      ribbon.style.removeProperty('transform')
      if (ctx.canvas.parentElement === host) ctx.canvas.remove()
    },
    paint(progress: number, y: number) {
      if (ctx.canvas.parentElement !== host) return false
      ctx.clearRect(0, 0, 640, 640)
      spread(ctx, progress, y)
      return true
    }
  }
}
