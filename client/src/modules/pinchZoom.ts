import { controls } from '@/modules/controls'
import { computed, onScopeDispose, ref, watch, type Ref } from 'vue'
import { useEventListener } from '@vueuse/core'

// Zoom for the post image. Touch pinches arrive as two pointers, trackpad
// pinches as ctrl+wheel (Chrome, Firefox) or gesture events (Safari).
// The image keeps its fitted layout and is scaled with a transform from its
// top-left corner, so the gallery view transition still sees the fitted box.
// The element's stylesheet sets transform-origin: 0 0. It must not live in
// the inline style, which is dropped on reset: the origin would jump to the
// centre on the first frame and the zoom-out would start from a wrong place.

interface Point { x: number; y: number }
interface Box { left: number; top: number; width: number; height: number }

const minScale = 8
export const notePan = { duration: 500, easing: 'ease-in-out' }

// Telling a mouse wheel from a trackpad, on the first event of a burst. A
// wheel scrolls in lines in Firefox and in multiples of 120 in the legacy
// delta on most systems. Chromium on macOS accelerates the wheel and reports
// fractional pixel deltas (4.000244…). Chromium on Linux reports whole pixels
// that depend on the display scale and the wheel (53, 96, 100…), but a wheel
// burst opens with one large step, while a trackpad gesture opens with a few
// pixels. Trackpads also often carry a sideways component.
const wheelOpening = 40
function looksLikeMouseWheel(event: WheelEvent) {
  if (event.deltaMode !== WheelEvent.DOM_DELTA_PIXEL) return true
  if (event.deltaX) return false
  const legacy = (event as WheelEvent & { wheelDeltaY?: number }).wheelDeltaY
  if (legacy && Math.abs(legacy) % 120 === 0) return true
  if (!Number.isInteger(event.deltaY)) return true
  return Math.abs(event.deltaY) >= wheelOpening
}

// One wheel step zooms by a similar amount whatever the platform reports per
// notch: about 1.4× for a 100px notch, at least 1.2× for a small accelerated
// one, at most 1.7× for a fast spin.
function wheelFactor(event: WheelEvent) {
  const pixels = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? event.deltaY * 33 : event.deltaY
  const notches = Math.min(1.5, Math.max(0.5, Math.abs(pixels) / 100))
  return Math.exp(-Math.sign(pixels) * notches * 0.35 * controls.value.sensitivity / 100)
}

export function usePinchZoom(
  stage: Ref<HTMLElement | undefined>,
  image: Ref<HTMLElement | undefined>,
  nativeWidth: () => number | undefined = () => undefined,
  // `auto` zooms with the plain mouse wheel where the stage stays in place and
  // lets the page scroll where it does not; `on` and `off` decide it. Ctrl or
  // Cmd with the wheel always zooms.
  wheelMode: () => 'auto' | 'on' | 'off' = () => 'auto'
) {
  const scale = ref(1)
  const followingNote = ref(false)
  const offset = ref<Point>({ x: 0, y: 0 })
  const gesturing = ref(false)
  // Continuous trackpad panning/pinching arrives as wheel events without
  // start/end hooks; disable the CSS transform transition while they stream so
  // Safari does not restart a 280 ms transition on every frame.
  const wheelDirect = ref(false)
  let wheelDirectTimer: ReturnType<typeof setTimeout> | undefined
  function directWheel() {
    wheelDirect.value = true
    clearTimeout(wheelDirectTimer)
    wheelDirectTimer = setTimeout(() => { wheelDirect.value = false }, 150)
  }
  onScopeDispose(() => clearTimeout(wheelDirectTimer))
  // The point the last zoom went to, and a counter that ticks on every zoom
  // the user made, for the zoom dial.
  const focus = ref<Point>()
  const activity = ref(0)
  const zoomed = computed(() => scale.value > 1.01)
  const style = computed(() => scale.value === 1 && !offset.value.x && !offset.value.y ? undefined : {
    transform: `translate(${offset.value.x}px, ${offset.value.y}px) scale(${scale.value})`,
    transition: gesturing.value || wheelDirect.value ? 'none' : followingNote.value
      ? `transform ${notePan.duration}ms ${notePan.easing}` : undefined
  })

  /** The image's untransformed box in viewport coordinates. It is read from
   *  layout, not from the drawn box, which is mid-way through the transform's
   *  transition right after a zoom. */
  function base(): Box | undefined {
    const element = image.value
    if (!element) return
    const parent = element.offsetParent
    if (!(parent instanceof HTMLElement)) {
      const rect = element.getBoundingClientRect()
      return { left: rect.left - offset.value.x, top: rect.top - offset.value.y, width: rect.width / scale.value, height: rect.height / scale.value }
    }
    const frame = parent.getBoundingClientRect()
    return {
      left: frame.left + parent.clientLeft + element.offsetLeft,
      top: frame.top + parent.clientTop + element.offsetTop,
      width: element.offsetWidth,
      height: element.offsetHeight
    }
  }

  function visibleStage() {
    const rect = stage.value?.getBoundingClientRect()
    if (!rect) return
    const top = Math.max(rect.top, 0)
    const bottom = Math.min(rect.bottom, window.innerHeight)
    return { left: rect.left, right: rect.right, top, bottom }
  }

  // Keep a zoomed image covering the visible stage, or centred when smaller.
  function clamp(next: Point, nextScale: number, box: Box): Point {
    const view = visibleStage()
    if (!view || nextScale <= 1) return { x: 0, y: 0 }
    const axis = (start: number, end: number, origin: number, size: number, value: number) => {
      const scaled = size * nextScale
      if (scaled <= end - start) return start + (end - start - scaled) / 2 - origin
      return Math.min(start - origin, Math.max(end - origin - scaled, value))
    }
    return {
      x: axis(view.left, view.right, box.left, box.width, next.x),
      y: axis(view.top, view.bottom, box.top, box.height, next.y)
    }
  }

  /** The scale that shows the original one image pixel per device pixel. */
  function nativeScale(box = base()) {
    const width = nativeWidth()
    if (!box) return
    return width && box.width ? width / (box.width * window.devicePixelRatio) : undefined
  }

  // Pinch and wheel reach 8×, or native size when that is further.
  function maxScale(box?: Box) {
    return Math.max(minScale, nativeScale(box) ?? 0)
  }

  function zoomAt(point: Point, nextScale: number) {
    const box = base()
    if (!box) return
    followingNote.value = false
    const target = Math.min(maxScale(box), Math.max(1, nextScale))
    const localX = (point.x - box.left - offset.value.x) / scale.value
    const localY = (point.y - box.top - offset.value.y) / scale.value
    offset.value = clamp({ x: point.x - box.left - localX * target, y: point.y - box.top - localY * target }, target, box)
    scale.value = target
    focus.value = point
    activity.value++
  }

  function panBy(dx: number, dy: number) {
    const box = base()
    if (!box) return
    followingNote.value = false
    offset.value = clamp({ x: offset.value.x + dx, y: offset.value.y + dy }, scale.value, box)
  }

  // Project from the drawn frame into the destination transform. Repeated
  // steps can arrive while the CSS transition is still crossing the image.
  function projectRegions(frame: DOMRect, regions: DOMRect[], reveal: boolean, below?: number) {
    const box = base()
    const view = visibleStage()
    if (!zoomed.value || !box || !view || !frame.width || !frame.height || view.bottom <= view.top) return { regions, moved: false }
    const sx = box.width * scale.value / frame.width
    const sy = box.height * scale.value / frame.height
    const local = regions.map(r => new DOMRect(
      (r.left - frame.left) * sx, (r.top - frame.top) * sy, r.width * sx, r.height * sy
    ))
    let moved = false
    if (reveal && !gesturing.value) {
      const dx = revealAxis(view.left, view.right, box.left + offset.value.x, local, 'left', 'right')
      const top = below !== undefined && below < view.bottom ? Math.max(view.top, below) : view.top
      const dy = revealAxis(top, view.bottom, box.top + offset.value.y, local, 'top', 'bottom')
      if (dx || dy) {
        const before = offset.value
        panBy(dx, dy)
        moved = before.x !== offset.value.x || before.y !== offset.value.y
        followingNote.value = moved
      }
    }
    return {
      regions: local.map(r => new DOMRect(box.left + offset.value.x + r.x, box.top + offset.value.y + r.y, r.width, r.height)),
      moved
    }
  }

  // Freeze at the drawn position when a drag or dismissal interrupts a trip.
  function takeOverPan() {
    followingNote.value = false
    if (!image.value) return
    const transform = getComputedStyle(image.value).transform
    if (transform === 'none') return
    const drawn = new DOMMatrixReadOnly(transform)
    if (Math.abs(drawn.a - scale.value) < 0.0001) offset.value = { x: drawn.e, y: drawn.f }
  }
  function stopNotePan() {
    if (followingNote.value) takeOverPan()
  }

  /** Back to the fitted image. `announce` shows the dial, for a fit the user asked for. */
  function reset(announce = false) {
    followingNote.value = false
    scale.value = 1
    offset.value = { x: 0, y: 0 }
    if (announce) activity.value++
  }

  // The wheel pauses at 100 % on its way through, so it can stop there.
  let detentUntil = 0
  function wheelZoom(point: Point, factor: number) {
    const now = performance.now()
    if (now < detentUntil) return
    const current = scale.value
    let next = current * factor
    const native = nativeScale()
    if (native && native > 1.01 && (current - native) * (next - native) < 0) {
      next = native
      detentUntil = now + 250
    }
    zoomAt(point, next)
  }

  /** Zoom at a point, or at the image's centre. */
  function zoomTo(nextScale: number, point?: Point) {
    const box = base()
    if (!box) return
    zoomAt(point ?? { x: box.left + box.width / 2, y: box.top + box.height / 2 }, nextScale)
  }

  // Touch and pen: two pointers pinch, one pointer pans a zoomed image.
  const pointers = new Map<number, Point>()
  let pinch: { distance: number; scale: number } | undefined
  const midpoint = () => {
    const [a, b] = [...pointers.values()]
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
  }
  const spread = () => {
    const [a, b] = [...pointers.values()]
    return Math.hypot(a.x - b.x, a.y - b.y)
  }

  useEventListener(image, 'pointerdown', (event: PointerEvent) => {
    if (event.pointerType === 'mouse' && (event.button !== 0 || !zoomed.value)) return
    if (!pointers.size && zoomed.value) takeOverPan()
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
    ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
    if (pointers.size === 2) pinch = { distance: spread(), scale: scale.value }
    gesturing.value = pointers.size > 1 || zoomed.value
  })
  useEventListener(image, 'pointermove', (event: PointerEvent) => {
    const previous = pointers.get(event.pointerId)
    if (!previous) return
    const point = { x: event.clientX, y: event.clientY }
    pointers.set(event.pointerId, point)
    if (pointers.size === 2 && pinch) {
      const before = midpoint()
      zoomAt(before, pinch.scale * spread() / pinch.distance)
    } else if (pointers.size === 1 && zoomed.value) {
      panBy(point.x - previous.x, point.y - previous.y)
    }
  })
  const release = (event: PointerEvent) => {
    pointers.delete(event.pointerId)
    if (pointers.size < 2) pinch = undefined
    if (!pointers.size) gesturing.value = false
  }
  useEventListener(image, 'pointerup', release)
  useEventListener(image, 'pointercancel', release)

  // Trackpad: pinch is ctrl+wheel; two-finger scroll pans once zoomed.
  // A mouse wheel zooms; scrolling down an unzoomed image still scrolls the page.
  //
  // The device is decided on the first event of a burst and kept until the
  // wheel rests for 200 ms, so one spin never mixes zooming and scrolling.
  // Where the stage is sticky (desktop) the page beside it never scrolls from
  // a mouse wheel over the stage; on the phone layout scrolling down an
  // unzoomed image still scrolls the page to the information below it.
  let burst: { mouse: boolean; at: number } | undefined
  useEventListener(stage, 'wheel', (event: WheelEvent) => {
    const now = performance.now()
    if (!burst || now - burst.at > 200) burst = { mouse: looksLikeMouseWheel(event), at: now }
    burst.at = now
    const sticky = Boolean(stage.value && getComputedStyle(stage.value).position === 'sticky')
    const mode = wheelMode()
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault()
      if (!burst.mouse) directWheel()
      zoomAt({ x: event.clientX, y: event.clientY }, scale.value * Math.exp(-event.deltaY / 100))
    } else if (burst.mouse && mode !== 'off' && (mode === 'on' || sticky || zoomed.value || event.deltaY < 0)) {
      event.preventDefault()
      wheelZoom({ x: event.clientX, y: event.clientY }, wheelFactor(event))
    } else if (zoomed.value) {
      event.preventDefault()
      if (followingNote.value) takeOverPan()
      directWheel()
      panBy(-event.deltaX, -event.deltaY)
    }
  }, { passive: false })

  // Safari reports trackpad pinches as gesture events instead.
  let gestureStart = 1
  useEventListener(stage, 'gesturestart', (event: Event) => {
    event.preventDefault()
    gestureStart = scale.value
    gesturing.value = true
  })
  useEventListener(stage, 'gesturechange', (event: Event) => {
    event.preventDefault()
    const gesture = event as Event & { scale: number; clientX: number; clientY: number }
    zoomAt({ x: gesture.clientX, y: gesture.clientY }, gestureStart * gesture.scale)
  })
  useEventListener(stage, 'gestureend', () => { gesturing.value = false })

  watch(image, () => reset())

  return { scale, zoomed, style, gesturing, reset, zoomTo, zoomAt, panBy, projectRegions, stopNotePan, nativeScale, maxScale, focus, activity }
}

// Leave a comfortable axis alone. When it must move, centre the longest
// consecutive run that fits, so the following steps can keep this framing.
function revealAxis(start: number, end: number, origin: number, regions: DOMRect[], low: 'left' | 'top', high: 'right' | 'bottom') {
  const margin = Math.min(64, (end - start) * 0.1)
  const room = end - start - 2 * margin
  let first = regions[0][low]
  let last = regions[0][high]
  const inset = Math.min(margin, Math.max(0, (end - start - (last - first)) / 2))
  if (origin + first >= start + inset - 1 && origin + last <= end - inset + 1) return 0
  for (const next of regions.slice(1)) {
    const left = Math.min(first, next[low])
    const right = Math.max(last, next[high])
    if (right - left > room) break
    first = left
    last = right
  }
  return (start + end - first - last) / 2 - origin
}
