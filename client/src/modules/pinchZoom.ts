import { computed, ref, watch, type Ref } from 'vue'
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

const maxScale = 8
const toggleScale = 2.5

// A mouse wheel moves in whole notches: lines in Firefox, multiples of 120 in
// the legacy delta elsewhere. Trackpads scroll in small pixel steps.
function fromMouseWheel(event: WheelEvent) {
  if (event.deltaMode !== WheelEvent.DOM_DELTA_PIXEL) return true
  const legacy = (event as WheelEvent & { wheelDeltaY?: number }).wheelDeltaY
  return !event.deltaX && Boolean(legacy) && Math.abs(legacy!) % 120 === 0
}

export function usePinchZoom(stage: Ref<HTMLElement | undefined>, image: Ref<HTMLElement | undefined>) {
  const scale = ref(1)
  const offset = ref<Point>({ x: 0, y: 0 })
  const gesturing = ref(false)
  const zoomed = computed(() => scale.value > 1.01)
  const style = computed(() => scale.value === 1 && !offset.value.x && !offset.value.y ? undefined : {
    transform: `translate(${offset.value.x}px, ${offset.value.y}px) scale(${scale.value})`,
    transition: gesturing.value ? 'none' : undefined
  })

  /** The image's untransformed box in viewport coordinates. */
  function base(): Box | undefined {
    const element = image.value
    if (!element) return
    const rect = element.getBoundingClientRect()
    return {
      left: rect.left - offset.value.x,
      top: rect.top - offset.value.y,
      width: rect.width / scale.value,
      height: rect.height / scale.value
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

  function zoomAt(point: Point, nextScale: number) {
    const box = base()
    if (!box) return
    const target = Math.min(maxScale, Math.max(1, nextScale))
    const localX = (point.x - box.left - offset.value.x) / scale.value
    const localY = (point.y - box.top - offset.value.y) / scale.value
    offset.value = clamp({ x: point.x - box.left - localX * target, y: point.y - box.top - localY * target }, target, box)
    scale.value = target
  }

  function panBy(dx: number, dy: number) {
    const box = base()
    if (!box) return
    offset.value = clamp({ x: offset.value.x + dx, y: offset.value.y + dy }, scale.value, box)
  }

  function reset() {
    scale.value = 1
    offset.value = { x: 0, y: 0 }
  }

  function toggleAt(point?: Point) {
    if (zoomed.value) return reset()
    const box = base()
    if (!box) return
    zoomAt(point ?? { x: box.left + box.width / 2, y: box.top + box.height / 2 }, toggleScale)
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
  useEventListener(stage, 'wheel', (event: WheelEvent) => {
    if (event.ctrlKey) {
      event.preventDefault()
      zoomAt({ x: event.clientX, y: event.clientY }, scale.value * Math.exp(-event.deltaY / 100))
    } else if (fromMouseWheel(event) && (zoomed.value || event.deltaY < 0)) {
      event.preventDefault()
      const notches = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? event.deltaY / 3 : event.deltaY / 100
      zoomAt({ x: event.clientX, y: event.clientY }, scale.value * Math.exp(-notches * 0.35))
    } else if (zoomed.value) {
      event.preventDefault()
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

  watch(image, reset)

  return { scale, zoomed, style, gesturing, reset, toggleAt, zoomAt }
}
